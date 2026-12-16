// ---------- Shared List Helpers ----------
function toolbar(kind, placeholder) {
  return `<div class="toolbar"><input id="search" placeholder="${placeholder}" value="${esc(state.q[kind])}" /><button class="btn btn-light" id="searchBtn">Search</button></div>`;
}
function bindSearch(kind) {
  const go = () => { state.q[kind] = $('#search').value; state.page[kind] = 1; loadView(); };
  $('#searchBtn').onclick = go;
  $('#search').onkeydown = (e) => { if (e.key === 'Enter') go(); };
}
function pager(kind, d) {
  return `<div class="pager"><span>${d.total} total</span>
    <button class="btn btn-light btn-sm" id="prev" ${d.page <= 1 ? 'disabled' : ''}>&larr; Prev</button>
    <span>Page ${d.page} of ${d.pages}</span>
    <button class="btn btn-light btn-sm" id="next" ${d.page >= d.pages ? 'disabled' : ''}>Next &rarr;</button></div>`;
}
function bindPager(kind, d) {
  $('#prev').onclick = () => { state.page[kind] = d.page - 1; loadView(); };
  $('#next').onclick = () => { state.page[kind] = d.page + 1; loadView(); };
}
