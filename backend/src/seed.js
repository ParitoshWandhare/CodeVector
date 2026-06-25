// Generates 200,000 products and inserts them into Postgres in batches.
//
// Why batches, not a loop of single inserts:
// a single INSERT statement is one network round trip to the database.
// Doing that 200,000 times means paying round-trip latency 200,000
// times, which dominates total time even though Postgres itself inserts
// a row in microseconds. Batching 1,000 rows into a single multi-row
// INSERT cuts round trips from 200,000 to 200 — that's the entire
// optimization. There's no clever trick beyond "ask fewer times, carry
// more data each time."

require('dotenv').config();
const pool = require('./pg-pool');

const TOTAL_PRODUCTS = 200_000;
const BATCH_SIZE = 1_000;

const CATEGORIES = [
  'Electronics',
  'Clothing',
  'Home & Kitchen',
  'Books',
  'Sports & Outdoors',
  'Toys & Games',
  'Beauty',
  'Automotive',
];

const ADJECTIVES = ['Premium', 'Compact', 'Wireless', 'Eco', 'Classic', 'Pro', 'Smart', 'Portable'];
const NOUNS = ['Charger', 'Backpack', 'Mug', 'Lamp', 'Speaker', 'Notebook', 'Jacket', 'Bottle'];

function randomFrom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function randomPrice() {
  return Number((5 + Math.random() * 994.99).toFixed(2));
}

function randomTimestampWithinLastYear() {
  const now = Date.now();
  const oneYearMs = 365 * 24 * 60 * 60 * 1000;
  const randomPast = now - Math.random() * oneYearMs;
  return new Date(randomPast).toISOString();
}

function buildProductRow() {
  const createdAt = randomTimestampWithinLastYear();
  return {
    name: `${randomFrom(ADJECTIVES)} ${randomFrom(NOUNS)}`,
    category: randomFrom(CATEGORIES),
    price: randomPrice(),
    createdAt,
    // Most products are never updated after creation, so updated_at
    // starts equal to created_at — same default behavior a real system
    // would have.
    updatedAt: createdAt,
  };
}

// Builds a single multi-row INSERT statement for one batch.
// e.g. for 3 rows: INSERT INTO products (...) VALUES ($1,$2,$3,$4,$5), ($6,$7,$8,$9,$10), ...
function buildBatchInsertQuery(rows) {
  const valuesSql = [];
  const params = [];

  rows.forEach((row, rowIndex) => {
    const base = rowIndex * 5;
    valuesSql.push(`($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5})`);
    params.push(row.name, row.category, row.price, row.createdAt, row.updatedAt);
  });

  const sql = `
    INSERT INTO products (name, category, price, created_at, updated_at)
    VALUES ${valuesSql.join(', ')}
  `;

  return { sql, params };
}

async function seed() {
  console.log(`Seeding ${TOTAL_PRODUCTS} products in batches of ${BATCH_SIZE}...`);
  const startTime = Date.now();

  const totalBatches = TOTAL_PRODUCTS / BATCH_SIZE;

  for (let batchIndex = 0; batchIndex < totalBatches; batchIndex++) {
    const batchRows = Array.from({ length: BATCH_SIZE }, buildProductRow);
    const { sql, params } = buildBatchInsertQuery(batchRows);

    await pool.query(sql, params);

    if (batchIndex % 20 === 0) {
      console.log(`Inserted batch ${batchIndex + 1}/${totalBatches}`);
    }
  }

  const elapsedSeconds = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`Done. Inserted ${TOTAL_PRODUCTS} products in ${elapsedSeconds}s.`);

  await pool.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
