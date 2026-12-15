const jwt = require('jsonwebtoken');
const db = require('../db');
const config = require('../config');
const { ApiError } = require('../utils');

const signToken = (user) => jwt.sign({ id: user.id }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES });

// Token verify kore DB theke user load kore (suspend/delete hole sathe sathe access bondho)
function userFromToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET);
  } catch (e) {
    throw new ApiError(401, 'Token invalid ba expired');
  }
  const user = db.prepare('SELECT id, name, email, role, is_active FROM users WHERE id = ?').get(payload.id);
  if (!user) throw new ApiError(401, 'User paoa jay nai');
  if (!user.is_active) throw new ApiError(401, 'Ei account suspend kora hoyeche');
  return user;
}

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Login korte hobe');
  req.user = userFromToken(token);
  next();
}

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') throw new ApiError(403, 'Shudhu admin ei kaj korte pare');
  next();
}

module.exports = { signToken, userFromToken, auth, adminOnly };
