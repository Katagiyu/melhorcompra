"""
Coletor de panfletos do Instagram.

Para cada supermercado ativo no banco, abre o perfil no Instagram, pega as ultimas
publicacoes que ainda nao foram coletadas, baixa cada imagem (inclusive de carrossel),
envia para o Storage do Supabase e cadastra uma linha em `panfleto` com status
'pendente'. Quem le as imagens e o leitor.py.

Uso:
  python coleta.py --login        # uma vez: abre o Chrome para voce entrar no Instagram
  python coleta.py                # coleta as imagens E ja le e grava as ofertas (tudo de uma vez)
  python coleta.py --so-coletar   # so coleta; para ler depois: python leitor.py
"""
import argparse
import logging
import os
import random
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv
from selenium import webdriver
from selenium.common.exceptions import TimeoutException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait
from supabase import create_client

PASTA = Path(__file__).parent
load_dotenv(PASTA / "chaves.env")

# ---------------------------------------------------------------- configuracao

BUCKET = "panfletos"
POSTS_POR_PERFIL = 5  # quantas publicacoes olhar (ate 3 podem ser fixadas e antigas)
DIAS_MAXIMOS = 7  # ignora publicacoes mais antigas que isso (panfleto e semanal)
MAX_SLIDES = 25  # limite de imagens por carrossel (o Instagram permite ate 20)
PERFIL_CHROME = str(PASTA / "chrome_robo")  # a sessao do Instagram fica aqui
FUSO_BRASILIA = timezone(timedelta(hours=-3))

ESPERA_PAGINA = 20  # segundos esperando uma pagina carregar
ESPERA_LOGIN = 15  # segundos esperando a tela de login ou a home aparecer
PAUSA_ENTRE_POSTS = (5, 12)  # pausa aleatoria (segundos) depois de coletar um post
PAUSA_ENTRE_MERCADOS = (20, 45)  # pausa aleatoria (segundos) entre um mercado e outro
TENTATIVAS_TROCA_SLIDE = 8  # quantas vezes conferir se o slide trocou...
INTERVALO_TROCA_SLIDE = 0.5  # ...a cada quantos segundos (8 x 0,5 = 4 s)

URL_INSTAGRAM = "https://www.instagram.com"
SEL_CAMPO_USUARIO = "input[name='username'], input[name='email']"
SEL_CAMPO_SENHA = "input[name='password'], input[name='pass']"
SEL_LOGADO = (
    "a[href='/direct/inbox/'], svg[aria-label='Home'], svg[aria-label='Página inicial']"
)
SEL_LINK_POST = "a[href*='/p/']"
XPATH_BOTAO_AVANCAR = "//button[@aria-label='Avançar' or @aria-label='Next']"
EXTENSOES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}

# ---------------------------------------------------------------- log

log = logging.getLogger("coleta")
if not log.handlers:  # logger proprio, para nao herdar o barulho do httpx/selenium
    _handler = logging.StreamHandler(sys.stdout)
    _handler.setFormatter(
        logging.Formatter("%(asctime)s %(levelname)s %(message)s", "%Y-%m-%d %H:%M:%S")
    )
    log.addHandler(_handler)
    log.setLevel(logging.INFO)
    log.propagate = False


class SessaoExpirada(Exception):
    """O Instagram mandou para a tela de login no meio da coleta."""


# ---------------------------------------------------------------- navegador e login

def pausa(faixa):
    time.sleep(random.uniform(*faixa))


def aguardar(driver, condicao, segundos):
    """Espera a condicao ficar verdadeira. Devolve True/False em vez de levantar erro."""
    try:
        WebDriverWait(driver, segundos).until(condicao)
        return True
    except TimeoutException:
        return False


def sessao_caiu(driver):
    return "/accounts/login" in driver.current_url


def salvar_foto_da_tela(driver, nome):
    try:
        driver.save_screenshot(str(PASTA / nome))
        log.info(f"   (foto da tela salva em {nome})")
    except Exception:
        pass


def criar_driver():
    opcoes = Options()
    opcoes.add_argument(f"--user-data-dir={PERFIL_CHROME}")
    opcoes.add_argument("--window-size=1100,1500")
    opcoes.add_argument("--lang=pt-BR")
    return webdriver.Chrome(options=opcoes)


def modo_login():
    driver = criar_driver()
    try:
        driver.get(f"{URL_INSTAGRAM}/accounts/login/")
        input(
            "Entre no Instagram na janela do Chrome (use uma conta so para isso, "
            "nao a sua pessoal) e depois aperte Enter aqui..."
        )
    finally:
        driver.quit()
    log.info("Sessao salva. Agora rode: python coleta.py")


def garantir_login(driver):
    """Se a sessao do Instagram caiu, entra sozinho com INSTAGRAM_USUARIO e INSTAGRAM_SENHA
    do chaves.env. Se der qualquer problema (verificacao, 2 etapas, tela diferente),
    avisa para usar: python coleta.py --login"""
    driver.get(f"{URL_INSTAGRAM}/accounts/login/")
    # Logado, o Instagram sai desta pagina; deslogado, aparece o formulario.
    aguardar(
        driver,
        lambda d: d.find_elements(By.CSS_SELECTOR, SEL_CAMPO_USUARIO)
        or not sessao_caiu(d),
        ESPERA_LOGIN,
    )
    campos_usuario = driver.find_elements(By.CSS_SELECTOR, SEL_CAMPO_USUARIO)
    if not campos_usuario:
        # Nao achou o formulario de login: pode ser sessao ativa, mas tambem pode ser pagina
        # em branco ou bloqueada. Confere se aparece algo que so existe logado.
        driver.get(f"{URL_INSTAGRAM}/")
        logado = aguardar(
            driver, lambda d: d.find_elements(By.CSS_SELECTOR, SEL_LOGADO), ESPERA_LOGIN
        )
        if logado:
            log.info("Sessao do Instagram ativa (confirmada).")
        else:
            log.warning("Nao consegui confirmar que a sessao esta logada.")
            log.warning(f"   pagina: {driver.current_url} | titulo: {driver.title!r}")
            salvar_foto_da_tela(driver, "erro_sessao.png")
            log.warning("   Se os posts falharem, rode: python coleta.py --login e entre a mao.")
        return

    usuario = os.getenv("INSTAGRAM_USUARIO", "")
    senha = os.getenv("INSTAGRAM_SENHA", "")
    if not usuario or not senha or usuario.startswith("COLE_AQUI"):
        raise SystemExit(
            "Sessao do Instagram expirada e sem usuario/senha no chaves.env. "
            "Preencha INSTAGRAM_USUARIO e INSTAGRAM_SENHA ou rode: python coleta.py --login"
        )
    log.info("Sessao expirada, entrando com o usuario do chaves.env...")
    campos_usuario[0].send_keys(usuario)
    campo_senha = driver.find_element(By.CSS_SELECTOR, SEL_CAMPO_SENHA)
    campo_senha.send_keys(senha)
    campo_senha.send_keys(Keys.ENTER)
    saiu_do_formulario = aguardar(
        driver, lambda d: not d.find_elements(By.CSS_SELECTOR, SEL_CAMPO_USUARIO), 20
    )
    if not saiu_do_formulario:
        raise SystemExit(
            "Nao consegui entrar sozinho (senha errada, verificacao ou 2 etapas). "
            "Rode: python coleta.py --login e entre a mao."
        )
    time.sleep(3)  # deixa a sessao assentar antes de navegar
    log.info("Login feito.")


# ---------------------------------------------------------------- leitura da pagina

def links_ultimos_posts(driver, handle):
    driver.get(f"{URL_INSTAGRAM}/{handle}/")
    achou = aguardar(
        driver, EC.presence_of_element_located((By.CSS_SELECTOR, SEL_LINK_POST)), ESPERA_PAGINA
    )
    if not achou:
        if sessao_caiu(driver):
            raise SessaoExpirada(f"redirecionado para o login ao abrir @{handle}")
        return []
    links = []
    for a in driver.find_elements(By.CSS_SELECTOR, SEL_LINK_POST):
        href = (a.get_attribute("href") or "").split("?")[0]
        if href and href not in links:
            links.append(href)
    return links[:POSTS_POR_PERFIL]


JS_MAIOR_IMAGEM = """
function areaVisivel(el) {
  const r = el.getBoundingClientRect();
  let left = r.left, top = r.top, right = r.right, bottom = r.bottom;
  let p = el.parentElement;
  while (p && p !== document.body && p !== document.documentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const pr = p.getBoundingClientRect();   // o carrossel esconde os slides vizinhos
      left = Math.max(left, pr.left); top = Math.max(top, pr.top);
      right = Math.min(right, pr.right); bottom = Math.min(bottom, pr.bottom);
    }
    p = p.parentElement;
  }
  left = Math.max(left, 0); top = Math.max(top, 0);
  right = Math.min(right, window.innerWidth); bottom = Math.min(bottom, window.innerHeight);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}
let melhor = null, melhorArea = 0;
for (const img of document.querySelectorAll('img')) {
  const r = img.getBoundingClientRect();
  if (r.width < 300 || r.height < 300) continue;
  const a = areaVisivel(img);
  if (a > melhorArea) { melhorArea = a; melhor = img; }
}
return melhor;
"""


def elemento_do_post(driver):
    """Acha o panfleto na tela: a maior imagem realmente visivel (assim o print nao pega
    menu, cabecalho nem botoes do Instagram). Se nao achar imagem, usa o <article>."""
    imagem = driver.execute_script(JS_MAIOR_IMAGEM)
    if imagem is not None:
        return imagem
    achados = driver.find_elements(By.TAG_NAME, "article")
    return achados[0] if achados else None


def baixar_imagem_do_slide(driver):
    """Baixa o arquivo ORIGINAL da imagem que esta na tela (sem menu do Instagram e sem
    cortes). Devolve (bytes, extensao, mime) ou None se nao conseguir."""
    try:
        img = driver.execute_script(JS_MAIOR_IMAGEM)
        if img is None:
            return None
        url = img.get_attribute("currentSrc") or img.get_attribute("src")
        if not url or not url.startswith("http"):
            return None
        resp = requests.get(url, timeout=30, headers={"User-Agent": "Mozilla/5.0"})
        tipo = resp.headers.get("content-type", "").split(";")[0].strip().lower()
        if resp.status_code != 200 or tipo not in EXTENSOES or len(resp.content) < 5000:
            return None
        return resp.content, EXTENSOES[tipo], tipo
    except Exception:
        return None


def assinatura_do_slide(driver):
    """Endereco da imagem que esta visivel agora; serve para saber se o slide mudou."""
    try:
        img = driver.execute_script(JS_MAIOR_IMAGEM)
        return img.get_attribute("src") if img is not None else None
    except Exception:
        return None


def data_da_publicacao(driver):
    """Le a data da publicacao aberta (o Instagram guarda em <time datetime=...>).
    Se nao achar, devolve None e a publicacao e coletada mesmo assim."""
    try:
        for seletor in ("article time[datetime]", "time[datetime]"):
            achados = driver.find_elements(By.CSS_SELECTOR, seletor)
            if achados:
                texto = achados[0].get_attribute("datetime").replace("Z", "+00:00")
                data = datetime.fromisoformat(texto)
                return data if data.tzinfo else data.replace(tzinfo=timezone.utc)
    except Exception:
        pass
    return None


def capturar_slides(driver, url):
    """Abre a publicacao e pega cada imagem do carrossel.
    Devolve (imagens, data_da_publicacao), ou None se a publicacao for mais antiga que
    DIAS_MAXIMOS (ex.: post fixado velho). Cada imagem e (bytes, extensao, mime)."""
    driver.get(url)
    if sessao_caiu(driver):
        raise SessaoExpirada(f"redirecionado para o login ao abrir {url}")
    try:
        WebDriverWait(driver, ESPERA_PAGINA).until(lambda d: elemento_do_post(d) is not None)
    except TimeoutException:
        if sessao_caiu(driver):
            raise SessaoExpirada(f"redirecionado para o login ao abrir {url}")
        raise
    data = data_da_publicacao(driver)
    if data is not None and data < datetime.now(timezone.utc) - timedelta(days=DIAS_MAXIMOS):
        return None
    time.sleep(3)  # deixa as imagens carregarem
    imagens = []  # lista de (bytes, extensao, mime)
    for _ in range(MAX_SLIDES):
        alvo = elemento_do_post(driver)
        if alvo is None:
            break
        item = baixar_imagem_do_slide(driver)
        if item is None:  # nao deu para baixar o arquivo: tira print da imagem
            item = (alvo.screenshot_as_png, "png", "image/png")
        if imagens and item[0] == imagens[-1][0]:  # slide repetido: acabou o carrossel
            break
        imagens.append(item)
        assinatura = assinatura_do_slide(driver)
        botoes = driver.find_elements(By.XPATH, XPATH_BOTAO_AVANCAR)
        if not botoes:  # acabou o carrossel (ou a publicacao tem uma imagem so)
            break
        try:
            botoes[0].click()
        except Exception:  # botao some ou fica coberto na ultima pagina
            break
        mudou = False
        for _ in range(TENTATIVAS_TROCA_SLIDE):  # espera o slide trocar
            time.sleep(INTERVALO_TROCA_SLIDE)
            if assinatura_do_slide(driver) != assinatura:
                mudou = True
                break
        if not mudou and assinatura is not None:  # o clique nao avancou: ultima pagina
            break
        time.sleep(1)
    return imagens, data


# ---------------------------------------------------------------- gravacao no Supabase

def posts_ja_coletados(sb, links):
    """Quais destes links ja tem alguma imagem registrada (uma consulta so)."""
    linhas = (
        sb.table("panfleto")
        .select("url_publicacao")
        .in_("url_publicacao", links)
        .execute()
        .data
    )
    return {linha["url_publicacao"] for linha in linhas}


def salvar_panfleto(sb, mercado, handle, codigo, url, imagens, data_post):
    """Envia as imagens ao Storage e registra todas em `panfleto` de uma vez.
    Se alguma etapa falhar, nada e registrado e o post sera coletado de novo na proxima vez
    (o envio ao Storage usa upsert, entao repetir nao causa problema)."""
    # data do post no horario de Brasilia; o leitor usa como inicio da validade das ofertas
    data_publicacao = (
        data_post.astimezone(FUSO_BRASILIA).date().isoformat() if data_post else None
    )
    data_coleta = datetime.now(timezone.utc).isoformat()
    linhas = []
    for i, (dados, ext, mime) in enumerate(imagens, start=1):
        caminho = f"{handle}/{codigo}_{i}.{ext}"  # caminho da imagem dentro do bucket
        sb.storage.from_(BUCKET).upload(caminho, dados, {"content-type": mime, "upsert": "true"})
        linhas.append(
            {
                "supermercado_id": mercado["id"],
                "url_publicacao": url,
                "url_imagem": caminho,
                "data_publicacao": data_publicacao,
                "data_coleta": data_coleta,
                "status": "pendente",
            }
        )
    sb.table("panfleto").insert(linhas).execute()
    return len(linhas)


def coletar_mercado(sb, driver, mercado, handle):
    links = links_ultimos_posts(driver, handle)
    if not links:
        log.warning("   Nenhuma publicacao encontrada (sessao expirada ou a pagina mudou?)")
        return
    ja_coletados = posts_ja_coletados(sb, links)
    for url in links:
        if url in ja_coletados:
            log.info(f"   ja coletado: {url}")
            continue
        codigo = re.search(r"/p/([^/?]+)", url).group(1)
        try:
            resultado = capturar_slides(driver, url)
            if resultado is None:
                log.info(f"   antigo (mais de {DIAS_MAXIMOS} dias), ignorado: {url}")
                continue
            imagens, data_post = resultado
            if not imagens:
                log.warning(f"   nenhuma imagem encontrada em {url}")
                continue
            total = salvar_panfleto(sb, mercado, handle, codigo, url, imagens, data_post)
        except SessaoExpirada:
            raise
        except Exception as e:  # um post com problema nao derruba o resto do mercado
            log.error(f"   FALHOU em {url}: {type(e).__name__} {str(e).strip()[:100]}")
            log.error(f"   pagina atual: {driver.current_url} | titulo: {driver.title!r}")
            salvar_foto_da_tela(driver, f"erro_{codigo}.png")
            continue
        log.info(f"   coletado: {url} ({total} imagem(ns))")
        pausa(PAUSA_ENTRE_POSTS)


# ---------------------------------------------------------------- programa principal

def main():
    parser = argparse.ArgumentParser(description="Coleta os panfletos dos supermercados no Instagram")
    parser.add_argument("--login", action="store_true", help="entrar no Instagram manualmente")
    parser.add_argument(
        "--so-coletar", action="store_true", help="so coleta as imagens, sem ler com o Gemini"
    )
    args = parser.parse_args()

    if args.login:
        modo_login()
        return

    if not args.so_coletar:
        chave_gemini = os.getenv("GEMINI_API_KEY", "")
        if not chave_gemini or chave_gemini.startswith("COLE_AQUI"):
            raise SystemExit(
                "Falta a chave do Gemini no chaves.env (GEMINI_API_KEY). "
                "Para so coletar, sem ler, use: python coleta.py --so-coletar"
            )
        # Importado so aqui (e antes de abrir o navegador, para falhar logo se algo estiver
        # errado): a coleta simples e o --login nao precisam carregar o Gemini.
        import leitor

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    mercados = (
        sb.table("supermercado").select("id, nome, instagram").eq("ativo", True).execute().data
    )
    log.info(f"{len(mercados)} mercado(s) ativo(s)")

    sessao_caiu_no_meio = False
    driver = criar_driver()
    try:
        garantir_login(driver)
        for mercado in mercados:
            handle = (mercado.get("instagram") or "").lstrip("@")
            if not handle:
                log.warning(f"\n== {mercado['nome']}: sem perfil do Instagram cadastrado, pulei")
                continue
            log.info(f"\n== {mercado['nome']} (@{handle})")
            try:
                coletar_mercado(sb, driver, mercado, handle)
            except SessaoExpirada as e:
                log.error(f"   A sessao do Instagram caiu durante a coleta ({e}).")
                log.error("   Parando por aqui. Rode: python coleta.py --login")
                sessao_caiu_no_meio = True
                break
            except Exception as e:  # um mercado com problema nao derruba os outros
                log.error(f"   ERRO neste mercado: {type(e).__name__} {str(e).strip()[:200]}")
            pausa(PAUSA_ENTRE_MERCADOS)
    finally:
        driver.quit()

    if args.so_coletar:
        log.info("\nColeta terminada. Para ler os panfletos: python leitor.py")
    else:
        log.info("\n== Lendo os panfletos pendentes com o Gemini ==")
        leitor.main()
    if sessao_caiu_no_meio:
        raise SystemExit(1)


if __name__ == "__main__":
    main()