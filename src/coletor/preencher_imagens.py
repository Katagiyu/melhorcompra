"""
Preenche a foto dos produtos JA CADASTRADOS que ainda estao sem imagem.

Como funciona:
  1. Pega os produtos com imagem_path vazio.
  2. Descobre em qual panfleto cada um apareceu (tabela oferta -> panfleto).
  3. Baixa a imagem do panfleto (bucket "panfletos") e pergunta ao Gemini onde esta a foto
     de cada um desses produtos (so a posicao; nao cria produto nem oferta).
  4. Recorta, envia para o bucket "produtos" e grava imagem_path / imagem_fonte no produto.

POR PADRAO SO TESTA: salva os recortes numa pasta local para voce conferir e NAO mexe no
banco nem no bucket. Para gravar de verdade, use --gravar.

Uso (rode dentro da pasta coletor):
  python preencher_imagens.py                     # teste: ate 3 panfletos, recortes em recortes_preenchimento/
  python preencher_imagens.py --max-panfletos 10  # teste com mais panfletos
  python preencher_imagens.py --gravar            # grava no banco e no bucket

Observacoes:
  - Produto que ja tem imagem nunca e alterado.
  - Se a imagem do panfleto ja foi apagada pela limpeza, esse panfleto e pulado.
  - Produto que o Gemini nao achar com clareza continua sem imagem (o app usa o icone).
"""
import argparse
import io
import os
import re
import time
from pathlib import Path

from google import genai
from google.genai import types
from PIL import Image
from supabase import create_client

import leitor  # carrega o chaves.env, o modelo do Gemini e as funcoes de recorte/envio

PASTA_TESTE = Path(__file__).parent / "recortes_preenchimento"
LOTE = 100  # ids por consulta ao banco

PROMPT = """Esta imagem e um panfleto de supermercado brasileiro.
Abaixo ha uma lista numerada de produtos que podem aparecer nela:

{LISTA}

Para cada produto da lista, informe onde esta a FOTO dele na imagem.

Responda APENAS com um JSON valido, sem texto antes ou depois e sem ```.
Formato: [{"n": numero_do_produto, "caixa_imagem": [ymin, xmin, ymax, xmax] ou null, "limpa": true ou false}]

Regras:
- caixa_imagem e o retangulo JUSTO em volta da foto do produto (a embalagem ou o item).
  NAO inclua selos ou etiquetas de preco (os circulos ou faixas com valores), textos de
  oferta nem o fundo colorido do panfleto. Se um selo de preco cobrir parte da foto, encolha
  a caixa para a maior parte do produto que fique livre dele. Coordenadas inteiras de 0 a
  1000 relativas a imagem inteira, na ordem [ymin, xmin, ymax, xmax] (0,0 e o canto
  superior esquerdo).
- limpa: true somente se a caixa final nao tem nenhum preco, selo ou texto de oferta dentro
  dela; se nao foi possivel evitar, false. Se caixa_imagem for null, use false.
- Use null se o produto nao aparece nesta imagem, se nao ha foto clara dele ou se a foto
  esta cortada. Nao adivinhe: na duvida, null.
- Se houver varias fotos do mesmo produto (variacoes), escolha a foto principal.
- Inclua TODOS os numeros da lista na resposta.
"""


def em_lotes(lista, tamanho=LOTE):
    for i in range(0, len(lista), tamanho):
        yield lista[i : i + tamanho]


def perguntar_caixas(gemini, imagem, mime, produtos):
    """Pergunta ao Gemini a posicao de cada produto. Devolve {numero: (caixa, limpa)}; caixa pode ser None."""
    lista = "\n".join(
        f"{n}. {p['descricao']}" + (f" ({p['marca']})" if p.get("marca") else "")
        for n, p in enumerate(produtos, start=1)
    )
    prompt = PROMPT.replace("{LISTA}", lista)
    espera = 20
    for tentativa in range(4):
        try:
            resposta = gemini.models.generate_content(
                model=leitor.MODELO,
                contents=[types.Part.from_bytes(data=imagem, mime_type=mime), prompt],
                config=types.GenerateContentConfig(response_mime_type="application/json"),
            )
            dados = leitor.limpar_json(resposta.text)
            if isinstance(dados, dict):  # as vezes vem {"produtos": [...]}
                dados = next((v for v in dados.values() if isinstance(v, list)), [])
            caixas = {}  # numero -> (caixa, limpa)
            for item in dados:
                try:
                    caixas[int(item["n"])] = (item.get("caixa_imagem"), item.get("limpa") is not False)
                except (KeyError, TypeError, ValueError):
                    continue
            return caixas
        except Exception as e:
            texto = str(e)
            limite = "429" in texto or "RESOURCE_EXHAUSTED" in texto or "503" in texto
            if limite and tentativa < 3:
                print(f"   limite ou instabilidade da API, aguardando {espera}s...")
                time.sleep(espera)
                espera *= 2
                continue
            raise


def nome_arquivo(texto):
    return re.sub(r"[^a-z0-9]+", "_", leitor.normalizar(texto))[:40].strip("_") or "produto"


def main():
    ap = argparse.ArgumentParser(description="Preenche a foto dos produtos ja cadastrados")
    ap.add_argument("--gravar", action="store_true", help="grava no banco e no bucket (sem isso so testa)")
    ap.add_argument(
        "--incluir-com-preco", action="store_true",
        help="tambem usa recortes em que o Gemini avisou que o preco/selo aparece na foto",
    )
    ap.add_argument("--max-panfletos", type=int, default=3, help="quantos panfletos processar (padrao 3)")
    args = ap.parse_args()

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    gemini = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

    # 1) produtos sem imagem
    sem_imagem = (
        sb.table("produto")
        .select("id, descricao, marca, imagem_path")
        .is_("imagem_path", "null")
        .limit(1000)
        .execute()
        .data
    )
    print(f"{len(sem_imagem)} produto(s) sem imagem")
    if not sem_imagem:
        return
    por_id = {p["id"]: p for p in sem_imagem}

    # 2) em quais panfletos cada um apareceu
    ofertas = []
    for lote in em_lotes(list(por_id)):
        ofertas += (
            sb.table("oferta").select("produto_id, panfleto_id").in_("produto_id", lote).execute().data
        )
    produtos_do_panfleto = {}  # panfleto_id -> [produto_id, ...]
    for o in ofertas:
        if o.get("panfleto_id"):
            lista = produtos_do_panfleto.setdefault(o["panfleto_id"], [])
            if o["produto_id"] not in lista:
                lista.append(o["produto_id"])
    if not produtos_do_panfleto:
        print("Nenhum desses produtos esta ligado a um panfleto (oferta.panfleto_id vazio).")
        return

    # 3) dados dos panfletos (imagem), os mais recentes primeiro
    panfletos = []
    for lote in em_lotes(list(produtos_do_panfleto)):
        panfletos += (
            sb.table("panfleto").select("id, url_imagem, data_coleta").in_("id", lote).execute().data
        )
    panfletos.sort(key=lambda p: p["data_coleta"], reverse=True)
    panfletos = panfletos[: args.max_panfletos]
    print(f"{len(produtos_do_panfleto)} panfleto(s) com produtos sem imagem; processando {len(panfletos)}")
    if not args.gravar:
        print(f"MODO TESTE: nada sera gravado. Recortes em: {PASTA_TESTE}\n")

    resolvidos = set()  # produtos que ja ganharam imagem nesta rodada
    total_ok = 0
    for pf in panfletos:
        ids = [i for i in produtos_do_panfleto[pf["id"]] if i not in resolvidos]
        if not ids:
            continue
        produtos = [por_id[i] for i in ids]
        print(f"- {pf['url_imagem']} ({len(produtos)} produto(s) para achar)")
        try:
            imagem = sb.storage.from_(leitor.BUCKET).download(pf["url_imagem"])
            foto = Image.open(io.BytesIO(imagem)).convert("RGB")
        except Exception as e:
            print(f"   pulado (nao consegui baixar/abrir a imagem do panfleto): {str(e)[:120]}")
            continue
        mime = "image/jpeg" if pf["url_imagem"].lower().endswith((".jpg", ".jpeg")) else "image/png"
        try:
            caixas = perguntar_caixas(gemini, imagem, mime, produtos)
        except Exception as e:
            print(f"   ERRO no Gemini: {str(e)[:200]}")
            continue

        for n, produto in enumerate(produtos, start=1):
            caixa, limpa = caixas.get(n, (None, True))
            if not caixa:
                print(f"   sem foto clara: {produto['descricao']}")
                continue
            if not limpa and not args.incluir_com_preco:
                print(f"   preco na foto, pulado: {produto['descricao']}")
                continue
            if args.gravar:
                if leitor.salvar_imagem_produto(sb, produto, foto, caixa):
                    resolvidos.add(produto["id"])
                    total_ok += 1
                    print(f"   gravado: {produto['descricao']}")
                else:
                    print(f"   recorte invalido: {produto['descricao']} (caixa {caixa})")
            else:
                jpg = leitor.recortar_produto(foto, caixa)
                if jpg is None:
                    print(f"   recorte invalido: {produto['descricao']} (caixa {caixa})")
                    continue
                pasta = PASTA_TESTE / Path(pf["url_imagem"]).stem
                pasta.mkdir(parents=True, exist_ok=True)
                (pasta / f"{n:02d}_{nome_arquivo(produto['descricao'])}.jpg").write_bytes(jpg)
                resolvidos.add(produto["id"])
                total_ok += 1
                print(f"   recortado: {produto['descricao']}")
        time.sleep(leitor.PAUSA_ENTRE_CHAMADAS)

    verbo = "gravada(s) no banco" if args.gravar else "recortada(s) para conferir"
    print(f"\n{total_ok} imagem(ns) {verbo}.")
    if not args.gravar:
        print("Se os recortes estiverem certos, rode: python preencher_imagens.py --gravar")


if __name__ == "__main__":
    main()