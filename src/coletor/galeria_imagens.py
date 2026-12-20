"""
Galeria para conferir as fotos dos produtos que ja foram gravadas no banco.

Gera o arquivo galeria_produtos.html (so le o banco, nao altera nada) e abre no navegador.
Clique nos cards com foto ruim (preco na foto, produto errado...): eles ficam marcados em
vermelho e a caixa de baixo mostra o SQL pronto para tirar essas fotos do banco.

Depois de rodar o SQL, o produto fica sem imagem e o preencher_imagens.py pode tentar de novo
(ele sobrescreve o arquivo antigo no bucket).

Uso (dentro da pasta coletor):
  python galeria_imagens.py
"""
import html
import os
import webbrowser
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

load_dotenv(Path(__file__).parent / "chaves.env")

SAIDA = Path(__file__).parent / "galeria_produtos.html"
BUCKET = "produtos"


def todas_as_linhas(consulta, tamanho=1000):
    linhas, inicio = [], 0
    while True:
        lote = consulta().range(inicio, inicio + tamanho - 1).execute().data
        linhas += lote
        if len(lote) < tamanho:
            return linhas
        inicio += tamanho


def main():
    base = os.environ["SUPABASE_URL"].strip().rstrip("/")
    sb = create_client(base, os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    produtos = todas_as_linhas(
        lambda: sb.table("produto")
        .select("id, descricao, marca, imagem_path, imagem_fonte")
        .not_.is_("imagem_path", "null")
        .order("descricao")
    )
    print(f"{len(produtos)} produto(s) com imagem")

    cards = []
    for p in produtos:
        url = f"{base}/storage/v1/object/public/{BUCKET}/{p['imagem_path']}"
        marca = f" · {html.escape(p['marca'])}" if p.get("marca") else ""
        cards.append(
            f'<div class="card" data-id="{html.escape(p["id"])}">'
            f'<img loading="lazy" src="{html.escape(url)}" alt="">'
            f'<div class="nome">{html.escape(p["descricao"])}{marca}</div>'
            f'<div class="fonte">{html.escape(p.get("imagem_fonte") or "")}</div></div>'
        )

    pagina = f"""<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>Galeria de produtos</title>
<style>
  body {{ font-family: system-ui, sans-serif; margin: 0; padding: 16px 16px 190px; background: #f4f4f4; }}
  h1 {{ font-size: 18px; margin: 0 0 12px; }}
  .grade {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }}
  .card {{ background: #fff; border: 3px solid transparent; border-radius: 8px; padding: 8px; cursor: pointer; }}
  .card img {{ width: 100%; height: 150px; object-fit: contain; background: #fafafa; }}
  .card.ruim {{ border-color: #d32f2f; background: #fdecea; }}
  .nome {{ font-size: 12px; margin-top: 6px; }}
  .fonte {{ font-size: 10px; color: #888; }}
  .barra {{ position: fixed; left: 0; right: 0; bottom: 0; background: #fff; border-top: 1px solid #ccc; padding: 10px 16px; }}
  textarea {{ width: 100%; height: 70px; font-family: monospace; font-size: 12px; }}
  button {{ padding: 6px 12px; margin-right: 8px; }}
</style></head><body>
<h1>{len(produtos)} produto(s) com foto. Clique nos que estao ruins.</h1>
<div class="grade">
{chr(10).join(cards)}
</div>
<div class="barra">
  <button id="copiar">Copiar SQL</button><span id="contagem">0 marcado(s)</span>
  <textarea id="sql" readonly placeholder="Marque os produtos ruins para gerar o SQL"></textarea>
</div>
<script>
  const sql = document.getElementById('sql'), contagem = document.getElementById('contagem');
  function atualizar() {{
    const ids = [...document.querySelectorAll('.card.ruim')].map(c => "'" + c.dataset.id + "'");
    contagem.textContent = ids.length + ' marcado(s)';
    sql.value = ids.length
      ? 'update produto set imagem_path = null, imagem_fonte = null where id in (' + ids.join(', ') + ');'
      : '';
  }}
  document.querySelectorAll('.card').forEach(c => c.addEventListener('click', () => {{ c.classList.toggle('ruim'); atualizar(); }}));
  document.getElementById('copiar').addEventListener('click', () => {{
    sql.select();
    if (navigator.clipboard) navigator.clipboard.writeText(sql.value).catch(() => document.execCommand('copy'));
    else document.execCommand('copy');
  }});
</script></body></html>"""
    SAIDA.write_text(pagina, encoding="utf-8")
    print(f"Galeria salva em: {SAIDA}")
    webbrowser.open(SAIDA.as_uri())


if __name__ == "__main__":
    main()