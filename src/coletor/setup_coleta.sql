-- Ajustes no banco para o coletor de panfletos.
-- Rodar UMA vez, em uma aba nova do SQL Editor do Supabase.

-- 1. Permissao para o script (chave secreta / service_role) mexer nas tabelas
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- 2. panfleto: controle da leitura pela IA
alter table public.panfleto
  add column if not exists status varchar(20) not null default 'pendente',
  add column if not exists processado_em timestamptz,
  add column if not exists erro text;

alter table public.panfleto
  add constraint panfleto_status_check check (status in ('pendente', 'lido', 'erro'));

-- cada imagem guardada no Storage aparece uma unica vez
alter table public.panfleto
  add constraint panfleto_url_imagem_key unique (url_imagem);

-- 3. produto: chave normalizada (descricao + marca) para nao duplicar produtos
alter table public.produto add column if not exists chave text;
alter table public.produto add constraint produto_chave_key unique (chave);

-- 4. oferta: observacao (ex.: "leve 12 pague 11") e protecao contra oferta duplicada
alter table public.oferta add column if not exists observacao text;
alter table public.oferta
  add constraint oferta_unica unique (produto_id, supermercado_id, data_inicio);

-- 5. Bucket privado onde ficam as imagens dos panfletos
insert into storage.buckets (id, name, public)
values ('panfletos', 'panfletos', false)
on conflict (id) do nothing;
