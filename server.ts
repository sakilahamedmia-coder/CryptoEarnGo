import type { Request, Response, NextFunction } from 'express';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createApiApp } from './server/apiApp.js';
import {
  syncApkFromDist,
  isApkOutOfDate,
  getApkSummary
} from './scripts/sync-apk.mjs';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

function ensureLatestApkSynced(rootDir = __dirname) {
  try {
    if (isApkOutOfDate(rootDir)) {
      syncApkFromDist({ rootDir });
    }
  } catch (err) {
    console.error('[APK Sync Warning]:', err);
  }
}

const app = createApiApp({
  ensureApkSynced: (rootDir) => ensureLatestApkSynced(rootDir),
  syncApk: (rootDir) => syncApkFromDist({ rootDir, quiet: false }),
  getApkSummary: (rootDir) => getApkSummary(rootDir)
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.resolve(distPath, 'index.html');
  const devIndexPath = path.resolve(__dirname, 'index.html');

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);

    // Explicit fallback for referral landing paths (/invite/:code, /r/:code, /ref/:code)
    app.get('*', async (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/downloads/') || req.path.startsWith('/uploads/')) {
        return next();
      }
      try {
        const rawHtml = fs.readFileSync(devIndexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });
  } else {
    app.use(express.static(distPath, { index: 'index.html' }));

    app.get(
      ['/', '/invite', '/invite/:code', '/r/:code', '/ref/:code', '/admin', '/admin/*', '*'],
      (req: Request, res: Response) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/downloads/') || req.path.startsWith('/uploads/')) {
          return res.status(404).json({ error: 'Endpoint not found' });
        }
        if (fs.existsSync(distIndexPath)) {
          return res.sendFile(distIndexPath);
        }
        return res.sendFile(devIndexPath);
      }
    );
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[CryptoEarnGo] Full-Stack Cloud Server running on http://0.0.0.0:${PORT}`);
    setTimeout(() => {
      ensureLatestApkSynced(__dirname);
    }, 500);
  });
}

startServer();
