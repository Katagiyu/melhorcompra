"""
Coletor de panfletos do Instagram.

Para cada supermercado ativo no banco, abre o perfil no Instagram, pega as ultimas
publicacoes que ainda nao foram coletadas, tira print de cada imagem (inclusive de
carrossel), envia para o Storage do Supabase e cadastra uma linha em `panfleto`
com status 'pendente'. Quem le as imagens e o leitor.py.

Uso:
  python coleta.py --login        # uma vez: abre o Chrome para voce entrar no Instagram
  python coleta.py                # coleta os prints E ja le e grava as ofertas (tudo de uma vez)
  python coleta.py --so-coletar   # so coleta; para ler depois: python leitor.py
"""
import argparse
import os
import random
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait
from supabase import create_client

import leitor  # leitura dos panfletos com o Gemini (roda no fim da coleta)

load_dotenv(Path(__file__).parent / "chaves.env")

BUCKET = "panfletos"
POSTS_POR_PERFIL = 5  # quantas publicacoes olhar (ate 3 podem ser fixadas e antigas)
DIAS_MAXIMOS = 7  # ignora publicacoes mais antigas que isso (panfleto e semanal)
MAX_SLIDES = 25  # limite de imagens por carrossel
PERFIL_CHROME = str(Path(__file__).parent / "chrome_robo")  # a sessao do Instagram fica aqui


def criar_driver():
    opcoes = Options()
    opcoes.add_argument(f"--user-data-dir={PERFIL_CHROME}")
    opcoes.add_argument("--window-size=1100,1500")
    opcoes.add_argument("--lang=pt-BR")
    return webdriver.Chrome(options=opcoes)


def modo_login():
    driver = criar_driver()
    driver.get("https://www.instagram.com/accounts/login/")
    input(
        "Entre no Instagram na janela do Chrome (use uma conta so para isso, "
        "nao a sua pessoal) e depois aperte Enter aqui..."
    )
    driver.quit()
    print("Sessao salva. Agora rode: python coleta.py")


def garantir_login(driver):
    """Se a sessao do Instagram caiu, entra sozinho com INSTAGRAM_USUARIO e INSTAGRAM_SENHA
    do chaves.env. Se der qualquer problema (verificacao, 2 etapas, tela diferente),
    avisa para usar: python coleta.py --login"""
    driver.get("https://www.instagram.com/accounts/login/")
    time.sleep(6)
    campos_usuario = driver.find_elements(
        By.CSS_SELECTOR, "input[name='username'], input[name='email']"
    )
    if not campos_usuario:
        # Nao achou o formulario de login: pode ser sessao ativa, mas tambem pode ser pagina
        # em branco ou bloqueada. Confere se aparece algo que so existe logado.
        driver.get("https://www.instagram.com/")
        time.sleep(6)
        logado = driver.find_elements(
            By.CSS_SELECTOR,
            "a[href='/direct/inbox/'], svg[aria-label='Home'], svg[aria-label='Página inicial']",
        )
        if logado:
            print("Sessao do Instagram ativa (confirmada).")
        else:
            print("ATENCAO: nao consegui confirmar que a sessao esta logada.")
            print(f"   pagina: {driver.current_url} | titulo: {driver.title!r}")
            try:
                driver.save_screenshot("erro_sessao.png")
                print("   (foto da tela salva em erro_sessao.png)")
            except Exception:
                pass
            print("   Se os posts falharem, rode: python coleta.py --login e entre a mao.")
        return
    usuario = os.getenv("INSTAGRAM_USUARIO", "")
    senha = os.getenv("INSTAGRAM_SENHA", "")
    if not usuario or not senha or usuario.startswith("COLE_AQUI"):
        raise SystemExit(
            "Sessao do Instagram expirada e sem usuario/senha no chaves.env. "
            "Preencha INSTAGRAM_USUARIO e INSTAGRAM_SENHA ou rode: python coleta.py --login"
        )
    print("Sessao expirada, entrando com o usuario do chaves.env...")
    campos_usuario[0].send_keys(usuario)
    campo_senha = driver.find_element(By.CSS_SELECTOR, "input[name='password'], input[name='pass']")
    campo_senha.send_keys(senha)
    campo_senha.send_keys(Keys.ENTER)
    time.sleep(10)
    if driver.find_elements(By.CSS_SELECTOR, "input[name='username'], input[name='email']"):
        raise SystemExit(
            "Nao consegui entrar sozinho (senha errada, verificacao ou 2 etapas). "
            "Rode: python coleta.py --login e entre a mao."
        )
    print("Login feito.")


def links_ultimos_posts(driver, handle):
    driver.get(f"https://www.instagram.com/{handle}/")
    try:
        WebDriverWait(driver, 20).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, "a[href*='/p/']"))
        )
    except Exception:
        return []
    links = []
    for a in driver.find_elements(By.CSS_SELECTOR, "a[href*='/p/']"):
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
        resp = requests.get(
            url, timeout=30, headers={"User-Agent": "Mozilla/5.0"}
        )
        tipo = resp.headers.get("content-type", "").split(";")[0].strip().lower()
        extensoes = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
        if resp.status_code != 200 or tipo not in extensoes or len(resp.content) < 5000:
            return None
        return resp.content, extensoes[tipo], tipo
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
    """Abre a publicacao e tira um print de cada imagem do carrossel.
    Devolve (prints, data_da_publicacao), ou None se a publicacao for mais antiga que
    DIAS_MAXIMOS (ex.: post fixado velho)."""
    driver.get(url)
    WebDriverWait(driver, 20).until(lambda d: elemento_do_post(d) is not None)
    data = data_da_publicacao(driver)
    if data is not None and data < datetime.now(timezone.utc) - timedelta(days=DIAS_MAXIMOS):
        return None
    time.sleep(3)  # deixa as imagens carregarem
    prints = []  # lista de (bytes, extensao, mime)
    for _ in range(MAX_SLIDES):
        alvo = elemento_do_post(driver)
        if alvo is None:
            break
        item = baixar_imagem_do_slide(driver)
        if item is None:  # nao deu para baixar o arquivo: tira print da imagem
            item = (alvo.screenshot_as_png, "png", "image/png")
        if prints and item[0] == prints[-1][0]:  # slide repetido: acabou o carrossel
            break
        prints.append(item)
        assinatura = assinatura_do_slide(driver)
        botoes = driver.find_elements(
            By.XPATH, "//button[@aria-label='Avançar' or @aria-label='Next']"
        )
        if not botoes:  # acabou o carrossel (ou a publicacao tem uma imagem so)
            break
        try:
            botoes[0].click()
        except Exception:  # botao some ou fica coberto na ultima pagina
            break
        mudou = False
        for _ in range(8):  # espera ate 4 s o slide trocar
            time.sleep(0.5)
            if assinatura_do_slide(driver) != assinatura:
                mudou = True
                break
        if not mudou and assinatura is not None:  # o clique nao avancou: ultima pagina
            break
        time.sleep(1)
    return prints, data


def coletar_mercado(sb, driver, mercado, handle):
    links = links_ultimos_posts(driver, handle)
    if not links:
        print("   Nenhuma publicacao encontrada (sessao expirada ou a pagina mudou?)")
        return
    for url in links:
        ja_coletado = (
            sb.table("panfleto").select("id").eq("url_publicacao", url).limit(1).execute().data
        )
        if ja_coletado:
            print(f"   ja coletado: {url}")
            continue
        codigo = re.search(r"/p/([^/?]+)", url).group(1)
        try:
            resultado = capturar_slides(driver, url)
        except Exception as e:  # um post com problema nao derruba o resto do mercado
            print(f"   FALHOU em {url}: {type(e).__name__} {str(e).strip()[:100]}")
            print(f"   pagina atual: {driver.current_url} | titulo: {driver.title!r}")
            try:
                driver.save_screenshot(f"erro_{codigo}.png")
                print(f"   (foto da tela salva em erro_{codigo}.png)")
            except Exception:
                pass
            continue
        if resultado is None:
            print(f"   antigo (mais de {DIAS_MAXIMOS} dias), ignorado: {url}")
            continue
        prints, data_post = resultado
        # data do post no horario de Brasilia; o leitor usa como inicio da validade das ofertas
        data_publicacao = (
            data_post.astimezone(timezone(timedelta(hours=-3))).date().isoformat()
            if data_post
            else None
        )
        for i, (dados, ext, mime) in enumerate(prints, start=1):
            caminho = f"{handle}/{codigo}_{i}.{ext}"
            sb.storage.from_(BUCKET).upload(
                caminho, dados, {"content-type": mime, "upsert": "true"}
            )
            sb.table("panfleto").insert(
                {
                    "supermercado_id": mercado["id"],
                    "url_publicacao": url,
                    "url_imagem": caminho,  # caminho da imagem dentro do bucket
                    "data_publicacao": data_publicacao,
                    "data_coleta": datetime.now(timezone.utc).isoformat(),
                    "status": "pendente",
                }
            ).execute()
        print(f"   coletado: {url} ({len(prints)} imagem(ns))")
        time.sleep(random.uniform(5, 12))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--login", action="store_true", help="entrar no Instagram manualmente")
    parser.add_argument(
        "--so-coletar", action="store_true", help="so coleta os prints, sem ler com o Gemini"
    )
    args = parser.parse_args()

    if args.login:
        modo_login()
        return

    chave_gemini = os.getenv("GEMINI_API_KEY", "")
    if not args.so_coletar and (not chave_gemini or chave_gemini.startswith("COLE_AQUI")):
        raise SystemExit(
            "Falta a chave do Gemini no chaves.env (GEMINI_API_KEY). "
            "Para so coletar, sem ler, use: python coleta.py --so-coletar"
        )

    sb = create_client(os.environ["SUPABASE_URL"], os.environ["SUPABASE_SERVICE_ROLE_KEY"])
    mercados = (
        sb.table("supermercado").select("id, nome, instagram").eq("ativo", True).execute().data
    )
    print(f"{len(mercados)} mercado(s) ativo(s)")

    driver = criar_driver()
    try:
        garantir_login(driver)
        for mercado in mercados:
            handle = mercado["instagram"].lstrip("@")
            print(f"\n== {mercado['nome']} (@{handle})")
            try:
                coletar_mercado(sb, driver, mercado, handle)
            except Exception as e:  # um mercado com problema nao derruba os outros
                print(f"   ERRO neste mercado: {type(e).__name__} {str(e).strip()[:200]}")
            time.sleep(random.uniform(20, 45))
    finally:
        driver.quit()

    if args.so_coletar:
        print("\nColeta terminada. Para ler os panfletos: python leitor.py")
        return
    print("\n== Lendo os panfletos pendentes com o Gemini ==")
    leitor.main()


if __name__ == "__main__":
    main()