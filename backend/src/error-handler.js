const { ValidationError } = require('./errors/ValidationError');

// Express recognizes this as error-handling middleware specifically
// because it takes 4 arguments (err, req, res, next). It must be
// registered last, after all routes, so errors thrown or passed via
// next(err) anywhere in the app end up here.
function errorHandler(err, req, res, next) {
  if (err instanceof ValidationError) {
    return res.status(err.statusCode).json({ success: false, error: err.message });
  }

  // Anything else is unexpected: a DB failure, a bug, a network hiccup.
  // We log the real error for ourselves but never expose its details
  // to the client — internal error messages can leak schema details,
  // file paths, or other information about how the system works.
  console.error('Unexpected error:', err);
  res.status(500).json({ success: false, error: 'Internal server error' });
}

module.exports = errorHandler;
