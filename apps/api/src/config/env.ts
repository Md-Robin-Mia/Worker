import dotenv from 'dotenv';
import path from 'path';

// Load from apps/api/.env or root .env
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

export const ENV = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 5000,
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/newswork',
  JWT_SECRET: process.env.JWT_SECRET || 'newswork-super-secret-jwt-key-2026-production',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  COOKIE_NAME: 'newswork_token',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
  TIMEZONE: 'Asia/Dhaka',
};
