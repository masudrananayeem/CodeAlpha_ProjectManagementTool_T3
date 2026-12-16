// ---------- Router ----------
function render() {
  state.seq++;
  const hash = location.hash || '#/';
  const loggedIn = !!state.token && !!state.user;
  $('#topbar').classList.toggle('hidden', !loggedIn);
  closeModal();
  if (!loggedIn) {
    if (hash.startsWith('#/register')) return renderAuth('register');
    return renderAuth('login');
  }
  $('#userName').textContent = state.user.name;
  $('#userAvatar').textContent = initials(state.user.name);
  $('#adminLink').classList.toggle('hidden', state.user.role !== 'admin');

  document.querySelectorAll('.nav-item').forEach((el) => {
    const target = el.dataset.nav;
    el.classList.toggle('active', (target === 'my-tasks' && hash.startsWith('#/my-tasks')) || (target === 'projects' && !hash.startsWith('#/my-tasks')));
  });

  connectSocket();
  loadNotifs();
  updateMyTasksCount();

  if (hash.startsWith('#/my-tasks')) {
    if (state.socket && state.project) state.socket.emit('project:leave', state.project.project.id);
    state.project = null;
    return renderMyTasks();
  }
  const m = hash.match(/^#\/project\/([^/?#]+)/);
  if (m) return renderProject(m[1]);
  if (state.socket && state.project) state.socket.emit('project:leave', state.project.project.id);
  state.project = null;
  if (hash.startsWith('#/login') || hash.startsWith('#/register') || hash === '#/' || hash === '') location.hash = '#/projects';
  return renderProjects();
}
window.addEventListener('hashchange', render);
render();

document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#overlay')) closeModal(); });
