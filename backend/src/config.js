const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = process.env;
const NODE_ENV = env.NODE_ENV || 'development';

if (NODE_ENV === 'production' && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production.');
}

const parseOrigins = (raw) => {
  if (!raw) return null;
  const list = raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? list : null;
};

module.exports = {
  NODE_ENV,
  isProd: NODE_ENV === 'production',
  isTest: NODE_ENV === 'test',
  PORT: env.PORT !== undefined ? Number(env.PORT) : 3000,
  MONGODB_URI: env.MONGODB_URI || 'mongodb://127.0.0.1:27017/taskflow',
  JWT_SECRET: env.JWT_SECRET || 'dev-only-secret-change-me-in-production',
  JWT_EXPIRES: env.JWT_EXPIRES || '7d',
  CORS_ORIGIN: parseOrigins(env.CORS_ORIGIN),
  ADMIN_EMAIL: (env.ADMIN_EMAIL || 'admin@taskflow.local').toLowerCase(),
  ADMIN_PASSWORD: env.ADMIN_PASSWORD || 'Admin@123',
  FRONTEND_DIR: path.join(__dirname, '..', '..', 'frontend'),
  STATUSES: ['todo', 'inprogress', 'review', 'done'],
  PRIORITIES: ['low', 'medium', 'high'],
  ROLES: ['user', 'admin'],
};
