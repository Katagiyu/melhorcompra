# Coletor de panfletos

Pipeline em Python que baixa os panfletos de ofertas publicados por supermercados no Instagram, usa o Gemini para ler cada imagem e grava produtos, ofertas e fotos no Supabase. É a base de dados do aplicativo MelhorCompra.

## Fluxo

```
Instagram ──► coleta.py ──► Storage (panfletos) + tabela panfleto [pendente]
                                      │
                                      ▼
                  leitor.py ──► Gemini ──► produto, oferta e foto recortada
                                      │
                                      ▼
                         panfleto [lido]  (ou [erro])
```

1. `coleta.py` percorre os perfis dos supermercados ativos, baixa as imagens dos posts dos últimos 7 dias (carrosséis completos, até 20 imagens) e registra cada imagem como `pendente`.
2. `leitor.py` lê cada panfleto pendente com o Gemini e grava os produtos e as ofertas.
3. As fotos dos produtos são recortadas do próprio panfleto e enviadas ao bucket `produtos`.

## Pré-requisitos

- Python 3.13 e Google Chrome (usado pelo Selenium)
- Projeto no Supabase com o banco preparado (veja [Banco de dados](#banco-de-dados))
- Chave da API do Gemini
- Uma conta do Instagram para o robô (recomendado: conta dedicada, não a pessoal)

## Instalação

```bash
cd src/coletor
python -m venv .venv
.venv\Scripts\activate          # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
```

No PowerShell, a ativação pode ser bloqueada pela política de execução. Duas saídas: liberar para o seu usuário com `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, ou usar o Python do ambiente direto, sem ativar: `.venv\Scripts\python.exe coleta.py`.

## Configuração

Copie `chaves.env.example` para `chaves.env` e preencha. O arquivo `chaves.env` está no `.gitignore` e nunca deve ser enviado ao GitHub.

| Variável | Descrição |
|---|---|
| `SUPABASE_URL` | Endereço do projeto no Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave de serviço do Supabase. **Secreta**: só o coletor usa, nunca o app |
| `GEMINI_API_KEY` | Chave da API do Gemini |
| `GEMINI_MODEL` | Nome do modelo do Gemini a usar |
| `INSTAGRAM_USUARIO` | Usuário da conta do robô |
| `INSTAGRAM_SENHA` | Senha da conta do robô |

## Uso

Na primeira vez, entre no Instagram para criar a sessão do navegador (guardada em `chrome_robo/`, que também não vai para o Git):

```bash
python coleta.py --login
```

Rotina normal:

```bash
python coleta.py                # coleta os panfletos novos e já lê em seguida
python coleta.py --so-coletar   # só baixa as imagens
python leitor.py                # lê os panfletos pendentes
python preencher_imagens.py     # simula o preenchimento das fotos (grava recortes de teste)
python preencher_imagens.py --gravar
```

## Scripts

| Script | O que faz | Comandos |
|---|---|---|
| `coleta.py` | Coleta os panfletos dos perfis e, no fim, chama o leitor | `--login`, `--so-coletar` |
| `leitor.py` | Lê os panfletos pendentes com o Gemini e grava produtos, ofertas e fotos | sem opções |
| `preencher_imagens.py` | Recorta do panfleto a foto dos produtos que ainda não têm imagem | `--gravar`, `--max-panfletos N`, `--incluir-com-preco` |
| `limpeza.py` | Apaga imagens e ofertas antigas | sem opções simula; `--apagar` apaga de verdade |
| `enviar_manual.py` | Envia ao banco panfletos salvos no computador, sem passar pelo Instagram | `python enviar_manual.py <perfil> [imagens ou pasta]` |
| `galeria_imagens.py` | Gera `galeria_produtos.html` para conferir as fotos gravadas (só lê o banco) | sem opções |
| `rodar_coleta.bat` | Executa `coleta.py` gravando a saída em `log.txt`; serve para agendar no Agendador de Tarefas do Windows | |

## Como o leitor trata os dados

- O prompt de extração fica em [`prompts/panfleto.txt`](prompts/panfleto.txt) e pede ao Gemini um JSON com produto, marca, quantidade, unidade, preços (varejo, clube, atacado e "de"), condição, variações e categoria.
- Cada produto recebe uma chave normalizada (nome, marca, quantidade e unidade, sem acento nem maiúsculas), o que impede o mesmo item de ser cadastrado duas vezes por panfletos diferentes.
- Leituras de baixa confiança ou sem preço legível são descartadas.
- As caixas das fotos passam por validação (tamanho, proporção, sobreposição) antes do recorte.
- Cada panfleto termina como `lido` ou `erro`. Falhas passageiras da API e cota diária esgotada não geram `erro`: o panfleto continua `pendente` para a próxima execução.

## Banco de dados

O script [`setup_coleta.sql`](setup_coleta.sql) prepara as tabelas e os buckets para o coletor. Execute-o no SQL Editor do Supabase. Ele pode ser rodado mais de uma vez. As tabelas base (`supermercado`, `panfleto`, `produto`, `oferta`) precisam existir antes.

## Problemas comuns

**Erro 429 "per day" / cota diária esgotada.** O nível gratuito do Gemini tem uma cota diária baixa por modelo (20 requisições por dia no modelo usado nos testes). O leitor para sozinho depois de 3 falhas seguidas, e os panfletos seguem `pendente`. Rode de novo no dia seguinte, ou ative o faturamento no projeto do Google AI Studio.

**Erro 503 ou 429 por minuto.** Instabilidade ou limite por minuto. O leitor espera e tenta de novo. Se aparecer com frequência, aumente `PAUSA_ENTRE_CHAMADAS` em `leitor.py`.

**Panfleto preso em `erro`.** Para tentar de novo, volte o status para pendente no Supabase:

```sql
update panfleto set status = 'pendente', erro = null where status = 'erro';
```

**Sessão do Instagram expirada.** Rode `python coleta.py --login`. Se houver verificação em duas etapas ou tela diferente, o login automático não funciona e é preciso entrar manualmente.

**`ModuleNotFoundError`.** O ambiente virtual não está ativo ou as dependências não foram instaladas: `pip install -r requirements.txt`.

## Estrutura da pasta

```
coletor/
├── coleta.py
├── leitor.py
├── preencher_imagens.py
├── limpeza.py
├── enviar_manual.py
├── galeria_imagens.py
├── prompts/
│   └── panfleto.txt
├── setup_coleta.sql
├── requirements.txt
├── chaves.env.example
├── rodar_coleta.bat
└── README.md
```

## Aviso

A automação do navegador no Instagram deve respeitar os termos de uso da plataforma. Use uma conta dedicada e confira as regras vigentes antes de operar o coletor. O projeto não tem vínculo com os supermercados citados, e os preços valem conforme o panfleto.