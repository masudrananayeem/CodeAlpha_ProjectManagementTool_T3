const mongoose = require('mongoose');

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const isStr = (v) => typeof v === 'string';
const isDate = (v) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v));
const isHexColor = (v) => isStr(v) && /^#[0-9a-fA-F]{6}$/.test(v.trim());

const toId = (v) => {
  if (!v) return null;
  const s = String(v).trim();
  return mongoose.Types.ObjectId.isValid(s) && String(new mongoose.Types.ObjectId(s)) === s ? s : null;
};

const paramId = (v, what = 'Item') => {
  const id = toId(v);
  if (!id) throw new ApiError(404, `${what} not found`);
  return id;
};

function textField(value, label, { max, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ApiError(400, `${label} is required`);
    return value === null ? '' : undefined;
  }
  if (!isStr(value)) throw new ApiError(400, `${label} must be a string`);
  const v = value.trim();
  if (required && !v) throw new ApiError(400, `${label} is required`);
  if (max && v.length > max) throw new ApiError(400, `${label} cannot exceed ${max} characters`);
  return v;
}

function normalizeTags(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === '') return '';
  const list = Array.isArray(raw) ? raw : isStr(raw) ? raw.split(',') : null;
  if (!list) throw new ApiError(400, 'Tags must be a comma-separated string or array');
  const cleaned = [...new Set(
    list
      .map((t) => String(t || '').trim().replace(/^#/, '').slice(0, 24))
      .filter(Boolean)
  )].slice(0, 8);
  return cleaned.join(',');
}

const publicUser = (u) => ({
  id: String(u._id || u.id),
  name: u.name,
  email: u.email,
  role: u.role,
  is_active: u.is_active === false ? 0 : 1,
  created_at: u.created_at,
});

// Reads ?page=&limit= (safe defaults, limit capped at 100)
const pageParams = (q, defLimit = 20) => {
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || defLimit));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  return { limit, page, offset: (page - 1) * limit };
};

// Count aaga niye page clamp kore (page > last page hole last page dei), tarpor offset dei
const pageMeta = (total, page, limit) => {
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  return { total, page: p, pages, limit, offset: (p - 1) * limit };
};

const pickEnum = (v, allowed, fallback = '') => (allowed.includes(v) ? v : fallback);

const escapeRegex = (q) => String(q || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

module.exports = {
  ApiError,
  asyncH,
  isStr,
  isDate,
  isHexColor,
  toId,
  paramId,
  textField,
  normalizeTags,
  publicUser,
  pageParams,
  pageMeta,
  pickEnum,
  escapeRegex,
};
