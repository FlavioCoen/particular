-- Migração: variações de produto (tamanho, tecnologia, marca...)
-- Rode este arquivo inteiro no SQL Editor do Supabase e clique em Run.
-- É seguro rodar mais de uma vez.

alter table public.products
  add column if not exists option_groups jsonb not null default '[]'::jsonb;

alter table public.products
  add column if not exists variants jsonb not null default '[]'::jsonb;

alter table public.quote_items
  add column if not exists variant_label text not null default '';

alter table public.quote_items
  add column if not exists variant jsonb;

-- Faz o Supabase reconhecer as novas colunas imediatamente.
notify pgrst, 'reload schema';
