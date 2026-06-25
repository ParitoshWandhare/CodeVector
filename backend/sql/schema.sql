-- Run this once in the Supabase SQL editor (or via psql) before seeding.

create extension if not exists pgcrypto;
-- pgcrypto gives us gen_random_uuid(). Supabase usually has this already,
-- "if not exists" makes the script safe to re-run.

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  price numeric(10, 2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- INDEX 1: powers the main "browse all products" pagination.
-- Our API lists products ordered by (updated_at desc, id desc) and pages
-- using a keyset cursor on those same two columns (see "why two columns"
-- below). Without this index, Postgres would sort all 200k rows on every
-- request. With it, "give me rows after this cursor, in this order" is a
-- direct index range scan: it walks the index from the cursor position
-- and stops as soon as it has `limit` rows. Cost is proportional to the
-- page size, not the table size, no matter how deep you've paged.
create index if not exists idx_products_updated_at_id
  on products (updated_at desc, id desc);

-- INDEX 2: powers category-filtered pagination.
-- GET /products?category=Electronics still needs to be a cursor-paginated
-- scan, not a full-table filter. A composite index starting with the
-- equality column (category) and then the sort/cursor columns lets
-- Postgres jump straight to the "Electronics" slice of the index and walk
-- it in (updated_at desc, id desc) order — same O(limit) cost as the
-- unfiltered case, just scoped to one category.
create index if not exists idx_products_category_updated_at_id
  on products (category, updated_at desc, id desc);
