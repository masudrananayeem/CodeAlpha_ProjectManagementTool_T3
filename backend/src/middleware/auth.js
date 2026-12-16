const jwt = require('jsonwebtoken');
const config = require('../config');
const { User } = require('../models');
const { ApiError, asyncH } = require('../utils');

const signToken = (user) =>
  jwt.sign({ id: String(user._id || user.id) }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRES });

async function userFromToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET);
  } catch (e) {
    throw new ApiError(401, 'Invalid or expired session token');
  }
  const user = await User.findById(payload.id).select('name email role is_active created_at').lean();
  if (!user) throw new ApiError(401, 'User account not found');
  if (!user.is_active) throw new ApiError(401, 'Your account has been suspended');
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    is_active: user.is_active ? 1 : 0,
    created_at: user.created_at,
  };
}

const auth = asyncH(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'Authentication required');
  req.user = await userFromToken(token);
  next();
});

function adminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') throw new ApiError(403, 'Administrator privileges required');
  next();
}

module.exports = { signToken, userFromToken, auth, adminOnly };
