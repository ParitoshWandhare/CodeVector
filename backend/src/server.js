const express = require('express');
const cors = require('cors');
require('dotenv').config();
const pool = require('./pg-pool');
const { parseLimit, parseCursor, parseCategory, encodeCursor } = require('./validation');
const errorHandler = require('./error-handler');

const app = express();

// The frontend runs on a different origin (different port locally, different
// domain once deployed), so the browser enforces CORS on every request from
// it. Without this, requests succeed on the server (you'd see them in
// server logs / curl) but the browser blocks the frontend's JS from reading
// the response. ALLOWED_ORIGIN lets you lock this down to your deployed
// frontend's exact URL in production; unset, it allows any origin, which is
// fine here since this endpoint is public, read-only, and uses no
// cookies/auth that cross-origin requests could abuse.
app.use(
  cors({
    origin: process.env.ALLOWED_ORIGIN || '*',
  }),
);

app.get('/products', async (req, res, next) => {
  try {
    const parsedLimit = parseLimit(req.query.limit);
    const decodedCursor = parseCursor(req.query.cursor);
    const category = parseCategory(req.query.category);

    // We build the WHERE clause and its parameters incrementally, since
    // category and cursor are both optional and independent of each
    // other.
    const conditions = [];
    const params = [];

    if (category) {
      params.push(category);
      conditions.push(`category = $${params.length}`);
    }

    if (decodedCursor) {
      // The keyset condition: "give me rows strictly after this row in
      // our sort order." We sort DESC on (updated_at, id), so "after"
      // means this exact tuple comparison:
      //
      //   (updated_at, id) < (cursor.updatedAt, cursor.id)
      //
      // This is a single native Postgres row comparison — it is NOT
      // the same as "updated_at < X AND id < Y" (that would wrongly
      // exclude rows that tie on updated_at but have a smaller id).
      // The tuple form correctly handles the tie-break in one
      // comparison, and it maps directly onto our composite index, so
      // Postgres resolves it as an index range scan rather than a
      // sequential scan + filter.
      params.push(decodedCursor.updatedAt, decodedCursor.id);
      conditions.push(`(updated_at, id) < ($${params.length - 1}, $${params.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // LIMIT is appended as its own parameter, not string-interpolated,
    // to avoid SQL injection and keep the query plan cacheable.
    params.push(parsedLimit);

    const sql = `
      SELECT id, name, category, price, created_at, updated_at
      FROM products
      ${whereClause}
      ORDER BY updated_at DESC, id DESC
      LIMIT $${params.length}
    `;

    const { rows } = await pool.query(sql, params);

    // We asked for exactly parsedLimit rows. Getting that many back
    // means there might be more after this page; fewer means we've
    // reached the end of the result set.
    const hasMore = rows.length === parsedLimit;
    const nextCursor = hasMore ? encodeCursor(rows[rows.length - 1]) : null;

    res.json({
      success: true,
      data: rows,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    next(err);
  }
});

app.use(errorHandler);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});