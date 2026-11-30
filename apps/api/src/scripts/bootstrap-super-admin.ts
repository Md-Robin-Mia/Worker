import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../config/db';
import { UserModel } from '../models/User';
import { UserRole } from '@newswork/shared';

async function bootstrapSuperAdmin(): Promise<void> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (process.env.ALLOW_SUPER_ADMIN_BOOTSTRAP !== 'true') {
    throw new Error('Set ALLOW_SUPER_ADMIN_BOOTSTRAP=true to explicitly enable this one-time operation.');
  }
  let mongoHost = '';
  try {
    mongoHost = mongoUri ? new URL(mongoUri).hostname.toLowerCase() : '';
  } catch {
    throw new Error('MONGODB_URI must be a valid remote MongoDB connection string.');
  }
  if (!mongoHost || ['localhost', '127.0.0.1', '::1'].includes(mongoHost)) {
    throw new Error('Set MONGODB_URI to the intended remote database before bootstrapping.');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('SUPER_ADMIN_EMAIL must be a valid email address.');
  }
  if (!password || password.length < 6 || password.trim() !== password) {
    throw new Error('SUPER_ADMIN_PASSWORD must be at least 6 characters and have no leading or trailing spaces.');
  }

  await connectDB();
  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const existingUser = await UserModel.findOne({ email });

    if (existingUser) {
      existingUser.passwordHash = passwordHash;
      existingUser.role = UserRole.SUPER_ADMIN;
      existingUser.active = true;
      await existingUser.save();
      console.log(`Super Admin account updated for ${email}.`);
    } else {
      await UserModel.create({
        name: 'Super Admin',
        email,
        passwordHash,
        role: UserRole.SUPER_ADMIN,
        active: true,
      });
      console.log(`Super Admin account created for ${email}.`);
    }
  } finally {
    await disconnectDB();
  }
}

bootstrapSuperAdmin().catch((error: unknown) => {
  let message = error instanceof Error ? error.message : String(error);
  const password = process.env.SUPER_ADMIN_PASSWORD;
  const mongoUri = process.env.MONGODB_URI;
  if (password) message = message.replaceAll(password, '[redacted]');
  if (mongoUri) message = message.replaceAll(mongoUri, '[redacted MongoDB URI]');
  console.error('Super Admin bootstrap failed:', message);
  process.exitCode = 1;
});
