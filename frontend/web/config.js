// Backend API base URL. Leave empty when served from the same Express server.
// Set to your backend origin (e.g. 'https://api.example.com') if hosted separately.
window.TASKFLOW_API = window.TASKFLOW_API || '';
document.write('<script src="' + window.TASKFLOW_API + '/socket.io/socket.io.js"><\/script>');
