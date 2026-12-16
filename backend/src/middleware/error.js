const config = require('../config');

const notFoundApi = (req, res) => res.status(404).json({ error: 'API endpoint not found' });

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  if (err.type === 'entity.parse.failed') status = 400;
  if (err.type === 'entity.too.large') status = 413;
  if (err.name === 'CastError') status = 404;
  if (status >= 500) {
    if (!config.isTest) console.error(err);
    return res.status(status).json({ error: 'Internal server error' });
  }
  const message =
    err.type === 'entity.parse.failed' ? 'Invalid JSON request payload'
    : err.type === 'entity.too.large' ? 'Request payload too large'
    : err.name === 'CastError' ? 'Resource not found'
    : err.message;
  res.status(status).json({ error: message });
}

module.exports = { notFoundApi, errorHandler };
