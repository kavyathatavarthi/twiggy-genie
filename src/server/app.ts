import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { config } from './config.js';
import { authRouter } from './routes/authRoutes.js';
import { commerceRouter } from './routes/commerceRoutes.js';
import { agentRouter } from './routes/agentRoutes.js';
import { groupOrderRouter } from './routes/groupOrderRoutes.js';
import { mcpRouter } from './mcp/mcpRouter.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createRateLimiter } from './middleware/rateLimit.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);

  // CORS: allow same-origin, configured origins, or wildcard safely (never 500 static assets)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    let isSameOrigin = false;
    if (origin && host) {
      try {
        isSameOrigin = new URL(origin).host === host;
      } catch {
        isSameOrigin = false;
      }
    }
    const allowOrigin =
      !origin ||
      isSameOrigin ||
      config.nodeEnv !== 'production' ||
      config.corsOrigins.includes('*') ||
      config.corsOrigins.includes(origin);

    if (!allowOrigin) {
      return next();
    }
    cors({
      origin: true,
      credentials: true,
    })(req, res, next);
  });

  app.use(express.json({ limit: '1mb' }));

  // Basic security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      timestamp: new Date().toISOString(),
      mcpEndpoint: '/mcp',
    });
  });

  // Rate limiting on API & MCP routes
  app.use('/api', createRateLimiter({ windowMs: 60_000, max: 300 }));
  app.use('/mcp', createRateLimiter({ windowMs: 60_000, max: 300 }));

  // Genuine MCP Server (Streamable HTTP) at /mcp
  app.use('/mcp', mcpRouter);

  // REST APIs
  app.use('/api', authRouter);
  app.use('/api', commerceRouter);
  app.use('/api/group-orders', groupOrderRouter);
  app.use('/api/agent', agentRouter);

  // Serve built React frontend in production if present
  const webDist = path.resolve(process.cwd(), 'dist/web');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/mcp')) return next();
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

