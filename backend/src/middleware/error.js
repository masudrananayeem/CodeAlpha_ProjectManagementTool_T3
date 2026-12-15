const config = require('../config');

const notFoundApi = (req, res) => res.status(404).json({ error: 'Route paoa jay nai' });

// JSON error handler - kokhono HTML ba stack trace leak kore na
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  let status = err.status || err.statusCode || 500;
  if (err.type === 'entity.parse.failed') status = 400;
  if (err.type === 'entity.too.large') status = 413;
  if (status >= 500) {
    if (!config.isTest) console.error(err);
    return res.status(status).json({ error: 'Server e somossa hoyeche' });
  }
  const message =
    err.type === 'entity.parse.failed' ? 'Request body valid JSON noy'
    : err.type === 'entity.too.large' ? 'Request onek boro'
    : err.message;
  res.status(status).json({ error: message });
}

module.exports = { notFoundApi, errorHandler };
