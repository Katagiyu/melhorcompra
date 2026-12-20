<div align="center">

# MelhorCompra

**Compare os preços dos supermercados da sua cidade em um só lugar.**

App móvel e coletor automático que transformam os panfletos de ofertas publicados no Instagram em dados organizados e comparáveis.

![React Native](https://img.shields.io/badge/React_Native-Expo-000020?logo=expo&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Google-Gemini-4285F4?logo=googlegemini&logoColor=white)
![Status](https://img.shields.io/badge/status-em_desenvolvimento-orange)

</div>

---

## Sobre o projeto

Em Poços de Caldas (MG), as ofertas dos supermercados são divulgadas em panfletos que circulam como imagens nos perfis do Instagram de cada mercado. Para saber onde um produto está mais barato, a pessoa precisa abrir vários perfis, passar por dezenas de imagens e comparar os preços de cabeça.

O **MelhorCompra** automatiza esse trabalho: um coletor baixa os panfletos, uma IA lê as imagens e extrai cada oferta (produto, marca, peso, preço e condições), e o aplicativo mostra tudo de forma pesquisável, com o preço do mesmo produto em cada mercado.

O projeto nasceu como trabalho integrador do curso de Ciência da Computação da PUC Minas (2026) e segue em desenvolvimento pelos autores.

## Funcionalidades

### Aplicativo

- Cadastro e login com e-mail e senha
- Ofertas atuais dos supermercados
- Busca de produtos e página de detalhes de cada produto
- Lista de supermercados com a página de cada mercado
- Lista de interesse e produtos favoritos
- Perfil do usuário

### Coletor de panfletos

- Coleta automática dos panfletos recentes (últimos 7 dias) de perfis públicos de supermercados, incluindo carrosséis com até 20 imagens
- Leitura das imagens com o Gemini, que devolve as ofertas em JSON estruturado: produto, marca, quantidade e unidade, preço de varejo, de clube, de atacado e "de/por", condições da oferta, variações e categoria
- Normalização dos dados e chave única por produto (nome, marca e quantidade), para o mesmo item de mercados diferentes cair no mesmo cadastro
- Recorte automático da foto de cada produto direto do panfleto, com validação das áreas recortadas
- Ofertas com baixa confiança de leitura são descartadas em vez de gravadas com valores incertos
- Tratamento dos limites da API: tentativas com espera crescente e interrupção quando a cota diária acaba
- Ferramentas de apoio: limpeza de dados antigos, envio manual de panfletos e galeria para conferir as imagens gravadas

## Como funciona

```mermaid
flowchart LR
    IG[Perfis de supermercados<br/>no Instagram] -->|Selenium| C[coleta.py]
    C -->|imagens| ST[(Supabase Storage)]
    C -->|panfleto pendente| DB[(Supabase Postgres)]
    ST --> L[leitor.py]
    DB --> L
    L -->|imagem + prompt| G[Gemini]
    G -->|JSON das ofertas| L
    L -->|produtos, ofertas e fotos| DB
    L -->|recortes| ST
    DB --> A[App React Native / Expo]
    ST --> A
```

1. `coleta.py` percorre os perfis dos mercados, baixa as imagens dos panfletos recentes e registra cada uma como pendente.
2. `leitor.py` envia cada imagem ao Gemini com um prompt de extração e grava produtos e ofertas no banco.
3. As fotos dos produtos são recortadas do próprio panfleto e guardadas no Storage.
4. O app consulta o Supabase e exibe as ofertas.

## Tecnologias

| Camada | Tecnologias |
|---|---|
| App | React Native, Expo, `@supabase/supabase-js`, AsyncStorage |
| Coletor | Python, Selenium, Pillow, `google-genai`, `supabase-py`, `python-dotenv` |
| Dados | Supabase (PostgreSQL, Auth e Storage) |
| IA | Google Gemini (leitura de imagens) |

## Estrutura do repositório

```
.
├── src/
│   ├── App/        # aplicativo React Native (Expo)
│   └── coletor/    # coleta, leitura dos panfletos e ferramentas de apoio
└── README.md
```

## Como executar

### Pré-requisitos

- Node.js e npm
- Python 3.10 ou superior e o Google Chrome (usado pelo Selenium)
- Um projeto no [Supabase](https://supabase.com)
- Uma chave da [API do Gemini](https://aistudio.google.com)

### 1. Banco de dados

1. Crie um projeto no Supabase.
2. Execute o script `src/coletor/setup_coleta.sql` no SQL Editor.
3. Crie os buckets de Storage `panfletos` e `produtos` (o de `produtos` deve ser público), caso o script não os crie.

### 2. Coletor

```bash
cd src/coletor
python -m venv .venv
.venv\Scripts\activate        # no Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
```

Copie `chaves.env.example` para `chaves.env` e preencha as variáveis:

| Variável | Descrição |
|---|---|
| `SUPABASE_URL` | Endereço do projeto no Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de serviço do Supabase (**secreta**, só para o coletor) |
| `GEMINI_API_KEY` | Chave da API do Gemini |
| `GEMINI_MODEL` | Nome do modelo do Gemini a usar |
| `INSTAGRAM_USUARIO` / `INSTAGRAM_SENHA` | Conta usada pelo robô para entrar no Instagram |

Uso:

```bash
python coleta.py --login        # primeira vez: entra no Instagram e guarda a sessão
python coleta.py --so-coletar   # baixa os panfletos novos
python leitor.py                # lê os panfletos pendentes e grava as ofertas
python coleta.py                # coleta e já lê em seguida
```

Outras ferramentas: `preencher_imagens.py` (recorta as fotos dos produtos dos panfletos já lidos), `limpeza.py` (remove dados antigos, com modo de simulação), `enviar_manual.py` (envia panfletos salvos no computador) e `galeria_imagens.py` (galeria HTML para conferir as fotos).

### 3. Aplicativo

```bash
cd src/App
npm install
```

Copie `.env.example` para `.env` e preencha:

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_ANON_KEY=
```

Depois, inicie o app:

```bash
npx expo start
```

## Segurança

- A chave `service_role` do Supabase fica **somente** no coletor e nunca no app.
- O app usa apenas a chave pública (`anon`), e o acesso aos dados é controlado pelas políticas de segurança por linha (RLS) do Supabase.
- Arquivos `.env`, `chaves.env` e a sessão do navegador do robô estão no `.gitignore` e não devem ser enviados ao repositório.

## Aviso e limitações

- Os dados vêm dos panfletos publicados pelos próprios supermercados. Preços, estoque e validade valem conforme o panfleto e podem mudar na loja.
- A leitura é feita por IA e pode errar. Por isso o sistema descarta leituras de baixa confiança.
- O MelhorCompra não tem vínculo com os supermercados citados.
- A automação do navegador no Instagram deve respeitar os termos de uso da plataforma. Use uma conta dedicada e consulte as regras vigentes antes de operar o coletor.

## Próximos passos

- Assistente (chatbot) para tirar dúvidas sobre ofertas dentro do app
- Comparação de preço por quilo e por litro entre embalagens de tamanhos diferentes
- Mais supermercados e mais cidades
- Publicação do aplicativo

## Autores

- **José Mateus F. de O. Paula**
- **Yuta Katagiri**