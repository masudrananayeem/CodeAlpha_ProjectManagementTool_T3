const path = require('path');
const fs = require('fs');

// backend/.env thakle load kore (Node 20.12+); na thakle environment variable e cholbe
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(envFile); } catch (e) { /* ignore bad .env */ }
}

const env = process.env;
const NODE_ENV = env.NODE_ENV || 'development';

if (NODE_ENV === 'production' && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET set kora nai. Production e eta obossoi dorkar.');
}

module.exports = {
  NODE_ENV,
  isProd: NODE_ENV === 'production',
  isTest: NODE_ENV === 'test',
  PORT: env.PORT !== undefined ? Number(env.PORT) : 3000,
  JWT_SECRET: env.JWT_SECRET || 'dev-only-secret-change-me',
  JWT_EXPIRES: env.JWT_EXPIRES || '7d',
  CORS_ORIGIN: env.CORS_ORIGIN ? env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean) : null,
  DB_FILE: env.DB_FILE || path.join(__dirname, '..', 'data', 'data.sqlite'),
  ADMIN_EMAIL: (env.ADMIN_EMAIL || 'admin@taskflow.local').toLowerCase(),
  ADMIN_PASSWORD: env.ADMIN_PASSWORD || 'Admin@123',
  FRONTEND_DIR: path.join(__dirname, '..', '..', 'frontend'),
  STATUSES: ['todo', 'inprogress', 'review', 'done'],
  PRIORITIES: ['low', 'medium', 'high'],
  ROLES: ['user', 'admin'],
};
