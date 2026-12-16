// Backend API URL:
// - Leave empty ('') when running locally on the same Express server (http://localhost:3000)
// - When deploying frontend to Vercel & backend to Render, set this to your Render URL:
//   e.g. window.TASKFLOW_API = 'https://taskflow-backend.onrender.com';
window.TASKFLOW_API = window.TASKFLOW_API || '';
document.write('<script src="' + window.TASKFLOW_API + '/socket.io/socket.io.js"><\/script>');
