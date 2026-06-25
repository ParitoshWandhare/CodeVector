// A request-side error: the client sent something invalid (bad limit,
// malformed cursor, etc). We throw this from validation code and catch
// it centrally in the error middleware, which knows to return its
// message and status code directly to the client — unlike unexpected
// errors (DB failures, bugs), which get a generic message instead.
class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.statusCode = 400;
  }
}

module.exports = { ValidationError };
