// ---------- Modal helpers ----------
function openModal(html, wide) {
  $('#modalRoot').innerHTML = `<div class="overlay" id="overlay"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  $('#overlay').addEventListener('mousedown', (e) => { if (e.target.id === 'overlay') closeModal(); });
}
function closeModal() { $('#modalRoot').innerHTML = ''; state.openTaskId = null; }
