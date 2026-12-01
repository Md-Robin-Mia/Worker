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

const app = express();

// Trust reverse proxy headers on hosted platforms (Render, Cloudflare, Nginx)
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// Cross-origin resource sharing - dynamically allow localhost / 127.0.0.1 and configured client
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, or same-origin)
      if (!origin) return callback(null, true);
      // Allow any localhost, 127.0.0.1, or local IP origin in dev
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
    allowedHeaders: ['Content-Type', 'Authorization'],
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
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'NewsWork Manager API',
  });
});

// Mount modular API routes under /api (and / as fallback when NEXT_PUBLIC_API_URL omits /api)
app.use('/api', apiRoutes);
app.use('/', apiRoutes);

// Global Error Handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('[Unhandled Error]', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// Start Server and Connect Database
export async function startServer() {
  try {
    await connectDB();

    // Auto-seed initial demo accounts and data if database is empty
    const userCount = await UserModel.countDocuments();
    if (userCount === 0) {
      console.log('[Server] Database is empty. Auto-seeding initial users, newspapers, facebook pages, targets and submissions...');
      await seedDatabase();
    } else {
      console.log(`[Server] Database contains ${userCount} existing users.`);
    }

    const server = app.listen(ENV.PORT, () => {
      console.log(`===============================================`);
      console.log(`NewsWork Manager API is running on port ${ENV.PORT}`);
      console.log(`Environment: ${ENV.NODE_ENV}`);
      console.log(`Timezone: ${ENV.TIMEZONE}`);
      console.log(`===============================================`);
    });
    return server;
  } catch (err: any) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  startServer();
}

export default app;
