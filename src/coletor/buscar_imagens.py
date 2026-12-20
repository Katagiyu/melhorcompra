"""
buscar_imagens.py - procura a foto de cada produto sem imagem.

Regra:
  - Produto COM marca: tenta o Open Food Facts (foto real da embalagem).
    Se nao achar, recorta a foto do proprio panfleto (o Gemini diz onde ela esta).
  - Produto SEM marca (maca, alface, bisteca...): foto GENERICA do Pixabay.
    Precisa de PIXABAY_API_KEY no chaves.env (gratis: crie a conta em pixabay.com e
    copie a chave em pixabay.com/api/docs).
  - Tudo que ficar sem foto nessas etapas (inclusive produto sem marca, se o Pixabay nao
    achar ou se nao houver chave) tambem tenta o recorte do panfleto.
  - O que nao achar em nenhuma etapa fica sem foto (o app mostra o icone da categoria).

Chaves opcionais no chaves.env: PIXABAY_API_KEY, GEMINI_API_KEY (ou GOOGLE_API_KEY),
GEMINI_MODEL (o mesmo modelo que o coleta.py usa), BUCKET_PANFLETOS (so se o script nao achar
o bucket dos panfletos sozinho).

POR PADRAO SO TESTA: mostra quantos produtos foram achados e salva o relatorio em
resultado_imagens.csv. Nao baixa nada e nao mexe no banco.

Uso:
    python buscar_imagens.py --limite 20      # teste com 20 produtos
    python buscar_imagens.py --gravar         # baixa as fotos, envia ao bucket e preenche imagem_path

Precisa do chaves.env (na mesma pasta) com SUPABASE_URL e a chave do Supabase.
Opcional no chaves.env: OFF_CONTATO=seu-email@exemplo.com  (o Open Food Facts pede
que o User-Agent identifique o app e um contato).

Limite do Open Food Facts: 10 buscas por minuto, por isso o script espera ~6,5 s entre produtos.
"""
import argparse
import base64
import csv
import io
import json
import os
import re
import sys
import time
import unicodedata

import requests

PASTA = os.path.dirname(os.path.abspath(__file__))
BUCKET = "produtos"
OFF_BUSCA = "https://search.openfoodfacts.org/search"
PAUSA_SEGUNDOS = 6.5
PIXABAY_BUSCA = "https://pixabay.com/api/"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent"
MIN_SOBREPOSICAO = 0.6  # fracao das palavras do produto que precisa aparecer no nome achado

STOP = {
    "de", "da", "do", "das", "dos", "com", "sem", "e", "para", "tipo", "pacote",
    "pct", "cx", "caixa", "unidade", "unidades", "und", "unid", "un", "kg", "g", "ml", "l", "lt",
}


# ---------- configuracao ----------
def carregar_env():
    """Le o chaves.env sem depender de bibliotecas."""
    caminho = os.path.join(PASTA, "chaves.env")
    if not os.path.exists(caminho):
        return
    with open(caminho, encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if not linha or linha.startswith("#") or "=" not in linha:
                continue
            chave, valor = linha.split("=", 1)
            os.environ.setdefault(chave.strip(), valor.strip().strip('"').strip("'"))


def config_supabase():
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    chave = ""
    for nome in ("SUPABASE_SERVICE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_KEY", "SUPABASE_ANON_KEY"):
        if os.environ.get(nome):
            chave = os.environ[nome]
            break
    if not url or not chave:
        sys.exit(
            "Nao achei SUPABASE_URL e a chave no chaves.env. Abra o chaves.env, veja como "
            "o coleta.py chama essas variaveis e ajuste os nomes na funcao config_supabase()."
        )
    return url, chave


def headers_off():
    contato = os.environ.get("OFF_CONTATO", "seu-email@exemplo.com")
    return {"User-Agent": f"ComparadorPrecosPocos/0.1 ({contato})"}


# ---------- texto ----------
def norm(texto):
    t = unicodedata.normalize("NFD", (texto or "").lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]", " ", t)


def palavras(texto):
    saida = set()
    for p in norm(texto).split():
        if len(p) < 3 or p in STOP:
            continue
        if re.fullmatch(r"\d+(g|kg|ml|l|lt|un)?", p):
            continue
        if len(p) > 3 and p.endswith("s"):
            p = p[:-1]
        saida.add(p)
    return saida


def avaliar(produto, candidato):
    """Devolve (nota, marca_ok). Nota = fracao das palavras do produto presentes no nome achado."""
    p_desc = palavras(produto.get("descricao"))
    nome = f"{candidato.get('product_name', '')} {candidato.get('brands', '')}"
    p_nome = palavras(nome)
    nota = len(p_desc & p_nome) / len(p_desc) if p_desc else 0.0
    marca = " ".join(norm(produto.get("marca")).split())
    onde = " ".join(norm(nome).split())
    marca_ok = bool(marca) and f" {marca} " in f" {onde} "
    return nota, marca_ok


def aceitar(nota, marca_ok, tem_marca):
    if tem_marca:
        return marca_ok and nota >= MIN_SOBREPOSICAO
    return nota >= 0.8


# ---------- Supabase ----------
def sb_headers(chave, extra=None):
    h = {"apikey": chave, "Authorization": f"Bearer {chave}"}
    if extra:
        h.update(extra)
    return h


def produtos_sem_imagem(url, chave, limite):
    r = requests.get(
        f"{url}/rest/v1/produto",
        params={
            "select": "id,descricao,marca,categoria",
            "imagem_path": "is.null",
            "order": "id",
            "limit": str(limite),
        },
        headers=sb_headers(chave),
        timeout=30,
    )
    r.raise_for_status()
    return r.json()


def gravar_imagem(url, chave, produto_id, conteudo, content_type, fonte):
    ext = "png" if "png" in content_type else "jpg"
    nome = f"{produto_id}.{ext}"
    up = requests.post(
        f"{url}/storage/v1/object/{BUCKET}/{nome}",
        headers=sb_headers(chave, {"Content-Type": content_type, "x-upsert": "true"}),
        data=conteudo,
        timeout=60,
    )
    up.raise_for_status()
    pat = requests.patch(
        f"{url}/rest/v1/produto",
        params={"id": f"eq.{produto_id}"},
        headers=sb_headers(chave, {"Content-Type": "application/json", "Prefer": "return=minimal"}),
        json={"imagem_path": nome, "imagem_fonte": fonte},
        timeout=30,
    )
    pat.raise_for_status()


# ---------- Open Food Facts ----------
def montar_consulta(produto, curta=False):
    """Marca + palavras do produto, sem numeros/unidades (ex.: 'camil arroz branco')."""
    termos = [
        t for t in norm(f"{produto.get('marca') or ''} {produto.get('descricao') or ''}").split()
        if len(t) >= 3 and t not in STOP and not re.fullmatch(r"\d+(g|kg|ml|l|lt|un)?", t)
    ]
    if curta:  # segunda tentativa, mais aberta: marca + 1 palavra do produto
        marca = norm(produto.get("marca")).split()
        resto = [t for t in termos if t not in marca]
        termos = marca + resto[:1]
    vistos = []
    for t in termos:
        if t not in vistos:
            vistos.append(t)
    return " ".join(vistos)


def limpar_marca(m):
    """'xx:Camil' -> 'Camil' (o Open Food Facts as vezes poe prefixo de idioma)."""
    return re.sub(r"^[a-z]{2,3}:", "", str(m).strip(), flags=re.I)


def buscar_off(consulta):
    """Busca no Search-a-licious. Devolve lista de candidatos simplificados (ou None se falhar)."""
    params = {"q": consulta, "page_size": "8"}
    for tentativa in range(2):
        try:
            r = requests.get(OFF_BUSCA, params=params, headers=headers_off(), timeout=40)
            if r.status_code == 200:
                saida = []
                for h in r.json().get("hits", []):
                    marcas = h.get("brands") or []
                    if isinstance(marcas, str):
                        marcas = [marcas]
                    saida.append({
                        "code": h.get("code"),
                        "product_name": h.get("product_name") or "",
                        "brands": ", ".join(limpar_marca(m) for m in marcas),
                        "image_front_url": h.get("image_front_url") or h.get("image_front_small_url") or "",
                    })
                return saida
            print(f"   (Open Food Facts respondeu {r.status_code}, aguardando)")
        except (requests.RequestException, ValueError) as e:
            print(f"   (erro de rede: {e})")
        time.sleep(15)
    return None


def url_da_foto(candidato):
    return candidato.get("image_front_url") or ""


# ---------- principal ----------

def termo_generico(produto):
    """'Bisteca Suina (kg)' -> 'Bisteca Suina'; ignora marca, numeros e unidades."""
    desc = re.sub(r"\(.*?\)", " ", produto.get("descricao") or "")
    termos = []
    for t in desc.split():
        n = norm(t).strip()
        if len(n) < 3 or n in STOP or any(ch.isdigit() for ch in t):
            continue
        termos.append(t.strip(",.;"))
    return " ".join(termos[:2])


def buscar_pixabay(termo, chave_pixabay):
    """Primeira foto do Pixabay para o termo, ou None.

    O Pixabay nao deixa usar o link deles no app: a foto e baixada e guardada no nosso
    bucket (e o que o modo --gravar faz)."""
    try:
        r = requests.get(
            PIXABAY_BUSCA,
            params={
                "key": chave_pixabay,
                "q": termo,
                "lang": "pt",
                "image_type": "photo",
                "safesearch": "true",
                "per_page": "3",
            },
            timeout=30,
        )
        if r.status_code == 429:
            print("   (Pixabay: limite de pedidos atingido, tente mais tarde)")
            return None
        r.raise_for_status()
        fotos = r.json().get("hits", [])
    except (requests.RequestException, ValueError) as e:
        print(f"   (erro no Pixabay: {e})")
        return None
    if not fotos:
        return None
    f = fotos[0]
    return {
        "id": f.get("id"),
        "url": f.get("webformatURL", ""),
        "fotografo": f.get("user", ""),
        "alt": f.get("tags", ""),
    }


# ---------- recorte do panfleto ----------
def ofertas_dos_produtos(url, chave, ids):
    """Ofertas dos produtos, com o panfleto (id, url_imagem, data_coleta) de cada uma."""
    saida = []
    for k in range(0, len(ids), 40):
        lote = ids[k:k + 40]
        r = requests.get(
            f"{url}/rest/v1/oferta",
            params={
                "select": "produto_id,panfleto(id,url_imagem,data_coleta)",
                "produto_id": f"in.({','.join(lote)})",
            },
            headers=sb_headers(chave),
            timeout=30,
        )
        r.raise_for_status()
        saida.extend(r.json())
    return saida


def baixar_panfleto(url, chave, url_imagem, cache):
    """Baixa a imagem do panfleto: link http, arquivo local ou caminho dentro de um bucket do Storage."""
    if url_imagem.startswith("http"):
        r = requests.get(url_imagem, timeout=60)
        if r.status_code in (400, 401, 403, 404) and "/storage/v1/object/" in url_imagem:
            alt = url_imagem.replace("/object/public/", "/object/authenticated/")
            r = requests.get(alt, headers=sb_headers(chave), timeout=60)
        r.raise_for_status()
        return r.content

    local = os.path.join(PASTA, url_imagem)
    if os.path.exists(local):
        with open(local, "rb") as f:
            return f.read()

    caminho = url_imagem.lstrip("/")
    if "buckets" not in cache:
        fixo = os.environ.get("BUCKET_PANFLETOS", "").strip()
        if fixo:
            cache["buckets"] = [fixo]
        else:
            r = requests.get(f"{url}/storage/v1/bucket", headers=sb_headers(chave), timeout=30)
            r.raise_for_status()
            cache["buckets"] = [b["name"] for b in r.json()]
    for bucket in cache["buckets"]:
        tentativas = [caminho]
        if caminho.startswith(bucket + "/"):
            tentativas.append(caminho[len(bucket) + 1:])
        for c in tentativas:
            r = requests.get(f"{url}/storage/v1/object/authenticated/{bucket}/{c}",
                             headers=sb_headers(chave), timeout=60)
            if r.status_code == 200:
                return r.content
    raise RuntimeError(
        f"nao achei a imagem '{url_imagem}' em nenhum bucket ({', '.join(cache['buckets'])}). "
        "Se souber o bucket, ponha BUCKET_PANFLETOS=nome no chaves.env."
    )


def gemini_caixas(chave_g, imagem, mime, produtos):
    """Pergunta ao Gemini onde esta a FOTO de cada produto no panfleto. Devolve [{'n':1,'box_2d':[...]}]."""
    modelo = os.environ.get("GEMINI_MODEL", "gemini-flash-latest")
    lista = "\n".join(
        f"{i}. {(p.get('marca') or '').strip()} {(p.get('descricao') or '').strip()}".strip()
        for i, p in enumerate(produtos, 1)
    )
    prompt = (
        "Esta imagem e um panfleto de supermercado. Para cada produto da lista abaixo, encontre-o "
        "no panfleto e devolva a caixa que envolve SOMENTE a FOTO da embalagem ou do produto, "
        "sem o selo de preco, sem o texto do preco e sem produtos vizinhos. Se o produto nao "
        "aparecer ou nao tiver foto, nao inclua na resposta.\n\n"
        f"Produtos:\n{lista}\n\n"
        'Responda somente um JSON: lista de objetos {"n": numero_da_lista, '
        '"box_2d": [ymin, xmin, ymax, xmax]} com coordenadas inteiras de 0 a 1000.'
    )
    corpo = {
        "contents": [{"parts": [
            {"text": prompt},
            {"inline_data": {"mime_type": mime, "data": base64.b64encode(imagem).decode()}},
        ]}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json"},
    }
    r = requests.post(GEMINI_URL.format(modelo=modelo), headers={"x-goog-api-key": chave_g},
                      json=corpo, timeout=120)
    if r.status_code != 200:
        raise RuntimeError(f"Gemini respondeu {r.status_code}: {r.text[:200]}")
    texto = r.json()["candidates"][0]["content"]["parts"][0]["text"]
    texto = re.sub(r"^```(?:json)?|```$", "", texto.strip(), flags=re.M).strip()
    dados = json.loads(texto)
    return dados if isinstance(dados, list) else []


def caixa_em_pixels(box, largura, altura):
    """Valida a caixa do Gemini (0-1000) e converte para pixels. Devolve None se for estranha."""
    try:
        ymin, xmin, ymax, xmax = [float(v) for v in box]
    except (TypeError, ValueError):
        return None
    ymin, ymax = max(0, ymin), min(1000, ymax)
    xmin, xmax = max(0, xmin), min(1000, xmax)
    if ymax <= ymin or xmax <= xmin:
        return None
    esq, topo = int(xmin / 1000 * largura), int(ymin / 1000 * altura)
    dir_, base = int(xmax / 1000 * largura), int(ymax / 1000 * altura)
    w, h = dir_ - esq, base - topo
    if w < 40 or h < 40 or w < largura * 0.03 or h < altura * 0.03:
        return None
    if not 0.25 <= w / h <= 4:
        return None
    return esq, topo, dir_, base


def etapa_panfleto(url, chave, pendentes, gravar, max_panfletos, linhas):
    """Recorta do panfleto a foto dos produtos que ficaram sem imagem. Devolve quantos achou."""
    chave_g = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or ""
    if not chave_g:
        print("\nAviso: sem GEMINI_API_KEY no chaves.env, pulei o recorte do panfleto.")
        return 0
    try:
        from PIL import Image
    except ImportError:
        print("\nAviso: falta o Pillow (pip install pillow), pulei o recorte do panfleto.")
        return 0

    print(f"\nRecorte do panfleto: {len(pendentes)} produto(s) sem foto.")
    por_produto = {}
    for o in ofertas_dos_produtos(url, chave, [p["id"] for p in pendentes]):
        pf = o.get("panfleto")
        if not pf or not pf.get("url_imagem"):
            continue
        atual = por_produto.get(o["produto_id"])
        if atual is None or (pf.get("data_coleta") or "") > (atual.get("data_coleta") or ""):
            por_produto[o["produto_id"]] = pf

    grupos = {}
    for p in pendentes:
        pf = por_produto.get(p["id"])
        if pf:
            grupos.setdefault(pf["id"], {"pf": pf, "produtos": []})["produtos"].append(p)
        else:
            print(f"   {p.get('descricao')}: sem panfleto ligado a oferta")

    achados, cache = 0, {}
    pasta_teste = os.path.join(PASTA, "recortes_teste")
    if not gravar:
        os.makedirs(pasta_teste, exist_ok=True)
    lista = list(grupos.items())
    if len(lista) > max_panfletos:
        print(f"   {len(lista)} panfletos, tratando so {max_panfletos} (--max-panfletos) para poupar a cota do Gemini.")
    for k, (pid, g) in enumerate(lista[:max_panfletos], 1):
        pf, prods = g["pf"], g["produtos"]
        print(f"   panfleto {k}: {pf['url_imagem']} ({len(prods)} produto(s))")
        try:
            dados = baixar_panfleto(url, chave, pf["url_imagem"], cache)
            aberta = Image.open(io.BytesIO(dados))
            mime = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}.get(aberta.format, "image/jpeg")
            img = aberta.convert("RGB")
            caixas = gemini_caixas(chave_g, dados, mime, prods)
        except (RuntimeError, requests.RequestException, ValueError, KeyError, IndexError, OSError) as e:
            print(f"      falhou: {e}")
            if "429" in str(e):
                print("      Cota do Gemini acabou por hoje. Rode de novo amanha.")
                break
            continue
        for c in caixas:
            try:
                p = prods[int(c["n"]) - 1]
            except (KeyError, ValueError, IndexError, TypeError):
                continue
            px = caixa_em_pixels(c.get("box_2d"), img.width, img.height)
            if not px:
                print(f"      {p.get('descricao')}: caixa invalida, descartei")
                continue
            recorte = img.crop(px)
            achados += 1
            linha = linhas.get(p["id"])
            if linha is not None:
                linha.update({"status": "panfleto", "fonte": "panfleto", "foto_url": pf["url_imagem"],
                              "achado_nome": "recorte do panfleto"})
            if gravar:
                buf = io.BytesIO()
                recorte.save(buf, "JPEG", quality=90)
                try:
                    gravar_imagem(url, chave, p["id"], buf.getvalue(), "image/jpeg", f"panfleto:{pid}")
                    print(f"      {p.get('descricao')}: foto gravada")
                except requests.RequestException as e:
                    print(f"      {p.get('descricao')}: falhou ao gravar: {e}")
            else:
                recorte.save(os.path.join(pasta_teste, f"{p['id']}.jpg"), quality=90)
                print(f"      {p.get('descricao')}: recorte salvo em recortes_teste/")
        if k < min(len(lista), max_panfletos):
            time.sleep(PAUSA_SEGUNDOS)
    return achados


def main():
    ap = argparse.ArgumentParser(description="Busca fotos de produtos (Open Food Facts, Pixabay e panfleto)")
    ap.add_argument("--limite", type=int, default=20, help="quantos produtos tratar (padrao 20)")
    ap.add_argument("--gravar", action="store_true", help="baixa as fotos e grava no Supabase")
    ap.add_argument("--sem-pixabay", action="store_true", help="nao usar o Pixabay")
    ap.add_argument("--sem-panfleto", action="store_true", help="nao recortar fotos dos panfletos")
    ap.add_argument("--max-panfletos", type=int, default=8,
                    help="maximo de panfletos (= chamadas ao Gemini) por execucao (padrao 8)")
    args = ap.parse_args()

    carregar_env()
    url, chave = config_supabase()
    chave_pixabay = "" if args.sem_pixabay else os.environ.get("PIXABAY_API_KEY", "")
    if not args.sem_pixabay and not chave_pixabay:
        print("Aviso: sem PIXABAY_API_KEY no chaves.env, vou usar so o Open Food Facts e o recorte do panfleto.\n")

    produtos = produtos_sem_imagem(url, chave, args.limite)
    modo = "GRAVANDO" if args.gravar else "TESTE (nao baixa nada e nao mexe no banco)"
    print(f"{modo}: {len(produtos)} produto(s) sem imagem.\n")

    relatorio = []
    pendentes = []  # sem foto ate aqui: vao para o recorte do panfleto
    n_off = n_pixabay = 0
    for i, p in enumerate(produtos, 1):
        tem_marca = bool((p.get("marca") or "").strip())
        print(f"[{i}/{len(produtos)}] {p.get('descricao')} ({p.get('categoria')})")

        status, melhor, nota_melhor = "sem_resultado", None, 0.0
        escolha = None  # (url_da_foto, fonte, nome_achado, marca_achada)
        usou_off = False

        # 1) Produto COM marca: Open Food Facts (foto real da embalagem)
        if tem_marca:
            usou_off = True
            consulta = montar_consulta(p)
            print(f"   buscando: {consulta}")
            resultados = buscar_off(consulta)
            if resultados == []:  # nada achado: tenta uma busca mais aberta (marca + 1 palavra)
                curta = montar_consulta(p, curta=True)
                if curta and curta != consulta:
                    time.sleep(PAUSA_SEGUNDOS)
                    print(f"   tentando de novo com: {curta}")
                    resultados = buscar_off(curta)

            if resultados is None:
                status = "erro_busca"
            else:
                com_foto = sum(1 for c in resultados if url_da_foto(c))
                print(f"   {len(resultados)} resultado(s), {com_foto} com foto")
                for cand in resultados:
                    if not url_da_foto(cand):
                        continue
                    nota, marca_ok = avaliar(p, cand)
                    if melhor is None or (marca_ok, nota) > melhor[1:]:
                        melhor = (cand, marca_ok, nota)
                if melhor:
                    cand, marca_ok, nota_melhor = melhor
                    status = "ok" if aceitar(nota_melhor, marca_ok, tem_marca) else "duvida"
                    print(f"   OFF {status}: {cand.get('product_name')} | {cand.get('brands')} | nota {nota_melhor:.2f}")
                    if status == "ok":
                        n_off += 1
                        escolha = (url_da_foto(cand), f"openfoodfacts:{cand.get('code')}",
                                   cand.get("product_name", ""), cand.get("brands", ""))
                else:
                    print("   OFF: sem resultado com foto")

        # 2) Produto SEM marca: Pixabay (foto generica do tipo de produto)
        if escolha is None and chave_pixabay and not tem_marca:
            termo = termo_generico(p)
            if termo:
                print(f"   Pixabay: {termo}")
                foto = buscar_pixabay(termo, chave_pixabay)
                if foto and foto["url"]:
                    status = "generica"
                    n_pixabay += 1
                    escolha = (foto["url"], f"pixabay:{foto['id']}:{foto['fotografo']}", foto["alt"], "")
                    print(f"   Pixabay ok: foto de {foto['fotografo']}")
                else:
                    print("   Pixabay: nada encontrado")
                time.sleep(1.0)

        if escolha is None:
            pendentes.append(p)

        # 3) grava (so com --gravar)
        if escolha and args.gravar:
            try:
                img = requests.get(escolha[0], headers=headers_off(), timeout=40)
                img.raise_for_status()
                tipo = img.headers.get("Content-Type", "image/jpeg").split(";")[0]
                gravar_imagem(url, chave, p["id"], img.content, tipo, escolha[1])
                print("   foto gravada")
            except requests.RequestException as e:
                print(f"   falhou ao gravar: {e}")

        relatorio.append({
            "produto_id": p["id"],
            "descricao": p.get("descricao"),
            "marca": p.get("marca"),
            "categoria": p.get("categoria"),
            "status": status,
            "fonte": escolha[1].split(":")[0] if escolha else "",
            "nota": f"{nota_melhor:.2f}",
            "achado_nome": escolha[2] if escolha else (melhor[0].get("product_name", "") if melhor else ""),
            "achado_marca": escolha[3] if escolha else (melhor[0].get("brands", "") if melhor else ""),
            "foto_url": escolha[0] if escolha else (url_da_foto(melhor[0]) if melhor else ""),
        })
        if i < len(produtos):
            time.sleep(PAUSA_SEGUNDOS if usou_off else 0.2)

    n_panfleto = 0
    if pendentes and not args.sem_panfleto:
        n_panfleto = etapa_panfleto(url, chave, pendentes, args.gravar, args.max_panfletos,
                                    {r["produto_id"]: r for r in relatorio})

    caminho = os.path.join(PASTA, "resultado_imagens.csv")
    with open(caminho, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(relatorio[0].keys()) if relatorio else ["produto_id"])
        w.writeheader()
        w.writerows(relatorio)

    total = len(produtos)
    sem = total - n_off - n_pixabay - n_panfleto
    print(f"\nResumo de {total} produtos: {n_off} com foto real (Open Food Facts), "
          f"{n_pixabay} com foto generica (Pixabay), {n_panfleto} recortados do panfleto, "
          f"{sem} sem foto (vao de icone).")
    print(f"Relatorio: {caminho}")
    if not args.gravar:
        print("Se o resultado for bom, rode: python buscar_imagens.py --gravar")


if __name__ == "__main__":
    main()