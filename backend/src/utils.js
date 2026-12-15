class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isStr = (v) => typeof v === 'string';
const isDate = (v) => isStr(v) && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(new Date(v));

// positive integer id (route param / body value) ba null
const toId = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// route param theke id nao, valid na hole 404
const paramId = (v, what = 'Item') => {
  const id = toId(v);
  if (!id) throw new ApiError(404, `${what} paoa jay nai`);
  return id;
};

// optional text field validate kore: undefined => undefined, string => trimmed, onno kichu => 400
function textField(value, label, { max, required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new ApiError(400, `${label} dorkar`);
    return value === null ? '' : undefined;
  }
  if (!isStr(value)) throw new ApiError(400, `${label} text hote hobe`);
  const v = value.trim();
  if (required && !v) throw new ApiError(400, `${label} dorkar`);
  if (max && v.length > max) throw new ApiError(400, `${label} maximum ${max} character hote pare`);
  return v;
}

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

const pageParams = (q, defLimit = 20) => {
  const limit = Math.min(100, Math.max(1, parseInt(q.limit, 10) || defLimit));
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  return { limit, page, offset: (page - 1) * limit };
};

const likeTerm = (q) => `%${String(q || '').trim().replace(/[%_\\]/g, (c) => '\\' + c)}%`;

module.exports = { ApiError, isStr, isDate, toId, paramId, textField, publicUser, pageParams, likeTerm };
