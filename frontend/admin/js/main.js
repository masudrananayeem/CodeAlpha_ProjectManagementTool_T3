// ---------- Start ----------
function render() {
  if (!state.token || !state.user || state.user.role !== 'admin') return renderLogin();
  renderShell(); loadView();
}
render();

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#ov')) $('#modalRoot').innerHTML = ''; });
