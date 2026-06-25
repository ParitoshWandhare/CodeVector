const { Pool, types } = require('pg');
require('dotenv').config();

// By default, `pg` parses timestamptz columns into JS Date objects.
// JS Date only has millisecond precision, but Postgres timestamptz has
// microsecond precision. That mismatch silently truncates the last 3
// digits of updated_at every time we read a row — and updated_at is
// exactly the value our keyset cursor depends on for correct ordering.
// A truncated cursor can incorrectly exclude rows whose true timestamp
// falls in the truncated-away microsecond window, causing missed rows
// whenever multiple rows share (or nearly share) the same updated_at.
// We disable Date parsing for the timestamptz type (OID 1184) so we
// always get the original full-precision string back, unchanged, used
// as-is for both display and cursor encoding.
const TIMESTAMPTZ_OID = 1184;
types.setTypeParser(TIMESTAMPTZ_OID, (value) => value);

// A pool, not a single client: each incoming HTTP request borrows a
// connection from the pool for the duration of its query and returns it
// when done. This lets us handle concurrent requests without opening a
// fresh TCP connection to Postgres for every single one, which would be
// slow and would exhaust Supabase's connection limit under load.
const isLocalDatabase = (process.env.DATABASE_URL || '').includes('localhost');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase's hosted Postgres requires SSL; local Postgres (used for
  // testing) does not speak SSL by default. We detect which one we're
  // talking to from the connection string so the same code works both
  // places without an extra env var.
  ssl: isLocalDatabase ? false : { rejectUnauthorized: false },
});

module.exports = pool;
