"""
Leitor de panfletos.

Pega no banco os panfletos com status 'pendente', baixa a imagem do Storage, manda
para o Gemini ler e grava os produtos e as ofertas. Depois marca o panfleto como
'lido' (ou 'erro', com a mensagem na coluna `erro`).

Falhas passageiras da API (limite por minuto, 503) e cota diaria esgotada NAO marcam o
panfleto como 'erro': ele continua 'pendente' para a proxima execucao.

Uso:
  python leitor.py

Para tentar de novo um panfleto que deu erro, volte o status dele para 'pendente'
no Table Editor do Supabase.
"""
import io
import json
import mimetypes
import os
import re
import time
import unicodedata
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types
from PIL import Image
from supabase import create_client

load_dotenv(Path(__file__).parent / "chaves.env")

BUCKET = "panfletos"
BUCKET_PRODUTOS = "produtos"  # bucket publico com a foto de cada produto
MARGEM_RECORTE = 0.005  # folga ao redor do produto (0,5% da imagem; pequena para nao pegar o preco)
LADO_MINIMO_PX = 80  # recorte menor que isso e considerado ruim e descartado
LADO_MAXIMO_PX = 700  # reduz a foto para nao pesar no app
MODELO = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")  # confira o nome no "Get code" do AI Studio
VALIDADE_PADRAO_DIAS = 7  # usado quando o panfleto nao informa ate quando vale
PAUSA_ENTRE_CHAMADAS = 8  # segundos; a faixa gratuita tem limite de chamadas por minuto
MAX_MARCAS_NO_PROMPT = 300  # quantas marcas ja cadastradas vao no prompt
FALHAS_COTA_PARA_PARAR = 3  # quantas falhas de cota diaria seguidas encerram a execucao
PROMPT = (Path(__file__).parent / "prompts" / "panfleto.txt").read_text(encoding="utf-8")

# validacao das caixas de imagem (escala 0-1000 do Gemini)
CAIXA_LADO_MIN = 40  # lado menor que 4% da imagem: provavelmente nao e uma foto de produto
CAIXA_AREA_MAX = 600_000  # caixa com mais de 60% da imagem: pegou o cartao ou a pagina toda
CAIXA_PROPORCAO_MAX = 5.0  # caixa muito comprida ou muito alta
IOU_REPETIDA = 0.7  # duas ofertas com caixas quase iguais = foto compartilhada, nao serve

UNIDADES = {"g", "kg", "ml", "l", "un"}
CONDICOES = {"clube", "limite", "leve_pague", "quantidade_minima", "dia_especifico"}
CATEGORIAS = {
    "Mercearia", "Bebidas", "Bebidas alcoólicas", "Carnes", "Frios", "Hortifruti",
    "Laticínios", "Padaria", "Limpeza", "Higiene", "Congelados", "Pet", "Bazar", "Outros",
}
DIAS_SEMANA = [
    "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira",
    "sexta-feira", "sábado", "domingo",
]
ABREVIACOES = {
    "refrig": "refrigerante", "pct": "pacote", "fd": "fardo", "cx": "caixa",
    "aero": "aerossol", "t1": "tipo 1", "trad": "tradicional",
}


class ErroTemporario(Exception):
    """Falha que passa sozinha (limite por minuto, 503). O panfleto continua pendente."""


class CotaDiaria(ErroTemporario):
    """Cota diaria da API esgotada: esperar alguns segundos nao adianta."""


def classificar_erro(texto):
    """Devolve 'cota diaria', 'limite por minuto', 'servidor sobrecarregado (503)' ou None."""
    if "PerDay" in texto or "per day" in texto.lower():
        return "cota diaria"
    if "429" in texto or "RESOURCE_EXHAUSTED" in texto:
        return "limite por minuto"
    if "503" in texto or "UNAVAILABLE" in texto:
        return "servidor sobrecarregado (503)"
    return None


def agora():
    return datetime.now(timezone.utc).isoformat()


def hoje_texto():
    hoje = date.today()
    return f"{hoje.isoformat()} ({DIAS_SEMANA[hoje.weekday()]})"


def normalizar(texto):
    texto = unicodedata.normalize("NFKD", texto or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", texto).strip().lower()


def normalizar_nome(texto):
    """Normaliza para comparar: sem acento/maiuscula/pontuacao e com abreviacoes expandidas."""
    t = normalizar(texto)
    t = re.sub(r"\bl\.\s?v\.?", "longa vida", t)
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return " ".join(ABREVIACOES.get(p, p) for p in t.split())


def para_base(quantidade, unidade):
    """Converte kg -> g e l -> ml para que 5kg e 5000g gerem a mesma chave."""
    if quantidade is None or unidade not in UNIDADES:
        return "", ""
    if unidade == "kg":
        return f"{round(quantidade * 1000, 3):g}", "g"
    if unidade == "l":
        return f"{round(quantidade * 1000, 3):g}", "ml"
    return f"{round(quantidade, 3):g}", unidade


def chave_produto(produto, marca, quantidade, unidade):
    """Chave unica do produto: nome + marca + quantidade em unidade base, tudo normalizado."""
    qtd, un = para_base(quantidade, unidade)
    return f"{normalizar_nome(produto)}|{normalizar_nome(marca)}|{qtd}|{un}"


def montar_descricao(produto, quantidade, unidade, por_kg):
    """Texto de exibicao no mesmo estilo de antes: 'Arroz branco tipo 1 5kg', 'Queijo mussarela (kg)'."""
    if por_kg:
        return f"{produto} (kg)"
    if quantidade is None or unidade not in UNIDADES:
        return produto
    if re.search(r"\d\s*x\s*\d", produto.lower()):  # pacote multiplo ja escrito, ex.: 18x350ml
        return produto
    numero = f"{quantidade:g}".replace(".", ",")
    return f"{produto} {numero}{unidade}"


def para_numero(valor):
    try:
        numero = float(str(valor).replace("R$", "").replace(",", ".").strip())
    except (TypeError, ValueError):
        return None
    return numero if numero > 0 else None


def para_data(texto):
    try:
        return date.fromisoformat(str(texto)[:10])
    except (TypeError, ValueError):
        return None


def limpar_json(texto):
    texto = re.sub(r"^```(?:json)?\s*|\s*```$", "", texto.strip())
    return json.loads(texto)


def carregar_marcas(sb):
    """Marcas ja cadastradas (as mais frequentes), para o Gemini repetir a mesma grafia."""
    try:
        linhas = sb.table("produto").select("marca").execute().data
    except Exception:
        return "(nenhuma ainda)"
    contagem = Counter(l["marca"] for l in linhas if l.get("marca"))
    marcas = sorted(m for m, _ in contagem.most_common(MAX_MARCAS_NO_PROMPT))
    return ", ".join(marcas) or "(nenhuma ainda)"


def ler_panfleto(gemini, imagem, mime="image/png", marcas="(nenhuma ainda)"):
    """Manda a imagem para o Gemini e devolve o JSON de ofertas.
    Lanca CotaDiaria (cota do dia acabou) ou ErroTemporario (limite por minuto/503 que nao passou
    depois das tentativas); qualquer outro erro sobe como estava."""
    prompt = PROMPT.replace("{DATA_HOJE}", hoje_texto()).replace("{MARCAS_CONHECIDAS}", marcas)
    espera = 20
    for tentativa in range(4):
        try:
            resposta = gemini.models.generate_content(
                model=MODELO,
                contents=[types.Part.from_bytes(data=imagem, mime_type=mime), prompt],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json", temperature=0
                ),
            )
            return limpar_json(resposta.text)
        except Exception as e:
            texto = str(e)
            tipo = classificar_erro(texto)
            if tipo == "cota diaria":
                raise CotaDiaria(texto[:200])
            if tipo and tentativa < 3:
                print(f"   {tipo}, aguardando {espera}s...")
                time.sleep(espera)
                espera *= 2
                continue
            if tipo:
                raise ErroTemporario(f"{tipo}: {texto[:200]}")
            raise


# ---------------------------------------------------------------- imagens dos produtos

def caixa_utilizavel(caixa):
    """Valida a caixa [ymin, xmin, ymax, xmax] (0-1000). Devolve a caixa ou None se for suspeita."""
    try:
        ymin, xmin, ymax, xmax = [max(0.0, min(1000.0, float(v))) for v in caixa]
    except (TypeError, ValueError):
        return None
    larg, alt = xmax - xmin, ymax - ymin
    if larg < CAIXA_LADO_MIN or alt < CAIXA_LADO_MIN:
        return None
    if larg * alt > CAIXA_AREA_MAX:
        return None
    if max(larg / alt, alt / larg) > CAIXA_PROPORCAO_MAX:
        return None
    return [ymin, xmin, ymax, xmax]


def iou(a, b):
    y1, x1 = max(a[0], b[0]), max(a[1], b[1])
    y2, x2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0, y2 - y1) * max(0, x2 - x1)
    area_a = (a[2] - a[0]) * (a[3] - a[1])
    area_b = (b[2] - b[0]) * (b[3] - b[1])
    uniao = area_a + area_b - inter
    return inter / uniao if uniao else 0.0


def preparar_caixas(ofertas):
    """Uma caixa validada por oferta (ou None). Caixas que se sobrepoem demais viram None nas duas:
    significa que o Gemini apontou a mesma foto para ofertas diferentes."""
    caixas = []
    for o in ofertas:
        usar = o.get("caixa_limpa") is not False  # so usa se o Gemini disse que nao pega preco/selo
        caixas.append(caixa_utilizavel(o.get("caixa_imagem")) if usar else None)
    repetidas = set()
    for i in range(len(caixas)):
        for j in range(i + 1, len(caixas)):
            if caixas[i] and caixas[j] and iou(caixas[i], caixas[j]) > IOU_REPETIDA:
                repetidas.update((i, j))
    return [None if i in repetidas else c for i, c in enumerate(caixas)]


def recortar_produto(foto, caixa):
    """Recorta o produto do panfleto. `caixa` = [ymin, xmin, ymax, xmax] em escala 0-1000
    (formato do Gemini). Devolve os bytes do JPEG ou None se o recorte nao servir."""
    try:
        ymin, xmin, ymax, xmax = [max(0.0, min(1000.0, float(v))) for v in caixa]
    except (TypeError, ValueError):
        return None
    if ymax <= ymin or xmax <= xmin:
        return None
    larg, alt = foto.size
    esq = max(0, int((xmin / 1000 - MARGEM_RECORTE) * larg))
    topo = max(0, int((ymin / 1000 - MARGEM_RECORTE) * alt))
    dir_ = min(larg, int((xmax / 1000 + MARGEM_RECORTE) * larg))
    base = min(alt, int((ymax / 1000 + MARGEM_RECORTE) * alt))
    recorte = foto.crop((esq, topo, dir_, base))
    if min(recorte.size) < LADO_MINIMO_PX:
        return None
    recorte.thumbnail((LADO_MAXIMO_PX, LADO_MAXIMO_PX))
    saida = io.BytesIO()
    recorte.save(saida, "JPEG", quality=85)
    return saida.getvalue()


def salvar_imagem_produto(sb, produto, foto, caixa, tipo_foto=None):
    """Sobe o recorte para o bucket `produtos` e grava o caminho no produto.
    Grava se o produto ainda nao tem imagem, ou se a nova e foto de embalagem e a atual nao era.
    Nunca derruba a leitura do panfleto."""
    if foto is None or not caixa:
        return False
    ja_tem = bool(produto.get("imagem_path"))
    melhora = ja_tem and tipo_foto == "embalagem" and produto.get("imagem_tipo") != "embalagem"
    if ja_tem and not melhora:
        return False
    try:
        jpg = recortar_produto(foto, caixa)
        if jpg is None:
            return False
        caminho = f"{produto['id']}.jpg"
        sb.storage.from_(BUCKET_PRODUTOS).upload(
            caminho, jpg, {"content-type": "image/jpeg", "upsert": "true"}
        )
        sb.table("produto").update(
            {"imagem_path": caminho, "imagem_fonte": "panfleto", "imagem_tipo": tipo_foto}
        ).eq("id", produto["id"]).execute()
        return True
    except Exception as e:
        print(f"   aviso: nao salvei a imagem de {produto.get('descricao')}: {e}")
        return False


# ---------------------------------------------------------------- gravacao

def gravar_ofertas(sb, panfleto, dados, imagem_bytes=None):
    """Grava produtos e ofertas do panfleto. Devolve (gravadas, ignoradas, imagens)."""
    inicio = (
        para_data(dados.get("data_inicio"))
        or para_data(panfleto.get("data_publicacao"))
        or date.today()
    )
    fim = para_data(dados.get("data_fim")) or inicio + timedelta(days=VALIDADE_PADRAO_DIAS)

    try:
        foto = Image.open(io.BytesIO(imagem_bytes)).convert("RGB") if imagem_bytes else None
    except Exception:
        foto = None

    ofertas = [o for o in (dados.get("ofertas") or []) if isinstance(o, dict)]
    caixas = preparar_caixas(ofertas)

    gravadas = ignoradas = imagens = 0
    for o, caixa in zip(ofertas, caixas):
        nome = (o.get("produto") or "").strip()
        marca = (o.get("marca") or "").strip() or None
        preco = para_numero(o.get("valor_varejo"))
        if o.get("confianca") == "baixa" or not nome or preco is None:
            ignoradas += 1
            continue

        por_kg = o.get("preco_por_kg") is True
        quantidade = para_numero(o.get("quantidade"))
        unidade = o.get("unidade") if o.get("unidade") in UNIDADES else None
        if por_kg:
            quantidade, unidade = 1.0, "kg"
        elif quantidade is None or unidade is None:
            quantidade = unidade = None

        categoria = (o.get("categoria") or "Outros").strip()
        if categoria not in CATEGORIAS:
            categoria = "Outros"
        condicao = o.get("condicao") if o.get("condicao") in CONDICOES else None
        variacoes = [str(v).strip() for v in (o.get("variacoes") or []) if str(v).strip()]

        produto = (
            sb.table("produto")
            .upsert(
                {
                    "descricao": montar_descricao(nome, quantidade, unidade, por_kg),
                    "marca": marca,
                    "categoria": categoria,
                    "quantidade": quantidade,
                    "unidade": unidade,
                    "chave": chave_produto(nome, marca, quantidade, unidade),
                },
                on_conflict="chave",
            )
            .execute()
            .data[0]
        )
        sb.table("oferta").upsert(
            {
                "produto_id": produto["id"],
                "supermercado_id": panfleto["supermercado_id"],
                "panfleto_id": panfleto["id"],
                "valor_original": para_numero(o.get("valor_original")),
                "valor_varejo": preco,
                "valor_clube": para_numero(o.get("valor_clube")),
                "valor_atacado": para_numero(o.get("valor_atacado")),
                "condicao": condicao,
                "variacoes": variacoes,
                "data_inicio": inicio.isoformat(),
                "data_fim": fim.isoformat(),
                "observacao": (o.get("observacao") or None),
            },
            on_conflict="produto_id,supermercado_id,data_inicio",
        ).execute()
        gravadas += 1

        tipo_foto = o.get("tipo_foto") if o.get("tipo_foto") in ("embalagem", "generica") else None
        if salvar_imagem_produto(sb, produto, foto, caixa, tipo_foto):
            imagens += 1
    return gravadas, ignoradas, imagens


def main():
    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    gemini = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

    pendentes = (
        sb.table("panfleto")
        .select("id, supermercado_id, url_imagem, data_publicacao")
        .eq("status", "pendente")
        .order("data_coleta")
        .execute()
        .data
    )
    print(f"{len(pendentes)} panfleto(s) pendente(s)")

    falhas_cota = 0  # falhas de cota diaria seguidas
    for p in pendentes:
        print(f"- {p['url_imagem']}")
        try:
            imagem = sb.storage.from_(BUCKET).download(p["url_imagem"])
            mime = mimetypes.guess_type(p["url_imagem"])[0] or "image/png"
            dados = ler_panfleto(gemini, imagem, mime, carregar_marcas(sb))
            gravadas, ignoradas, imagens = gravar_ofertas(sb, p, dados, imagem)
            nota = f"{ignoradas} oferta(s) ignorada(s) (baixa confianca ou dado invalido)" if ignoradas else None
            sb.table("panfleto").update(
                {"status": "lido", "processado_em": agora(), "erro": nota}
            ).eq("id", p["id"]).execute()
            falhas_cota = 0
            print(f"  {gravadas} oferta(s) gravada(s), {ignoradas} ignorada(s), {imagens} imagem(ns) de produto salva(s)")
        except CotaDiaria:
            falhas_cota += 1
            print("  cota diaria da API; este panfleto continua pendente")
            if falhas_cota >= FALHAS_COTA_PARA_PARAR:
                print(f"Cota diaria esgotada ({FALHAS_COTA_PARA_PARAR} falhas seguidas). "
                      "Parando; rode de novo quando renovar.")
                break
        except ErroTemporario as e:
            print(f"  falha temporaria, continua pendente: {e}")
        except Exception as e:
            sb.table("panfleto").update(
                {"status": "erro", "processado_em": agora(), "erro": str(e)[:500]}
            ).eq("id", p["id"]).execute()
            print(f"  ERRO: {e}")
        time.sleep(PAUSA_ENTRE_CHAMADAS)


if __name__ == "__main__":
    main()