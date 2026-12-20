"""
Envia panfletos que voce ja tem salvos no computador (sem passar pelo Instagram):
sobe a imagem para o Storage do Supabase e cadastra em `panfleto` com status
'pendente'. Depois e so rodar o leitor.py, que le as imagens e grava as ofertas.

Serve para testar o leitor.py sem depender do Instagram e tambem como saida
manual quando o coleta.py nao funcionar.

Uso:
  python enviar_manual.py vnautosservico                    # usa as imagens de panfletos_teste/
  python enviar_manual.py vnautosservico foto1.jpg foto2.png
  python enviar_manual.py supermercadobarzali C:\\caminho\\da\\pasta   # todas as imagens da pasta
(o primeiro argumento e o perfil do mercado no Instagram, sem @)

CUIDADO: o perfil indicado define de qual mercado o panfleto e. Para mercados que nao
sejam o VN, sempre informe as imagens ou a pasta (sem isso ele usa panfletos_teste/,
que tem so panfletos do VN).
"""
import hashlib
import mimetypes
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

load_dotenv(Path(__file__).parent / "chaves.env")

BUCKET = "panfletos"
PASTA = Path(__file__).parent / "panfletos_teste"
EXTENSOES = {".png", ".jpg", ".jpeg", ".webp"}


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Uso: python enviar_manual.py <perfil_do_instagram> [imagens...]")
    handle = sys.argv[1].lstrip("@")

    if len(sys.argv) > 2:
        imagens = []
        for argumento in sys.argv[2:]:
            caminho = Path(argumento)
            if caminho.is_dir():  # pasta: pega todas as imagens dentro dela
                imagens += sorted(p for p in caminho.iterdir() if p.suffix.lower() in EXTENSOES)
            else:
                imagens.append(caminho)
    else:
        imagens = sorted(p for p in PASTA.iterdir() if p.suffix.lower() in EXTENSOES)
    if not imagens:
        raise SystemExit("Nenhuma imagem encontrada (png, jpg ou webp).")

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    mercado = sb.table("supermercado").select("id, nome").eq("instagram", handle).limit(1).execute().data
    if not mercado:
        raise SystemExit(f"Mercado com Instagram '{handle}' nao esta cadastrado na tabela supermercado.")
    mercado = mercado[0]
    print(f"Mercado: {mercado['nome']} (@{handle})")

    for arquivo in imagens:
        conteudo = arquivo.read_bytes()
        codigo = hashlib.sha1(conteudo).hexdigest()[:12]  # mesma imagem = mesmo nome (nao duplica)
        caminho = f"{handle}/manual_{codigo}{arquivo.suffix.lower()}"
        ja_existe = sb.table("panfleto").select("id").eq("url_imagem", caminho).limit(1).execute().data
        if ja_existe:
            print(f"- {arquivo.name}: ja enviado antes, pulando")
            continue
        tipo = mimetypes.guess_type(arquivo.name)[0] or "image/png"
        sb.storage.from_(BUCKET).upload(caminho, conteudo, {"content-type": tipo, "upsert": "true"})
        sb.table("panfleto").insert(
            {
                "supermercado_id": mercado["id"],
                "url_imagem": caminho,
                "data_coleta": datetime.now(timezone.utc).isoformat(),
                "status": "pendente",
            }
        ).execute()
        print(f"- {arquivo.name}: enviado ({caminho})")
    print("\nPronto. Agora rode: python leitor.py")


if __name__ == "__main__":
<<<<<<< HEAD
    main()
=======
    main()
>>>>>>> 9a23745479ac6d3808055d6806d2ebb16c070976
