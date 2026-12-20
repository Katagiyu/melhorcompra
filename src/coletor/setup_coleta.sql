-- Ajustes no banco para o coletor de panfletos.
-- Pode ser rodado mais de uma vez: cada comando so cria o que ainda nao existe.
-- Rodar em uma aba nova do SQL Editor do Supabase.
-- Pre-requisito: as tabelas base (supermercado, panfleto, produto, oferta) ja devem existir.

-- 1. Permissao para o script (chave secreta / service_role) mexer nas tabelas
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- 2. panfleto: controle da leitura pela IA
alter table public.panfleto
  add column if not exists status varchar(20) not null default 'pendente',
  add column if not exists processado_em timestamptz,
  add column if not exists erro text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'panfleto_status_check') then
    alter table public.panfleto
      add constraint panfleto_status_check check (status in ('pendente', 'lido', 'erro'));
  end if;

  -- cada imagem guardada no Storage aparece uma unica vez
  if not exists (select 1 from pg_constraint where conname = 'panfleto_url_imagem_key') then
    alter table public.panfleto
      add constraint panfleto_url_imagem_key unique (url_imagem);
  end if;
end $$;

-- 3. produto: chave normalizada (nome + marca + quantidade + unidade) para nao duplicar produtos
--    quantidade e unidade ficam separadas para permitir comparar preco por kg ou por litro
--    imagem_tipo: 'embalagem' (foto com rotulo) ou 'generica' (foto ilustrativa)
alter table public.produto
  add column if not exists chave text,
  add column if not exists quantidade numeric,
  add column if not exists unidade text,
  add column if not exists imagem_path text,
  add column if not exists imagem_fonte text,
  add column if not exists imagem_tipo text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produto_chave_key') then
    alter table public.produto add constraint produto_chave_key unique (chave);
  end if;
end $$;

-- 4. oferta: preco de clube, condicao, variacoes, observacao
--    e protecao contra oferta duplicada
alter table public.oferta
  add column if not exists valor_clube numeric,
  add column if not exists condicao text,
  add column if not exists variacoes jsonb default '[]'::jsonb,
  add column if not exists observacao text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'oferta_unica') then
    alter table public.oferta
      add constraint oferta_unica unique (produto_id, supermercado_id, data_inicio);
  end if;
end $$;

-- 5. Buckets do Storage
--    panfletos: privado (imagens originais dos panfletos)
--    produtos: publico (foto recortada de cada produto, exibida no app)
insert into storage.buckets (id, name, public)
values ('panfletos', 'panfletos', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('produtos', 'produtos', true)
on conflict (id) do nothing;