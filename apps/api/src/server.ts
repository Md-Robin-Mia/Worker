import mongoose from 'mongoose';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { ENV } from './config/env';
import { connectDB } from './config/db';
import { UserModel } from './models/User';
import { seedDatabase } from './seed';
import apiRoutes from './routes';
import { blockDeleteRequests } from './middleware/block-delete-requests';
import { ensureDefaultDailyTargetsForDate, getDhakaDateString } from './services/target.service';
import { scheduleRetentionCleanup } from './services/retention.service';

const app = express();

// Trust reverse proxy headers on hosted platforms (Render, Cloudflare, Nginx)
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// Cross-origin resource sharing - dynamically allow localhost / 127.0.0.1 and configured client
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        origin.includes('localhost') ||
        origin.includes('127.0.0.1') ||
        origin.includes('165.101.215.220') ||
        origin === ENV.CLIENT_URL
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-meta-offset',
      'x-meta-targets',
      'x-upload-id',
      'x-upload-field',
      'x-chunk-index',
      'x-total-chunks',
      'x-file-name',
      'x-file-mime',
      'x-file-size',
    ],
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use(blockDeleteRequests);

// Auth rate limiter
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: { success: false, message: 'Too many login attempts, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(['/api/auth/login', '/auth/login'], authLimiter);

// Health check endpoint
app.get(['/health', '/api/health'], (req, res) => {
  res.json({
    status: 'ok',
    dbConnected: mongoose.connection.readyState === 1,
    timestamp: new Date().toISOString(),
    service: 'NewsWork Manager API',
  });
});

// Mount modular API routes under /api (and / as fallback when NEXT_PUBLIC_API_URL omits /api)
app.use('/api', apiRoutes);
app.use('/', apiRoutes);

// Mongoose / MongoDB offline fallback middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (
    err?.name === 'MongooseError' ||
    err?.name === 'MongoNetworkError' ||
    err?.message?.includes('buffering timed out') ||
    err?.message?.includes('Client must be connected')
  ) {
    console.warn('[AI Studio] Database offline — returning mock empty response');
    if (req.method === 'GET') {
      return res.json(req.path.endsWith('s') || req.path.endsWith('s/') ? [] : {});
    }
    return res.status(503).json({ success: false, error: 'Service temporarily unavailable (database offline)' });
  }
  next(err);
});

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Unhandled Error]', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

let initPromise: Promise<void> | null = null;
let midnightTimer: ReturnType<typeof setTimeout> | null = null;

function getMsUntilNextDhakaMidnight(): number {
  const now = new Date();
  const todayDhaka = getDhakaDateString(now);
  const [year, month, day] = todayDhaka.split('-').map(Number);
  // Next day 00:00:05 Asia/Dhaka = (day + 1) at (18:00:05 - 24h) UTC = day at 18:00:05 UTC
  const nextMidnightUtc = Date.UTC(year, month - 1, day, 18, 0, 5, 0);
  const delta = nextMidnightUtc - now.getTime();
  return delta > 0 ? delta : delta + 24 * 60 * 60 * 1000;
}

function scheduleMidnightDefaultTargets(): void {
  if (midnightTimer) clearTimeout(midnightTimer);
  const delay = getMsUntilNextDhakaMidnight();
  midnightTimer = setTimeout(async () => {
    try {
      if (mongoose.connection.readyState === 1) {
        await ensureDefaultDailyTargetsForDate(getDhakaDateString());
      }
    } catch (err) {
      console.warn('[Scheduler] Midnight default target assignment failed:', err);
    } finally {
      scheduleMidnightDefaultTargets();
    }
  }, delay);
  midnightTimer.unref?.();
}

export async function ensureInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      await connectDB();
      if (mongoose.connection.readyState === 1) {
        const userCount = await UserModel.countDocuments();
        if (userCount === 0) {
          console.log('[Server] Database is empty. Auto-seeding initial users, newspapers, facebook pages, targets and submissions...');
          await seedDatabase();
        } else {
          console.log(`[Server] Database contains ${userCount} existing users.`);
        }
        await ensureDefaultDailyTargetsForDate(getDhakaDateString());
        scheduleMidnightDefaultTargets();
        scheduleRetentionCleanup();
      }
    } catch (err: any) {
      console.warn('[Server] Database initialization skipped:', err.message);
    }
  })();
  return initPromise;
}

// Start Server and Connect Database
export async function startServer() {
  await ensureInitialized();

  const server = app.listen(ENV.PORT, '0.0.0.0', () => {
    console.log(`===============================================`);
    console.log(`NewsWork Manager API is running on port ${ENV.PORT}`);
    console.log(`Environment: ${ENV.NODE_ENV}`);
    console.log(`Timezone: ${ENV.TIMEZONE}`);
    console.log(`===============================================`);
  });
  return server;
}

if (require.main === module && process.env.NODE_ENV !== 'test') {
  startServer();
}

export { app };
export default app;
