# CodeVector Products API

A backend for browsing ~200,000 products: newest-first, filterable by category,
paginated in a way that stays correct and fast even while data is changing
underneath the user.

## Why it's built this way

The interesting part of this task isn't the CRUD — it's making pagination
**correct under concurrent writes** and **fast at scale**. Everything below is
in service of those two things.

### The pagination problem

Normal "page number" pagination (`LIMIT 20 OFFSET 40`) breaks under concurrent
writes. `OFFSET` means "skip the first 40 rows of whatever the table looks
like right now." If a new row gets inserted at the front of the sort order
while a user is paging, everything after it shifts down by one position —
so the next `OFFSET` either repeats a row the user already saw (duplicate) or
skips one entirely (miss). It's also O(offset) — Postgres has to scan and
discard every skipped row, so it gets slower the deeper you page.

**Keyset (cursor) pagination** fixes this by anchoring to actual data instead
of a position. Each cursor is the `(updated_at, id)` of the last row the
client has seen, and the next page asks for rows strictly after that exact
point in the sort order:

```sql
WHERE (updated_at, id) < (cursor.updatedAt, cursor.id)
ORDER BY updated_at DESC, id DESC
LIMIT 20
```

This is a single Postgres **tuple comparison** — not `updated_at < X AND id <
Y`, which would wrongly exclude rows that tie on `updated_at` but have a
smaller `id`. The tuple form gets the tie-break right by construction.

### Why two sort columns, not one

`updated_at` alone isn't unique — two products can share the same timestamp
(e.g. a bulk update, or just bad luck). Sorting by `updated_at` alone makes
the order ambiguous at ties, which means the cursor logic could legitimately
skip or repeat a row at the tie boundary. Adding `id` (a UUID, always unique)
as a tiebreaker gives a **total order** — there's exactly one valid "next row"
at every point, no matter how many rows share an `updated_at`.

This is not a theoretical concern — see "A bug we caught" below.

### Why this gives the consistency guarantee the task asks for

> If 50 new products are added while the user is browsing, they should never
> see duplicates or miss products.

A cursor only ever asks for rows *older* (in `updated_at, id` order) than the
last one seen. A newly inserted or newly updated row is *newer* than anything
already in the user's scroll — so it sorts ahead of the cursor and simply
never appears in that scroll, the same way it wouldn't if the user had loaded
the whole list a moment earlier. It can't appear twice, because the cursor
condition is a strict `<`, not a position. It can't be skipped, because
nothing about its insertion changes where the existing rows sit relative to
each other.

This was verified directly, not just argued: a script paged through the full
dataset using a cursor obtained before inserting 50 new rows, then confirmed
all 50 new rows were entirely absent from that scroll, and that walking the
*entire* dataset from a fresh cursor afterward returned every row exactly
once — see "Testing notes" below.

### Indexes — and why each one exists

```sql
create index idx_products_updated_at_id
  on products (updated_at desc, id desc);

create index idx_products_category_updated_at_id
  on products (category, updated_at desc, id desc);
```

- **`idx_products_updated_at_id`** matches the unfiltered list's `ORDER BY`
  exactly. Postgres can walk it directly from a cursor position and stop as
  soon as it has `limit` rows — an index range scan, cost proportional to
  page size, not table size.
- **`idx_products_category_updated_at_id`** puts the equality column
  (`category`) first, then the same `(updated_at, id)` ordering. Postgres can
  jump straight to the contiguous slice of the index for one category, which
  is already sorted correctly within that slice — same cursor logic, same
  cost characteristics, just scoped to a category. Equality columns go first
  in a composite index, range/sort columns after — that's why category leads.

Both were confirmed via `EXPLAIN ANALYZE` to produce **Index Scan**, not a
sequential scan — see "Testing notes."

### Why raw SQL via `pg`, not the Supabase JS client

The keyset condition needs Postgres's native tuple comparison
`(updated_at, id) < (a, b)`. The Supabase REST client doesn't expose that —
it only offers column-by-column filters, which would force expanding the
tuple comparison into an `OR` of conditions (correct, but more error-prone
and less direct). Connecting straight to Postgres via `pg` lets the SQL say
exactly what it means.

### A bug we caught (worth knowing for the interview)

`pg` parses Postgres `timestamptz` columns into JS `Date` objects by default.
`Date` only has millisecond precision; Postgres `timestamptz` has microsecond
precision. That silently truncates the last 3 digits of `updated_at` on every
read — and `updated_at` is exactly the value the cursor depends on for exact
comparison. In testing, this caused **13 rows to go missing** from a full
walk whenever many rows shared (or nearly shared) the same `updated_at` — the
truncated cursor excluded rows that fell inside the truncated-away
microsecond window.

Fixed by overriding `pg`'s type parser for the `timestamptz` OID (1184) to
return the raw string untouched, so the full-precision value is preserved
end-to-end. See `src/pg-pool.js`.

### A second bug: CORS, only visible from a real browser

The keyset logic was verified with `curl` and direct SQL — neither enforces
CORS, so this one didn't show up until the frontend (a different origin,
`localhost:5173`) actually tried to call the API from a browser. The browser
blocked the response because Express wasn't sending
`Access-Control-Allow-Origin`. Fixed with the `cors` middleware; the allowed
origin is configurable via `ALLOWED_ORIGIN` for production, defaulting to
open access since this endpoint is public, read-only, and uses no
cookies/auth that cross-origin access could abuse. Worth knowing as a general
lesson: testing only at the HTTP/SQL layer can miss browser-enforced
behavior — the frontend needs to actually be in the loop at least once.

## Project structure

```
codevector-products/
├── .env.example
├── package.json
├── sql/
│   └── schema.sql          — table + both indexes, with reasoning in comments
└── src/
    ├── server.js            — GET /products: validation, query building, response
    ├── seed.js               — batch-inserts 200,000 generated products
    ├── pg-pool.js             — shared Postgres connection pool
    ├── validation.js          — limit/cursor/category parsing
    ├── error-handler.js        — global Express error middleware
    └── errors/
        └── ValidationError.js    — 400-level error class
```

Deliberately flat. One real endpoint doesn't need a five-layer clean
architecture skeleton (controllers/services/repositories/etc) — that's
ceremony without a second concern to separate yet. The honest answer to "why
isn't this layered" is that there's nothing here for the layers to separate.

## Running it

```bash
npm install
cp .env.example .env   # fill in DATABASE_URL with your Supabase Postgres connection string
psql "$DATABASE_URL" -f sql/schema.sql   # or paste schema.sql into the Supabase SQL editor
npm run seed            # inserts 200,000 products
npm start                # starts the server on PORT (default 3000)
```

Use the **session-mode** connection string (port `5432`), not the
transaction-mode pooler (port `6543`, `pgbouncer=true`). Session mode is the
right fit for a normal long-lived connection pool from a Node server;
transaction-mode pooling can behave unexpectedly with parameterized queries
issued the way `pg.Pool` issues them.

## API

### `GET /products`

| Query param | Type | Default | Notes |
|---|---|---|---|
| `limit` | integer | 20 | 1–100 |
| `category` | string | — | exact match |
| `cursor` | string | — | opaque, returned as `nextCursor` from a previous response |

**Response**
```json
{
  "success": true,
  "data": [ { "id": "...", "name": "...", "category": "...", "price": "...", "created_at": "...", "updated_at": "..." } ],
  "nextCursor": "base64-encoded-string-or-null",
  "hasMore": true
}
```

To page forward: take `nextCursor` from a response and pass it as `?cursor=`
on the next request. `hasMore: false` (and `nextCursor: null`) means you've
reached the end.

**Error response** (`400` for bad input, `500` for anything unexpected)
```json
{ "success": false, "error": "limit must be an integer between 1 and 100" }
```

Internal errors (DB failures, bugs) are logged server-side but never exposed
to the client — the response is always the generic "Internal server error"
message, regardless of what actually went wrong underneath.

## Testing notes

Verified locally against a real Postgres 16 instance (not mocked) before
pointing at Supabase:

- **Cursor walk correctness**: walked the entire dataset page by page via
  `nextCursor`, collected every returned `id`, confirmed zero duplicates and
  a total count matching the database exactly.
- **Concurrent-write consistency**: captured a cursor, then inserted 50 new
  rows with current timestamps (simulating concurrent writes), then continued
  paging with the *original* cursor — confirmed none of the 50 new rows
  appeared, and the rest of the original dataset was still returned in full
  with no gaps.
- **Category filtering**: walked a category-filtered cursor to completion,
  confirmed the row count matched `SELECT count(*) WHERE category = ...`
  exactly, and that no row from another category leaked through.
- **Index usage**: confirmed via `EXPLAIN ANALYZE` that both the unfiltered
  and category-filtered queries produce an **Index Scan**, not a sequential
  scan, on the relevant composite index.
- **The timestamp-precision bug** described above was found by this testing,
  not anticipated in advance — it only showed up when multiple rows shared an
  `updated_at` and a page boundary happened to land inside that tied block.

These tests ran against a smaller seeded dataset (a few hundred rows, plus a
simulated batch of concurrent inserts) for fast iteration. The correctness
properties don't depend on row count — keyset pagination's guarantees come
from the comparison logic, not the table size — but the **performance**
claim (sub-millisecond, index-backed lookups) should be re-confirmed with
`EXPLAIN ANALYZE` after seeding the full 200,000 rows, since that's the part
that's actually sensitive to scale.

## Design tradeoffs

- **No OFFSET-based "jump to page N"** — keyset pagination only supports
  moving forward (and backward, symmetrically, with `>` and ascending order,
  not currently implemented) from a known cursor. You lose "jump to page 50,"
  which is the right tradeoff for an infinite-scroll-style browse, but would
  need a different approach if arbitrary page-number jumping were a hard
  requirement.
- **`category` is an exact match**, not a search — fine for a fixed set of
  categories, would need a different index strategy (e.g. trigram or
  full-text) for fuzzy/partial matching.
- **No rate limiting / auth** — out of scope for this task, but would be
  necessary before any real public deployment.

## Frontend (bonus)

A minimal React UI lives in `frontend/`, kept separate from the backend per
the task. Liquid-glass visual style: frosted translucent cards over an
ambient gradient backdrop, with a soft light highlight that follows the
cursor on hover — restrained to one signature moment rather than applied
everywhere.

Includes: infinite scroll (via `IntersectionObserver`, fetching the next
cursor automatically), a category dropdown, a loading spinner, and a
responsive grid. Not graded per the task brief, built with AI as permitted.

```bash
cd frontend
npm install
cp .env.example .env   # point VITE_API_BASE_URL at your running backend
npm run dev
```

## What I'd improve with more time

- Add backward pagination (`previousCursor`) so the UI could support "go back"
  as well as "load more."
- Add an integration test suite (the manual verification scripts used during
  development could be turned into automated tests) rather than relying on
  one-off scripts.
- Add basic request logging/metrics so query performance regressions would
  be visible in production, not just caught by manual `EXPLAIN ANALYZE`.

## How AI was used

Built incrementally with Claude: the keyset pagination logic, the
tuple-comparison query, and the index design were each explained and reasoned
through before being written, then verified against a real local Postgres
instance with actual concurrent-write test scripts rather than just trusting
the logic on paper. The timestamp-precision bug (see above) was caught this
way — it wouldn't have been obvious from reading the code alone, only from
testing the tie-breaking behavior directly. Supabase's transaction-mode vs
session-mode pooling distinction was also worth knowing about going in, since
picking the wrong one could've caused this exact connection to misbehave
under sustained connections.