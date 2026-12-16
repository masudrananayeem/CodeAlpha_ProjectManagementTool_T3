// ---------- Modal helpers ----------
function openModal(html, wide) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="overlay"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
  $('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeModal(); });
}
function closeModal() {
  $('#modalRoot').innerHTML = '';
  document.body.classList.remove('modal-open');
  if (state.openTaskId) {
    state.openTaskId = null;
    if (getParams().has('task')) setParams({ task: '' }, false);
  }
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#overlay')) closeModal(); });
