import mongoose from 'mongoose';
import { ENV } from './env';

mongoose.set('bufferCommands', false);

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
      serverSelectionTimeoutMS: 1500,
    });
    console.log(`[Database] Connected successfully to Real MongoDB: ${maskedUri}`);
    return conn;
  } catch (err: any) {
    console.warn(`[Database] MongoDB not connected at ${maskedUri} (${err.message}).`);

    // Only spin up mongodb-memory-server when explicitly opted in
    if (!isCustomUri && ENV.NODE_ENV !== 'production' && process.env.USE_MEMORY_DB === 'true') {
      try {
        console.log('[Database] Starting in-memory MongoDB fallback server...');
        const { MongoMemoryServer } = await import('mongodb-memory-server');
        mongoMemoryServerInstance = await MongoMemoryServer.create();
        const memUri = mongoMemoryServerInstance.getUri();
        const conn = await mongoose.connect(memUri);
        console.log(`[Database] Connected to In-Memory MongoDB at: ${memUri}`);
        return conn;
      } catch (memErr: any) {
        console.warn('[Database] In-memory MongoDB failed to start:', memErr.message);
      }
    }

    console.warn('[Database] Running in offline fallback mode — configure MONGODB_URI to enable persistence.');
    return mongoose;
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
