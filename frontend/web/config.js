// =====================================================================
//  TaskFlow frontend config
//
//  Localhost e (backend er sathe ek server theke) chalale kichu bodlate hobe na.
//  Vercel e deploy korle nicher line e apnar Render backend URL dao, jemon:
//      window.TASKFLOW_API = 'https://taskflow-backend.onrender.com';
//  (shesh e '/' dio na)
// =====================================================================
window.TASKFLOW_API = '';

(function () {
  var api = String(window.TASKFLOW_API || '').replace(/\/+$/, '');
  window.TASKFLOW_API = api;
  var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);

  var bar = document.createElement('div');
  bar.setAttribute('style', 'position:fixed;left:0;right:0;top:0;z-index:9999;padding:9px 14px;font:600 13px/1.4 system-ui,sans-serif;text-align:center;color:#fff;display:none');
  document.body.appendChild(bar);
  function show(msg, color) { bar.textContent = msg; bar.style.background = color; bar.style.display = 'block'; }

  if (!api && !isLocal) {
    show('Backend URL set kora nai. config.js e window.TASKFLOW_API e Render URL dao, tarpor redeploy koro.', '#dc2626');
    return;
  }

  // Render free plan e server ghumay; page khulle-i jagiye dei, jate login korar age ready hoye jay
  var finished = false;
  var timer = setTimeout(function () {
    if (!finished) show('Server jagche (free hosting), 30-60 second lagte pare. Ektu opekkha koro...', '#d97706');
  }, 1500);
  fetch(api + '/api/health')
    .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
    .then(function () { finished = true; clearTimeout(timer); bar.style.display = 'none'; })
    .catch(function () {
      finished = true; clearTimeout(timer);
      show('Server e connect kora jachhe na. Backend URL ar CORS_ORIGIN check koro.', '#dc2626');
    });
})();
