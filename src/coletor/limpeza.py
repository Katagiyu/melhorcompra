"""
Limpeza de dados antigos.

Regras (valores padrao, ajustaveis no chaves.env):
  - Panfletos ja lidos (ou com erro) com mais de DIAS_PANFLETOS dias: apaga a imagem do
    Storage e a linha da tabela `panfleto`. Panfletos 'pendente' nunca sao apagados.
    As ofertas ficam (oferta.panfleto_id vira nulo).
  - Ofertas cujo prazo (data_fim) terminou ha mais de DIAS_OFERTAS dias: apaga.
  - Produtos NAO sao apagados (podem estar na lista de interesse de algum usuario).

Uso:
  python limpeza.py            # SIMULA: mostra o que seria apagado, sem apagar nada
  python limpeza.py --apagar   # apaga de verdade
"""
import argparse
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from dotenv import load_dotenv
from supabase import create_client

load_dotenv(Path(__file__).parent / "chaves.env")

BUCKET = "panfletos"
DIAS_PANFLETOS = int(os.getenv("DIAS_PANFLETOS", "30"))  # imagens e linhas de panfleto
DIAS_OFERTAS = int(os.getenv("DIAS_OFERTAS", "90"))  # historico de ofertas
LOTE = 100  # quantos itens por chamada


def em_lotes(lista, tamanho=LOTE):
    for i in range(0, len(lista), tamanho):
        yield lista[i : i + tamanho]


def limpar(sb, apagar=False):
    """Devolve (panfletos_afetados, ofertas_afetadas)."""
    acao = "Apagando" if apagar else "Simulando (nada sera apagado)"
    print(f"{acao}: panfletos com mais de {DIAS_PANFLETOS} dias, ofertas vencidas ha mais de {DIAS_OFERTAS} dias")

    # 1) panfletos antigos ja processados: imagem no Storage + linha na tabela
    corte = (datetime.now(timezone.utc) - timedelta(days=DIAS_PANFLETOS)).isoformat()
    antigos = (
        sb.table("panfleto")
        .select("id, url_imagem")
        .in_("status", ["lido", "erro"])
        .lt("data_coleta", corte)
        .execute()
        .data
    )
    print(f"- panfletos antigos: {len(antigos)}")
    if apagar:
        for lote in em_lotes(antigos):
            # primeiro as imagens; se der erro aqui, as linhas ficam e da para tentar de novo
            sb.storage.from_(BUCKET).remove([p["url_imagem"] for p in lote])
            sb.table("panfleto").delete().in_("id", [p["id"] for p in lote]).execute()

    # 2) ofertas vencidas ha muito tempo
    corte_ofertas = (date.today() - timedelta(days=DIAS_OFERTAS)).isoformat()
    velhas = sb.table("oferta").select("id").lt("data_fim", corte_ofertas).execute().data
    print(f"- ofertas antigas: {len(velhas)}")
    if apagar:
        for lote in em_lotes(velhas):
            sb.table("oferta").delete().in_("id", [o["id"] for o in lote]).execute()

    return len(antigos), len(velhas)


def main(apagar=False):
    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    limpar(sb, apagar)
    if not apagar:
        print("\nSo simulei. Para apagar de verdade: python limpeza.py --apagar")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--apagar", action="store_true", help="apaga de verdade (sem isso so simula)")
    main(parser.parse_args().apagar)