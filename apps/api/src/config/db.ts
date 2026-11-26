import mongoose from 'mongoose';
import { ENV } from './env';

let mongoMemoryServerInstance: any = null;

export async function connectDB(): Promise<typeof mongoose> {
  // If already connected
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }

  const isCustomUri =
    ENV.MONGODB_URI &&
    !ENV.MONGODB_URI.includes('127.0.0.1:27017') &&
    !ENV.MONGODB_URI.includes('localhost:27017');

  const maskedUri = ENV.MONGODB_URI.replace(/:([^:@]+)@/, ':****@');

  // Try the configured Real MongoDB URI
  try {
    const conn = await mongoose.connect(ENV.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[Database] Connected successfully to Real MongoDB: ${maskedUri}`);
    return conn;
  } catch (err: any) {
    if (isCustomUri || ENV.NODE_ENV === 'production') {
      console.error(`[Database] Failed to connect to Real MongoDB at ${maskedUri}: ${err.message}`);
      throw err;
    }

    console.warn(`[Database] Could not connect to local MongoDB at 127.0.0.1:27017 (${err.message}).`);

    // In local development with no custom URI, fall back to mongodb-memory-server
    if (ENV.NODE_ENV !== 'production') {
      try {
        console.log('[Database] Starting in-memory MongoDB fallback server...');
        const { MongoMemoryServer } = await import('mongodb-memory-server');
        mongoMemoryServerInstance = await MongoMemoryServer.create();
        const memUri = mongoMemoryServerInstance.getUri();
        const conn = await mongoose.connect(memUri);
        console.log(`[Database] Connected to In-Memory MongoDB at: ${memUri}`);
        return conn;
      } catch (memErr: any) {
        console.error('[Database] In-memory MongoDB failed to start:', memErr.message);
        throw err;
      }
    }
    throw err;
  }
}

export async function disconnectDB(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoMemoryServerInstance) {
    await mongoMemoryServerInstance.stop();
  }
}
