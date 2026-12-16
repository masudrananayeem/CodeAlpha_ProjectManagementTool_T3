const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('./config');
const { User } = require('./models');

let connected = false;

async function connectDB() {
  if (connected) return;
  try {
    await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  } catch (err) {
    throw new Error(
      `MongoDB connect hoy nai (${err.message}). MONGODB_URI thik ache ar Atlas Network Access e 0.0.0.0/0 allow kora ache kina check koro.`
    );
  }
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
      if (config.isProd) {
        console.log(`Admin account created: ${config.ADMIN_EMAIL}`);
        if (config.ADMIN_PASSWORD_GENERATED) {
          console.log(`ADMIN_PASSWORD was not set, generated one-time password: ${config.ADMIN_PASSWORD}  (login & change it)`);
        }
      } else {
        console.log(`Default admin created: ${config.ADMIN_EMAIL} / ${config.ADMIN_PASSWORD}`);
      }
    }
  }
}

module.exports = { connectDB, mongoose };
