import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { getDb } from './server/db.ts';
import { registerClinicalRoutes } from './server/routes-clinical.ts';
import { registerCoreRoutes } from './server/routes-core.ts';
import { registerMessageRoutes } from './server/routes-messages.ts';
import { registerOpsRoutes } from './server/routes-ops.ts';
import { attachWebSocketServer } from './server/ws.ts';

async function bootstrap() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });
  app.use(express.json({ limit: '8mb' }));

  // Initialize local SQLite database & seed defaults
  getDb();

  // Register REST API routes
  registerCoreRoutes(app);
  registerClinicalRoutes(app);
  registerOpsRoutes(app);
  registerMessageRoutes(app);

  // Unknown API route handler
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[PakSoft API Error]', err.message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  const server = http.createServer(app);
  attachWebSocketServer(server);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(port, '0.0.0.0', () => {
    const ips: string[] = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const iface of list || []) {
        if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
      }
    }
    console.log(`PakSoft Advanced Clinic Management System running on http://localhost:${port}`);
    if (ips.length > 0) {
      console.log(`Local Wi-Fi / LAN access (Android & other PCs): http://${ips[0]}:${port}`);
      console.log(`TV/LED Token Display Screen: http://${ips[0]}:${port}/display`);
    }
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start PakSoft server:', err);
  process.exit(1);
});
