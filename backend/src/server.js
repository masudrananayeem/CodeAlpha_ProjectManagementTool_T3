const http = require('http');
const config = require('./config');
const { connectDB, mongoose } = require('./db');
const app = require('./app');
const realtime = require('./realtime');

const server = http.createServer(app);
const io = realtime.init(server);

async function start() {
  await connectDB();
  server.listen(config.PORT, () => {
    console.log('TaskFlow server is running:');
    console.log(`  API / Web   -> http://localhost:${config.PORT}`);
    console.log(`  Admin Panel -> http://localhost:${config.PORT}/admin`);
  });

  const shutdown = async () => {
    console.log('\nShutting down TaskFlow server...');
    io.close();
    server.close(async () => {
      try { await mongoose.disconnect(); } catch (_) { /* ignore */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, server, io, connectDB };
