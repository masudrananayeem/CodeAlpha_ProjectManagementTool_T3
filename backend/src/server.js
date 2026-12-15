const http = require('http');
const config = require('./config');
const app = require('./app');
const realtime = require('./realtime');

const server = http.createServer(app);
const io = realtime.init(server);

if (require.main === module) {
  server.listen(config.PORT, () => {
    console.log('TaskFlow server is running:');
    console.log(`  Web App     -> http://localhost:${config.PORT}`);
    console.log(`  Admin Panel -> http://localhost:${config.PORT}/admin`);
  });

  const shutdown = () => {
    console.log('\nShutting down TaskFlow server...');
    io.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { app, server, io };
