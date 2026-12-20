# MelhorCompra --- Histórico de desenvolvimento (TAI II)

## 1. Visão geral

O **MelhorCompra** é um aplicativo de consulta e comparação de preços
entre supermercados e lojas de bairro de Poços de Caldas (MG).

O objetivo é permitir que os usuários consultem produtos, comparem
preços entre estabelecimentos e identifiquem onde cada produto está mais
barato.

> **Importante:** o aplicativo não realiza vendas. Sua finalidade é
> exclusivamente informativa e comparativa. Não possui carrinho,
> pagamento, entrega ou retirada.

### Tecnologias utilizadas

-   Python
-   Selenium
-   Google Gemini API
-   Supabase
-   PostgreSQL
-   Git e GitHub

------------------------------------------------------------------------

## 2. Modelagem e estruturação do banco de dados

O banco de dados foi inicialmente modelado utilizando o DrawDB e
posteriormente implementado no Supabase.

### Principais tabelas

  -----------------------------------------------------------------------
  Tabela                              Finalidade
  ----------------------------------- -----------------------------------
  `usuario`                           Armazenar os usuários cadastrados

  `endereco_usuario`                  Armazenar os endereços dos usuários

  `supermercado`                      Cadastrar os estabelecimentos
                                      monitorados

  `endereco_supermercado`             Armazenar os endereços dos
                                      estabelecimentos

  `produto`                           Armazenar os produtos identificados

  `panfleto`                          Registrar as publicações coletadas

  `oferta`                            Armazenar os preços e promoções

  `lista_interesse`                   Relacionar usuários aos produtos
                                      acompanhados
  -----------------------------------------------------------------------

### Exemplo de estrutura SQL

``` sql
CREATE TABLE IF NOT EXISTS public.produto (
    id UUID PRIMARY KEY,
    descricao VARCHAR(255) NOT NULL,
    categoria VARCHAR(100) NOT NULL,
    marca VARCHAR(100)
);

CREATE TABLE IF NOT EXISTS public.oferta (
    id UUID PRIMARY KEY,
    produto_id UUID NOT NULL,
    supermercado_id UUID NOT NULL,
    panfleto_id UUID,
    valor_original NUMERIC,
    valor_varejo NUMERIC NOT NULL,
    valor_atacado NUMERIC,
    data_inicio DATE NOT NULL,
    data_fim DATE NOT NULL
);
```

### Segurança

Foram configuradas políticas de **Row Level Security (RLS)** para
restringir o acesso aos dados dos usuários autenticados. As políticas
relacionam o usuário da sessão ao identificador de autenticação
(`auth.uid()`).

> **Atenção:** os exemplos SQL deste documento são ilustrativos. Antes
> de executá-los, confira o esquema atual do Supabase. Alterações
> posteriores devem ser feitas por migrações controladas, evitando
> recriar tabelas ou apagar dados existentes.

------------------------------------------------------------------------

## 3. Configuração do Supabase

O Supabase foi utilizado como banco de dados PostgreSQL e serviço de
armazenamento de arquivos.

As principais configurações realizadas foram:

1.  Criação das tabelas e relacionamentos.
2.  Configuração das políticas RLS.
3.  Criação do bucket `panfletos` no Storage.
4.  Configuração das credenciais de acesso.
5.  Testes de conexão utilizando Python.

### Testes de conexão

O arquivo `teste_banco.py` foi utilizado para verificar:

-   Conexão com o Supabase.
-   Existência dos supermercados cadastrados.
-   Estrutura da tabela `panfleto`.
-   Existência do bucket `panfletos`.

As credenciais devem permanecer em um arquivo `.env`, que não deve ser
enviado ao GitHub. Nunca publique chaves secretas, especialmente a
`service_role`.

------------------------------------------------------------------------

## 4. Cadastro dos supermercados

Foi desenvolvido um processo de cadastro dos estabelecimentos que seriam
monitorados pelo coletor.

Entre os estabelecimentos trabalhados durante o desenvolvimento estão:

-   VN Autosserviço
-   Vila Sul Supermercado
-   Supermercado Barzali
-   Supermercado Marymel
-   Supermercado Arco-Íris
-   Supermercado Prado
-   Supermercado Matos

### Exemplo de cadastro SQL

``` sql
INSERT INTO public.supermercado
    (nome, instagram, cnpj, ativo)
VALUES
    ('VN Autosserviço', 'vnautosservico', '30933893000199', true)
ON CONFLICT (instagram)
DO UPDATE SET
    cnpj = EXCLUDED.cnpj,
    ativo = EXCLUDED.ativo;
```

Os endereços dos estabelecimentos também foram cadastrados na tabela
`endereco_supermercado`.

------------------------------------------------------------------------

## 5. Desenvolvimento do coletor de panfletos

Foi definido o uso de **Python com Selenium** para automatizar a coleta
das publicações dos supermercados no Instagram.

### Fluxo de coleta

1.  Consultar os supermercados ativos no Supabase.
2.  Recuperar os perfis do Instagram cadastrados.
3.  Acessar os perfis utilizando Selenium.
4.  Identificar publicações recentes.
5.  Capturar as imagens dos panfletos, incluindo carrosséis.
6.  Armazenar as imagens no Supabase Storage.
7.  Registrar as publicações na tabela `panfleto`.

### Estrutura conceitual do registro

``` text
panfleto
├── id
├── supermercado_id
├── url_publicacao
├── url_imagem
├── data_publicacao
└── data_coleta
```

### Problemas identificados e melhorias

Durante os testes, foram identificados problemas como:

-   Captura de imagens duplicadas.
-   Captura incompleta de carrosséis.
-   Imagens cortadas incorretamente.
-   Reprocessamento de publicações já analisadas.
-   Necessidade de controlar o status de cada publicação.

Foram realizados ajustes para melhorar a captura das imagens e o
controle dos panfletos processados.

------------------------------------------------------------------------

## 6. Integração com a API do Google Gemini

A API do **Google Gemini** foi escolhida para analisar as imagens dos
panfletos e extrair automaticamente as informações dos produtos e das
ofertas.

A configuração da API foi realizada pelo Google AI Studio.

### Informações extraídas

-   Nome do supermercado.
-   Data de início da promoção.
-   Data de término da promoção.
-   Descrição do produto.
-   Marca.
-   Categoria.
-   Preço original, quando disponível.
-   Preço de varejo.
-   Preço de atacado, quando disponível.
-   Observações sobre a oferta.

### Exemplo ilustrativo de resposta JSON

``` json
{
  "supermercado_nome": "VN Autosserviço",
  "data_inicio": "2026-10-19",
  "data_fim": "2026-10-21",
  "ofertas": [
    {
      "descricao": "Café 500g",
      "marca": "Fort",
      "categoria": "Mercearia",
      "valor_original": null,
      "valor_varejo": 18.90,
      "valor_atacado": null,
      "observacao": null,
      "confianca": "alta"
    }
  ]
}
```

A resposta estruturada é utilizada para alimentar as tabelas `produto` e
`oferta`.

------------------------------------------------------------------------

## 7. Controle de processamento dos panfletos

Foram realizados testes com publicações específicas para validar a
leitura da IA antes de processar um conjunto maior de panfletos.

Exemplos de códigos de publicações utilizados durante os testes:

``` text
Dfxe3dLm5Ye
Df5h0Svj9z5
```

Também foram realizados ajustes no banco para controlar quais
publicações seriam processadas, ignoradas ou reprocessadas.

O objetivo foi permitir testes isolados e evitar que todos os panfletos
fossem enviados à API simultaneamente.

------------------------------------------------------------------------

## 8. Desenvolvimento das imagens dos produtos

Inicialmente, foram pesquisadas alternativas de catálogos e bancos de
imagens externos. Como alternativa, foi escolhida a utilização das
próprias imagens dos panfletos já armazenados no Supabase.

Essa abordagem permite aproveitar os materiais coletados sem executar
novamente toda a etapa de leitura dos panfletos.

### Arquivos desenvolvidos

  -----------------------------------------------------------------------
  Arquivo                             Finalidade
  ----------------------------------- -----------------------------------
  `recortar_imagens.py`               Realizar recortes das imagens dos
                                      produtos

  `preencher_imagens.py`              Percorrer panfletos existentes e
                                      preencher imagens ausentes

  `galeria_imagens.py`                Visualizar os recortes gerados
  -----------------------------------------------------------------------

### Melhorias realizadas

-   Leitura de panfletos já armazenados.
-   Recorte automático de imagens dos produtos.
-   Identificação e descarte de recortes inválidos.
-   Redução de recortes contendo apenas preços ou selos.
-   Modo de teste e conferência antes da gravação.
-   Gravação das imagens no banco.
-   Visualização dos resultados em uma galeria.

### Resultado registrado durante os testes

  Indicador                Resultado
  ---------------------- -----------
  Produtos cadastrados           132
  Produtos com imagem             97
  Produtos sem imagem             35
  Imagens gravadas                97

Também foi discutida a possibilidade de substituir imagens antigas
quando novos panfletos apresentarem imagens melhores do mesmo produto.
Essa substituição deve considerar a identidade do produto e a qualidade
do recorte para evitar associações incorretas.

------------------------------------------------------------------------

## 9. Git e GitHub

O projeto foi organizado no repositório acadêmico, com os arquivos do
coletor agrupados na estrutura `src/coletor`.

Durante o desenvolvimento, foram realizadas operações de versionamento e
sincronização com o GitHub.

### Comandos utilizados

``` bash
git status
git add src/coletor
git commit -m "Atualiza o coletor de panfletos"
git pull --rebase
git push
```

Os caminhos dos comandos devem ser executados a partir da raiz correta
do repositório. Antes de realizar um commit, é importante conferir o
resultado de `git status`.

------------------------------------------------------------------------

## 10. Fluxo geral do sistema

O fluxo planejado para o MelhorCompra pode ser representado da seguinte
forma:

``` text
                    INÍCIO
                       |
                       v
                  SUPABASE
                       |
                       v
           Consultar mercados ativos
                       |
                       v
               PYTHON + SELENIUM
                       |
                       v
              Acessar o Instagram
                       |
                       v
             Capturar novos panfletos
                       |
                       v
               SUPABASE STORAGE
                       |
                       v
               Armazenar imagens
                       |
                       v
                  GEMINI API
                       |
                       v
           Identificar produtos e preços
                       |
                       v
            Cadastrar produtos e ofertas
                       |
                       v
             Recortar imagens dos produtos
                       |
                       v
             Atualizar imagens no banco
                       |
                       v
                APP MELHORCOMPRA
```

------------------------------------------------------------------------

## 11. Situação do desenvolvimento

A tabela abaixo representa o estado registrado durante os históricos de
desenvolvimento. Ela não substitui uma verificação do código e do banco
atuais.

  Componente                  Situação registrada
  --------------------------- ----------------------------------------
  Modelagem do banco          Estruturada
  Supabase                    Configurado
  Cadastro de supermercados   Implementado
  Selenium                    Desenvolvido
  Captura de panfletos        Desenvolvida e ajustada
  Gemini API                  Configurada e testada
  Extração de produtos        Implementada
  Cadastro de ofertas         Em testes
  Recorte de imagens          Implementado
  Gravação de imagens         Implementada
  GitHub                      Sincronizado durante o desenvolvimento
  Frontend                    Responsabilidade de outro integrante
  Backend do aplicativo       Responsabilidade de outro integrante

------------------------------------------------------------------------

## 12. Próximas etapas

1.  Consolidar o fluxo automático de coleta e processamento.
2.  Garantir que novos panfletos sejam identificados sem duplicação.
3.  Melhorar o tratamento de erros e dos limites da API.
4.  Validar o cadastro correto de produtos e ofertas.
5.  Implementar a atualização inteligente das imagens dos produtos.
6.  Validar a integração entre banco de dados e aplicativo.
7.  Realizar testes completos com diferentes supermercados.

------------------------------------------------------------------------

## 13. Objetivo final

O objetivo é permitir que a execução de um único script Python realize o
fluxo de coleta e processamento:

-   Consultar os supermercados cadastrados.
-   Coletar novos panfletos no Instagram.
-   Armazenar as imagens no Supabase.
-   Enviar as imagens para análise do Gemini.
-   Extrair produtos e preços.
-   Atualizar as tabelas do banco de dados.
-   Preencher as imagens dos produtos.

Dessa forma, o MelhorCompra poderá manter sua base de preços atualizada
e disponibilizar informações comparativas para os usuários do
aplicativo.
