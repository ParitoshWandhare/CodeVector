const { ValidationError } = require('./errors/ValidationError');

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
// Capping limit stops a client from requesting an absurd page size
// (e.g. ?limit=200000) and forcing the DB to do a huge amount of work
// in one request.

function encodeCursor(row) {
  const payload = JSON.stringify({ updatedAt: row.updated_at, id: row.id });
  return Buffer.from(payload, 'utf-8').toString('base64');
}

function decodeCursor(cursor) {
  try {
    const json = Buffer.from(cursor, 'base64').toString('utf-8');
    const parsed = JSON.parse(json);
    if (!parsed.updatedAt || !parsed.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseLimit(rawLimit) {
  if (rawLimit === undefined) return DEFAULT_LIMIT;

  const parsed = Number(rawLimit);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_LIMIT) {
    throw new ValidationError(`limit must be an integer between 1 and ${MAX_LIMIT}`);
  }
  return parsed;
}

function parseCursor(rawCursor) {
  if (rawCursor === undefined) return null;

  const decoded = decodeCursor(rawCursor);
  if (!decoded) {
    throw new ValidationError('cursor is invalid or malformed');
  }
  return decoded;
}

function parseCategory(rawCategory) {
  if (rawCategory === undefined) return null;

  if (typeof rawCategory !== 'string' || rawCategory.trim().length === 0) {
    throw new ValidationError('category must be a non-empty string');
  }
  return rawCategory;
}

module.exports = {
  parseLimit,
  parseCursor,
  parseCategory,
  encodeCursor,
};
