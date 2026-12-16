const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { User } = require('./models');

let connected = false;

async function connectDB() {
  if (connected) return;
  await mongoose.connect(config.MONGODB_URI);
  connected = true;
  if (!config.isTest) {
    console.log('Connected to MongoDB');
  }
  await seedAdmin();
}

async function seedAdmin() {
  const hasAdmin = await User.exists({ role: 'admin' });
  if (hasAdmin) return;
  const existing = await User.findOne({ email: config.ADMIN_EMAIL });
  if (existing) {
    existing.role = 'admin';
    await existing.save();
  } else {
    await User.create({
      name: 'Admin',
      email: config.ADMIN_EMAIL,
      password_hash: bcrypt.hashSync(config.ADMIN_PASSWORD, 10),
      role: 'admin',
      is_active: true,
    });
    if (!config.isTest) {
      console.log(`Default admin created: ${config.ADMIN_EMAIL} / ${config.ADMIN_PASSWORD}`);
    }
  }
}

module.exports = { connectDB, mongoose };
