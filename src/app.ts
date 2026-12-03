import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { authRouter } from './routes/auth';
import { boardRouter } from './routes/boards'; 
import { columnRouter } from './routes/columns'; // <-- Imported here
import { errorHandler } from './middleware/errorHandler';

export function createApp() {
  const app = express();
  
  // Security and parsing middleware
  app.use(helmet());
  app.use(cors({ origin: env.clientOrigin, credentials: true }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Rate limiting for auth routes to prevent brute force
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 20, // limit each IP to 20 requests per windowMs
    standardHeaders: true,
    legacyHeaders: false,
  });

  // Base health check route
  app.get('/health', (_req, res) => res.json({ ok: true }));

  // Mount the routers
  app.use('/auth', authLimiter, authRouter);
  app.use('/boards', boardRouter); 
  
  // <-- Added the column router here!
  app.use('/boards', columnRouter); 

  // Global error handler (must be the last app.use)
  app.use(errorHandler);
  
  return app;
}