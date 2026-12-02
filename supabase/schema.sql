-- ============================================================
-- Orçamentos — esquema Supabase (PostgreSQL)
--
-- Como usar:
--   1. Crie um projeto em https://supabase.com
--   2. Abra "SQL Editor", cole este arquivo e clique em "Run"
--   3. Crie sua conta pelo app e rode o comando do passo 5
--
-- Regras de segurança:
--   - cada linha pertence a um usuário (owner_id)
--   - só usuários com status 'active' acessam dados
--   - o administrador (role 'owner') aprova/bloqueia contas
-- ============================================================

-- ------------------------------------------------------------
-- 1. Perfis (uma linha por conta de login)
-- ------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  phone text,
  name text,
  company_name text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'blocked')),
  role text not null default 'user'
    check (role in ('owner', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Garante a coluna em bancos criados antes desta versão.
alter table public.profiles add column if not exists phone text;

alter table public.profiles enable row level security;

-- Funções auxiliares (security definer evita recursão de RLS)
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
      and status = 'active'
  );
$$;

create or replace function public.is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and status = 'active'
  );
$$;

-- Cada um vê o próprio perfil; o administrador vê todos.
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select"
  on public.profiles
  for select
  using (id = auth.uid() or public.is_owner());

-- Só o administrador altera status/papel.
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update"
  on public.profiles
  for update
  using (public.is_owner())
  with check (public.is_owner());

-- Atualiza updated_at automaticamente.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Cria o perfil pendente automaticamente quando alguém se cadastra.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, phone, name, company_name, status, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.raw_user_meta_data ->> 'company_name', ''),
    'pending',
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- 2. Configurações da empresa (uma por conta)
-- ------------------------------------------------------------
create table if not exists public.settings (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  company jsonb not null default '{}'::jsonb,
  defaults jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 3. Catálogo de produtos/serviços
-- ------------------------------------------------------------
create table if not exists public.products (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('unit', 'area', 'service')),
  basis text not null check (basis in ('unit', 'cm2', 'hour', 'fixed')),
  category text not null default '',
  active boolean not null default true,
  cost numeric not null default 0,
  margin_pct numeric not null default 0,
  tax_pct numeric,
  price_override numeric,
  roll jsonb,
  option_groups jsonb not null default '[]'::jsonb,
  variants jsonb not null default '[]'::jsonb,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 4. Clientes
-- ------------------------------------------------------------
create table if not exists public.clients (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  phone text not null default '',
  document text not null default '',
  email text not null default '',
  address text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 5. Veículos
-- ------------------------------------------------------------
create table if not exists public.vehicles (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  plate text not null,
  brand text not null default '',
  model text not null default '',
  year text not null default '',
  color text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 6. Orçamentos
-- ------------------------------------------------------------
create table if not exists public.quotes (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  number text not null,
  type text not null check (type in ('counter', 'service')),
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'approved', 'rejected', 'completed', 'canceled')),
  client jsonb not null default '{}'::jsonb,
  client_id text,
  vehicle jsonb,
  vehicle_id text,
  delivery_days integer not null default 0,
  validity_days integer not null default 7,
  shipping numeric not null default 0,
  discount numeric not null default 0,
  notes text not null default '',
  payment jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  approved_at timestamptz
);

-- ------------------------------------------------------------
-- 7. Itens do orçamento
-- ------------------------------------------------------------
create table if not exists public.quote_items (
  id text primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  quote_id text not null references public.quotes (id) on delete cascade,
  product_id text,
  kind text not null check (kind in ('unit', 'area', 'service')),
  basis text not null check (basis in ('unit', 'cm2', 'hour', 'fixed')),
  description text not null,
  variant_label text not null default '',
  variant jsonb,
  qty numeric not null default 0,
  width_cm numeric,
  height_cm numeric,
  unit_price numeric not null default 0,
  unit_cost numeric not null default 0,
  discount numeric not null default 0,
  total numeric not null default 0,
  cost_total numeric not null default 0,
  position integer not null default 0
);

-- ------------------------------------------------------------
-- 7.1 Atualizações para bancos já existentes (variações)
-- ------------------------------------------------------------
alter table public.products
  add column if not exists option_groups jsonb not null default '[]'::jsonb;
alter table public.products
  add column if not exists variants jsonb not null default '[]'::jsonb;
alter table public.quote_items
  add column if not exists variant_label text not null default '';
alter table public.quote_items
  add column if not exists variant jsonb;

-- recarrega o cache do PostgREST para reconhecer as novas colunas
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- 8. Índices
-- ------------------------------------------------------------
create index if not exists products_owner_idx on public.products (owner_id);
create index if not exists clients_owner_idx on public.clients (owner_id);
create index if not exists vehicles_owner_idx on public.vehicles (owner_id);
create index if not exists quotes_owner_created_idx
  on public.quotes (owner_id, created_at desc);
create unique index if not exists quotes_owner_number_idx
  on public.quotes (owner_id, number);
create index if not exists quote_items_owner_idx on public.quote_items (owner_id);
create index if not exists quote_items_quote_idx on public.quote_items (quote_id);

-- ------------------------------------------------------------
-- 9. Isolamento por conta (RLS)
--
-- Para cada tabela de dados: só o dono, e somente se estiver ativo.
-- ------------------------------------------------------------
alter table public.settings enable row level security;
drop policy if exists "settings_owner" on public.settings;
create policy "settings_owner"
  on public.settings for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

alter table public.products enable row level security;
drop policy if exists "products_owner" on public.products;
create policy "products_owner"
  on public.products for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

alter table public.clients enable row level security;
drop policy if exists "clients_owner" on public.clients;
create policy "clients_owner"
  on public.clients for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

alter table public.vehicles enable row level security;
drop policy if exists "vehicles_owner" on public.vehicles;
create policy "vehicles_owner"
  on public.vehicles for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

alter table public.quotes enable row level security;
drop policy if exists "quotes_owner" on public.quotes;
create policy "quotes_owner"
  on public.quotes for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

alter table public.quote_items enable row level security;
drop policy if exists "quote_items_owner" on public.quote_items;
create policy "quote_items_owner"
  on public.quote_items for all
  using (owner_id = auth.uid() and public.is_active())
  with check (owner_id = auth.uid() and public.is_active());

-- ------------------------------------------------------------
-- 10. Permissões
-- ------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.settings,
  public.products,
  public.clients,
  public.vehicles,
  public.quotes,
  public.quote_items
to authenticated;

-- ============================================================
-- 11. PASSO FINAL — torne sua conta administradora
--
-- Depois de criar a sua conta pelo app, rode o comando abaixo
-- trocando o e-mail pelo que você usou no cadastro:
--
--   update public.profiles
--      set role = 'owner', status = 'active'
--    where email = 'seu@email.com';
--
-- A partir daí, o menu "Usuários" aparece para você aprovar
-- ou bloquear as demais contas.
-- ============================================================
