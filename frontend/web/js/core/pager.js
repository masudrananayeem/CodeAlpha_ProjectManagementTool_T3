// ---------- Reusable pagination bar ----------
// renderPager(el, { page, pages, total, limit }, { noun, limits, onPage(n), onLimit(n) })
function pagerItems(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = [...new Set([1, 2, page - 1, page, page + 1, pages - 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  keep.forEach((n, i) => { if (i && n - keep[i - 1] > 1) out.push('...'); out.push(n); });
  return out;
}
function renderPager(el, meta, opts = {}) {
  if (!el) return;
  const { page, pages, total, limit } = meta;
  const limits = opts.limits || [10, 20, 50];
  if (!total) { el.innerHTML = ''; return; }
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const btn = (label, p, extra = '', disabled = false) =>
    `<button type="button" class="pg-btn ${extra}" data-p="${p}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  el.innerHTML = `<div class="pager">
    <div class="pager-info">Showing <b>${from}&ndash;${to}</b> of <b>${total}</b> ${esc(opts.noun || 'items')}</div>
    ${pages > 1 ? `<div class="pager-nav" role="navigation" aria-label="Pagination">
      ${btn('&larr;<span class="pg-txt"> Prev</span>', page - 1, 'pg-edge', page <= 1)}
      ${pagerItems(page, pages).map((n) => n === '...' ? '<span class="pg-gap">&hellip;</span>' : btn(n, n, n === page ? 'active' : '')).join('')}
      ${btn('<span class="pg-txt">Next </span>&rarr;', page + 1, 'pg-edge', page >= pages)}
    </div>` : '<div></div>'}
    ${total > limits[0] ? `<label class="pager-size">Per page
      <select>${limits.map((l) => `<option value="${l}" ${l === limit ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : '<div></div>'}
  </div>`;
  $$('.pg-btn', el).forEach((b) => { b.onclick = () => { if (!b.disabled && opts.onPage) opts.onPage(Number(b.dataset.p)); }; });
  const sel = $('.pager-size select', el);
  if (sel) sel.onchange = () => opts.onLimit && opts.onLimit(Number(sel.value));
}
