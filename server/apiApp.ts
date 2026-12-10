import express, { Express, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { db, UPLOADS_DIR, IS_SERVERLESS_MEDIA_ENV } from '../data/db.js';
import {
  getPublicAppBaseUrl,
  isNonPublicOrigin,
  resolveAbsoluteApkUrl,
  normalizeReferralCodeInput
} from '../src/utils/publicUrl.js';
import {
  dispatchTransactionNotification,
  getNotificationProviderStatus
} from './notifications.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '..');

export interface ApiAppHooks {
  ensureApkSynced?: (rootDir: string) => void;
  syncApk?: (rootDir: string) => any;
  getApkSummary?: (rootDir: string) => any;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getServerPublicBaseUrl(req?: Request): string {
  if (req) {
    const forwardedHost = String(req.headers['x-forwarded-host'] || '');
    const rawHost = (forwardedHost.split(',')[0] || req.get('host') || '').trim();
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '');
    const rawProto = (forwardedProto.split(',')[0] || req.protocol || 'https').trim();
    if (rawHost && !isNonPublicOrigin(rawHost)) {
      const proto = rawHost.includes('.run.app') ? 'https' : rawProto;
      return `${proto}://${rawHost}`.replace(/\/+$/, '');
    }
  }
  return getPublicAppBaseUrl();
}

function extractAdminToken(req: Request): string {
  const headerToken = req.headers['x-admin-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractAdminToken(req);
  if (!token || !db.verifyAdminToken(token)) {
    return res.status(401).json({ error: 'Unauthorized: Valid admin authentication required' });
  }
  const boundUserId = db.getAdminTokenOwner(token);
  const headerUserId = typeof req.headers['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
  const effectiveUserId = boundUserId || headerUserId;
  const owner = effectiveUserId ? db.getUserById(effectiveUserId) : undefined;
  if (!owner || !owner.isVerified || owner.status !== 'active') {
    return res.status(403).json({
      error: 'Only verified accounts can access the Admin Panel.'
    });
  }
  next();
}

function verifyPushWebhookSecret(req: Request): boolean {
  const configuredSecret = process.env.PUSH_WEBHOOK_SECRET || '';
  if (!configuredSecret) {
    return true;
  }

  const headerSecret =
    typeof req.headers['x-webhook-secret'] === 'string'
      ? req.headers['x-webhook-secret'].trim()
      : '';
  const authHeader =
    typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ')
      ? req.headers.authorization.slice(7).trim()
      : '';
  const provided = headerSecret || authHeader;
  if (!provided) return false;

  const expectedDigest = crypto.createHash('sha256').update(configuredSecret).digest();
  const providedDigest = crypto.createHash('sha256').update(provided).digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
}

function resolveSellerCallerId(req: Request, explicitId?: unknown): string {
  const headerId = typeof req.headers['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
  const bodyOrParamId = typeof explicitId === 'string' ? explicitId.trim() : '';
  if (headerId && bodyOrParamId && headerId !== bodyOrParamId) {
    throw new Error('Unauthorized: Seller identity mismatch.');
  }
  const effectiveId = bodyOrParamId || headerId;
  if (!effectiveId) {
    throw new Error('Authentication required.');
  }
  return effectiveId;
}

export function createApiApp(hooks: ApiAppHooks = {}): Express {
  const app = express();
  app.set('trust proxy', true);

  // Automatically dispatch real-time Push Notification after successful deposits and withdrawals
  db.onSuccessfulTransaction(async (tx, user) => {
    try {
      const log = await dispatchTransactionNotification(tx, user);
      if (log) {
        db.addNotificationLog(log);
      }
    } catch (err) {
      console.error('[Transaction Notification Error]:', err);
    }
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // CORS support for mobile/Capacitor and web API requests (never pair credentials with wildcard)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (reqOrigin && reqOrigin !== 'null') {
      res.setHeader('Access-Control-Allow-Origin', reqOrigin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, x-admin-token, x-user-id, x-user-session, x-webhook-secret, x-file-name, x-file-mime'
    );
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Ensure cloud DB hydration before handling API routes & flush writes atomically in serverless/cloud mode
  app.use('/api', async (req: Request, res: Response, next: NextFunction) => {
    if (req.path !== '/events') {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      try {
        await db.ensureHydrated();
      } catch (err) {
        console.error('[API Hydration Middleware Warning]:', err);
      }
      const userSessionHeader = req.headers['x-user-session'];
      if (typeof userSessionHeader === 'string' && userSessionHeader.trim()) {
        try {
          db.ensureUserFromSessionToken(userSessionHeader.trim());
        } catch {
          // ignore malformed optional user session header
        }
      }
    }

    if (MUTATING_METHODS.has(req.method) && db.shouldFlushSynchronously()) {
      const origJson = res.json.bind(res);
      const origSend = res.send.bind(res);
      let flushed = false;

      const ensureFlushed = async () => {
        if (flushed) return;
        flushed = true;
        try {
          await db.flushNow();
        } catch (err: any) {
          console.error('[API Serverless Flush Error]:', err?.message || err);
        }
      };

      (res as any).json = (body?: any) => {
        if (res.headersSent) return res;
        if (flushed) {
          return origJson(body);
        }
        void ensureFlushed().finally(() => {
          if (!res.headersSent) {
            origJson(body);
          }
        });
        return res;
      };

      (res as any).send = (body?: any) => {
        if (res.headersSent) return res;
        if (flushed) {
          return origSend(body);
        }
        void ensureFlushed().finally(() => {
          if (!res.headersSent) {
            origSend(body);
          }
        });
        return res;
      };
    }

    next();
  });

  // ==========================================
  // 1. REAL-TIME SERVER-SENT EVENTS (SSE)
  // ==========================================
  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    try {
      res.write(
        `event: connected\ndata: ${JSON.stringify({ message: 'Connected to Crypto Earn Go Realtime Stream' })}\n\n`
      );
    } catch (err: any) {
      console.error('[SSE] Initial write failed:', err?.message || err);
    }

    const unsubscribe = db.subscribeSSE((event, data) => {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch (err: any) {
        console.error('[SSE] Write error / dropping client:', err?.message || err);
        unsubscribe();
      }
    });
    console.log(`[SSE] Client connected (active=${db.getSseClientsCount()})`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch (err: any) {
        console.error('[SSE] Keepalive write error / dropping client:', err?.message || err);
        clearInterval(keepAlive);
        unsubscribe();
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
      console.log(`[SSE] Client disconnected (active=${db.getSseClientsCount()})`);
    });
  });

  // ==========================================
  // 2. HEALTH & PUBLIC SETTINGS
  // ==========================================
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'CryptoEarnGo',
      timestamp: new Date().toISOString(),
      db: db.getStorageDiagnostics()
    });
  });

  app.get('/api/settings/public', (req: Request, res: Response) => {
    const baseUrl = getServerPublicBaseUrl(req);
    const rawSettings = db.getSettings();
    const settings = {
      ...rawSettings,
      apkDownloadUrl: resolveAbsoluteApkUrl(rawSettings.apkDownloadUrl, rawSettings.appVersion, baseUrl)
    };
    const banners = db.getBanners();
    const videoBanners = db.getVideoBanners();
    res.json({
      publicAppUrl: baseUrl,
      settings,
      banners,
      videoBanners
    });
  });

  app.get('/api/activity/public-feed', (_req: Request, res: Response) => {
    const maskName = (name: string) => {
      const parts = (name || 'User').trim().split(/\s+/);
      if (parts.length > 1) {
        return `${parts[0]} ${parts[1][0]}.`;
      }
      return parts[0].length > 3 ? `${parts[0].slice(0, 3)}***` : parts[0];
    };

    const maskUserId = (id: string) => {
      if (!id) return 'CEG-***';
      return id.length > 6 ? `${id.slice(0, 4)}***${id.slice(-3)}` : id;
    };

    const resolveMethodKey = (net?: string, methodId?: string, txHash?: string): string => {
      const s = `${net || ''} ${methodId || ''}`.toLowerCase().trim();
      const tx = String(txHash || '').toUpperCase().trim();
      if (s.includes('bkash') || s.includes('b-kash') || s.includes('বিকাশ') || /\bbks\b/.test(s) || tx.startsWith('BKS-')) {
        return 'bkash';
      }
      if (s.includes('nagad') || s.includes('নগদ') || /\bngd\b/.test(s) || tx.startsWith('NGD-')) {
        return 'nagad';
      }
      if (s.includes('rocket') || s.includes('dbbl') || s.includes('রকেট') || s.includes('ডাচ') || /\brkt\b/.test(s) || tx.startsWith('RKT-')) {
        return 'rocket';
      }
      if (s.includes('upay') || s.includes('উপায়') || s.includes('উপায়') || /\bucb\b/.test(s) || /\bupy\b/.test(s) || tx.startsWith('UPY-')) {
        return 'upay';
      }
      if (s.includes('binance') || s.includes('বাইনান্স')) return 'binance';
      if (s.includes('bybit')) return 'bybit';
      if (/\bokx\b/.test(s)) return 'okx';
      if (s.includes('bep20') || s.includes('bep-20') || s.includes('bep 20') || /\bbsc\b/.test(s) || /\bbnb\b/.test(s)) {
        return 'bep20';
      }
      if (s.includes('trc20') || s.includes('trc-20') || s.includes('trc 20') || s.includes('tron') || /\btrx\b/.test(s)) {
        return 'trc20';
      }
      if (s.includes('solana') || /\bsol\b/.test(s)) return 'sol';
      if (s.includes('poly') || s.includes('matic')) return 'polygon';
      if (s.includes('erc20') || s.includes('erc-20') || s.includes('erc 20') || s.includes('ethereum') || /\beth\b/.test(s)) {
        return 'erc20';
      }
      if (s.includes('toncoin') || /\bton\b/.test(s)) return 'ton';
      if (s.includes('arbitrum') || /\barb\b/.test(s)) return 'arb';
      if (s.includes('optimism') || /\bop\b/.test(s)) return 'op';
      if (s.includes('base main') || /\bbase\b/.test(s)) return 'base';
      if (s.includes('avax') || s.includes('avalanche')) return 'avax';
      if (s.includes('bitcoin') || /\bbtc\b/.test(s)) return 'btc';
      return 'usdt';
    };

    const liveBdtRate = Math.max(1, Number(db.getSettings().bdtExchangeRate || 120));
    const userMap = new Map(db.getUsers().map((u) => [u.id, u]));

    const depositFeed = db
      .getAllDeposits()
      .filter((d) => d.status !== 'rejected')
      .map((d) => {
        const u = userMap.get(d.userId);
        const methodKey = resolveMethodKey(d.network, undefined, d.txHash);
        const appliedRate = Number(d.bdtRate || liveBdtRate);
        const computedBdt = d.amountBdt ?? Number((d.amount * appliedRate).toFixed(2));
        const isBdChannel = ['bkash', 'nagad', 'rocket', 'upay'].includes(methodKey);
        return {
          id: d.id,
          type: 'deposit' as const,
          userName: maskName(d.userName),
          userIdMasked: maskUserId(d.userId),
          isVerified: Boolean(u?.isVerified),
          hasVolumeVBadge: Boolean(u?.hasVolumeVBadge),
          amount: d.amount,
          amountBdt: computedBdt,
          bdtRate: appliedRate,
          currency: isBdChannel ? ('BDT' as const) : ('USDT' as const),
          methodId: methodKey,
          network: d.network || 'USDT BEP-20',
          status: d.status === 'approved' ? ('Success' as const) : ('Pending' as const),
          timestamp: d.processedAt || d.createdAt
        };
      });

    const withdrawalFeed = db
      .getAllWithdrawals()
      .filter((w) => w.status !== 'rejected')
      .map((w) => {
        const u = userMap.get(w.userId);
        const methodKey = resolveMethodKey(w.network, w.methodId, w.txHash);
        const appliedRate = Number(w.bdtRate || liveBdtRate);
        const computedBdt = w.amountBdt ?? Number((w.amount * appliedRate).toFixed(2));
        const isBdChannel =
          w.currency === 'BDT' || ['bkash', 'nagad', 'rocket', 'upay'].includes(methodKey);
        return {
          id: w.id,
          type: 'withdrawal' as const,
          userName: maskName(w.userName),
          userIdMasked: maskUserId(w.userId),
          isVerified: Boolean(u?.isVerified),
          hasVolumeVBadge: Boolean(u?.hasVolumeVBadge),
          amount: w.amount,
          amountBdt: computedBdt,
          bdtRate: appliedRate,
          currency: isBdChannel ? ('BDT' as const) : ('USDT' as const),
          methodId: methodKey,
          network: w.network || 'USDT BEP-20',
          status: w.status === 'approved' ? ('Success' as const) : ('Pending' as const),
          timestamp: w.processedAt || w.createdAt
        };
      });

    const feed = [...depositFeed, ...withdrawalFeed].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    res.json({ feed });
  });

  app.get(['/downloads/:filename', '/api/app/download-apk'], (req: Request, res: Response) => {
    try {
      hooks.ensureApkSynced?.(PROJECT_ROOT);
    } catch {
      // ignore if APK tooling is unavailable in serverless
    }

    const candidates = [
      path.resolve(PROJECT_ROOT, 'APK_DOWNLOAD', 'app-debug.apk'),
      path.resolve(PROJECT_ROOT, '.build-outputs', 'app-debug.apk'),
      path.resolve(PROJECT_ROOT, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
    ];
    const apkPath = candidates.find((p) => fs.existsSync(p));

    const refParam = typeof req.query.ref === 'string' ? req.query.ref.trim() : '';
    if (refParam && req.query.tracked !== '1') {
      db.trackReferralEvent(refParam, 'apk_download', 'apk_direct_link');
    }

    if (!apkPath) {
      const configuredRedirect = (process.env.APK_DOWNLOAD_REDIRECT_URL || '').trim();
      if (/^https:\/\//i.test(configuredRedirect)) {
        return res.redirect(302, configuredRedirect);
      }
      return res.status(404).json({
        error: 'Android APK binary is not bundled in this serverless deployment.'
      });
    }

    const rawName = req.params?.filename ? path.basename(req.params.filename) : 'CryptoEarnGo.apk';
    const safeFilename = rawName.endsWith('.apk') ? rawName : 'CryptoEarnGo.apk';
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.sendFile(apkPath);
  });

  app.get('/uploads/:filename', (req: Request, res: Response) => {
    const cleanName = path.basename(String(req.params.filename || '').trim());
    if (!cleanName || !/^[a-zA-Z0-9._-]+$/.test(cleanName)) {
      return res.status(400).json({ error: 'Invalid media filename' });
    }
    const filePath = path.resolve(UPLOADS_DIR, cleanName);
    const uploadsRoot = path.resolve(UPLOADS_DIR);
    if (!filePath.startsWith(uploadsRoot + path.sep) && filePath !== uploadsRoot) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Media file not found' });
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });

  // ==========================================
  // 3. AUTHENTICATION & USERS
  // ==========================================
  app.post('/api/auth/register', (req: Request, res: Response) => {
    try {
      const { name, email, password, referralCode } = req.body || {};
      const cleanName = String(name || '').trim();
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = typeof password === 'string' ? password : '';

      if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ error: 'Valid name and email are required' });
      }
      if (rawPassword.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long' });
      }

      const existing = db.getUserByEmail(cleanEmail);
      if (existing) {
        return res.status(400).json({ error: 'An account with this email already exists' });
      }

      const cleanReferralCode = normalizeReferralCodeInput(referralCode) || undefined;
      const user = db.createUser({
        name: cleanName,
        email: cleanEmail,
        referredByCode: cleanReferralCode
      });
      db.setUserPassword(user.id, rawPassword);

      res.json({ success: true, user, userSessionToken: db.issueUserSessionToken(user) });
    } catch (err: any) {
      console.error('[API Error] POST /api/auth/register:', err?.message || err);
      res.status(400).json({ error: err.message || 'Registration failed' });
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const { email, password } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      const rawPassword = typeof password === 'string' ? password : '';
      if (!cleanEmail || !rawPassword) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const user = db.getUserByEmail(cleanEmail);
      if (!user) {
        return res.status(404).json({ error: 'User not found. Please register.' });
      }

      if (!db.hasUserPassword(user.id) && user.googleId) {
        return res.status(403).json({
          error: 'This account uses Google Sign-In. Please tap "Google Sign-In" below to log in.'
        });
      }

      if (db.hasUserPassword(user.id) && !db.verifyUserPassword(user.id, rawPassword)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      if (user.status === 'banned') {
        return res.status(403).json({
          error: `Account Banned: ${user.banReason || 'Violation of terms'}`,
          status: 'banned',
          user
        });
      }

      db.touchUserLogin(user.id);
      res.json({ success: true, user, userSessionToken: db.issueUserSessionToken(user) });
    } catch (err: any) {
      console.error('[API Error] POST /api/auth/login:', err?.message || err);
      res.status(400).json({ error: err.message || 'Login failed' });
    }
  });

  app.post('/api/auth/google', (req: Request, res: Response) => {
    try {
      const { email, name, googleId, avatar, referralCode } = req.body || {};
      const cleanEmail = String(email || '').trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) {
        return res.status(400).json({ error: 'A valid email is required from Google' });
      }

      const isOwnerEmail = cleanEmail === 'sakilahamedmia@gmail.com';
      const cleanReferralCode = normalizeReferralCodeInput(referralCode) || undefined;
      let user = db.getUserByEmail(cleanEmail);
      if (!user) {
        user = db.createUser({
          name: String(name || cleanEmail.split('@')[0]).trim(),
          email: cleanEmail,
          googleId: googleId || `google-${Date.now()}`,
          avatar:
            avatar ||
            'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80',
          referredByCode: cleanReferralCode
        });
        if (isOwnerEmail) {
          user = db.ensureOwnerAdminVerified(user.id) || user;
        }
      } else {
        if (!isOwnerEmail && (db.hasUserPassword(user.id) || user.isVerified || user.role === 'admin') && !user.googleId) {
          return res.status(403).json({
            error: 'This account is protected by password sign-in. Please sign in with Email & Password.'
          });
        }
        if (googleId) user.googleId = googleId;
        if (avatar && !user.avatar) user.avatar = avatar;
        db.touchUserLogin(user.id);
        if (isOwnerEmail) {
          user = db.ensureOwnerAdminVerified(user.id) || user;
        }
        if (!user.referredBy && cleanReferralCode) {
          try {
            db.applyReferralCode(user.id, cleanReferralCode);
          } catch {
            // Optional code on existing login never blocks Google sign-in
          }
        }
      }

      if (user.status === 'banned') {
        return res.status(403).json({
          error: `Account Banned: ${user.banReason || 'Violation of platform rules'}`,
          status: 'banned',
          user
        });
      }

      res.json({ success: true, user, userSessionToken: db.issueUserSessionToken(user) });
    } catch (err: any) {
      console.error('[API Error] POST /api/auth/google:', err?.message || err);
      res.status(400).json({ error: err.message || 'Google Sign-In failed' });
    }
  });

  app.post('/api/auth/admin-login', (req: Request, res: Response) => {
    try {
      const { identifier: rawIdentifier, email, username, password, userId } = req.body || {};
      const identifier =
        typeof rawIdentifier === 'string' && rawIdentifier.trim()
          ? rawIdentifier
          : typeof username === 'string' && username.trim()
            ? username
            : email || '';
      const result = db.verifyAdminLoginWithUser(identifier, password || '', userId);
      if (result?.token) {
        res.json({
          success: true,
          token: result.token,
          user: result.user,
          userSessionToken: db.issueUserSessionToken(result.user),
          admin: {
            id: result.user.id,
            name: result.user.name,
            email: result.user.email,
            role: 'admin'
          }
        });
      } else {
        res.status(401).json({ error: 'Invalid verified username/email or password!' });
      }
    } catch (err: any) {
      console.error('[API Error] POST /api/auth/admin-login:', err?.message || err);
      res.status(403).json({
        error: err.message || 'Only verified accounts can access the Admin Panel.'
      });
    }
  });

  app.post('/api/auth/admin-logout', (req: Request, res: Response) => {
    const token = extractAdminToken(req);
    if (token) {
      db.revokeAdminToken(token);
    }
    res.json({ success: true });
  });

  app.get('/api/auth/demo-users', (_req: Request, res: Response) => {
    res.json({ users: db.getUsers() });
  });

  app.get('/api/users/search', (req: Request, res: Response) => {
    try {
      const rawUserId = typeof req.query.userId === 'string' ? req.query.userId : '';
      const profile = db.searchUserPublicProfileById(rawUserId);
      if (!profile) {
        return res.status(404).json({ error: 'No account found with this User ID.' });
      }
      res.json({ profile });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Invalid User ID' });
    }
  });

  app.get('/api/agents/verified', (_req: Request, res: Response) => {
    res.json({ agents: db.getVerifiedAgents() });
  });

  app.get('/api/user/:userId', (req: Request, res: Response) => {
    const user = db.getUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user, userSessionToken: db.issueUserSessionToken(user) });
  });

  app.get('/api/user/:userId/full-data', (req: Request, res: Response) => {
    const userId = req.params.userId;
    const user = db.getUserById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const orders = db.getUserOrders(user.id);
    const sellerOrders = user.isVerified && user.status === 'active' ? db.getSellerOrders(user.id) : [];
    const deposits = db.getUserDeposits(user.id);
    const withdrawals = db.getUserWithdrawals(user.id);
    const transactions = db.getUserTransactions(user.id);
    const referrals = db.getUserReferrals(user.id, 100, 0);
    const tasks = db.getTasks();
    const claims = db.getUserClaims(user.id);
    const settings = db.getSettings();
    const notifications = db.getUserNotifications(user.id);
    const referralStats = db.getReferralStats(user.id);

    res.json({
      user,
      userSessionToken: db.issueUserSessionToken(user),
      orders,
      sellerOrders,
      deposits,
      withdrawals,
      transactions,
      tasks,
      claims,
      notifications,
      notificationProviders: getNotificationProviderStatus(),
      referralData: {
        referralCode: user.referralCode,
        referralCount: referralStats.totalSignups,
        totalRecords: referralStats.totalSignups,
        hasMore: referrals.length < referralStats.totalSignups,
        referralEarnings: user.referralEarnings || 0,
        commissionPercent: settings.referralCommissionPercent,
        firstTaskBonusPercent: settings.firstTaskBonusPercent ?? 20,
        tracking: referralStats,
        history: referrals
      }
    });
  });

  app.put('/api/user/:userId', (req: Request, res: Response) => {
    try {
      const { name, avatar, country, paymentBadges, whatsappNumber, telegramLink } = req.body || {};
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (avatar !== undefined) updates.avatar = avatar;
      if (country !== undefined) updates.country = country;
      if (paymentBadges !== undefined) updates.paymentBadges = paymentBadges;
      if (whatsappNumber !== undefined) updates.whatsappNumber = whatsappNumber;
      if (telegramLink !== undefined) updates.telegramLink = telegramLink;
      const updated = db.updateUserProfile(req.params.userId, updates);
      res.json({ user: updated, userSessionToken: db.issueUserSessionToken(updated) });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/user/:userId/notifications', (req: Request, res: Response) => {
    const user = db.getUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({
      notifications: db.getUserNotifications(user.id),
      providers: getNotificationProviderStatus()
    });
  });

  app.put('/api/user/:userId/notifications', (req: Request, res: Response) => {
    try {
      const { fcmToken, pushSubscription, notificationPrefs } = req.body || {};
      const updated = db.updateUserNotificationSettings(req.params.userId, {
        fcmToken,
        pushSubscription,
        notificationPrefs
      });
      res.json({ success: true, user: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to update notification settings' });
    }
  });

  app.post('/api/user/:userId/notifications/test', async (req: Request, res: Response) => {
    try {
      const user = db.getUserById(req.params.userId);
      if (!user) return res.status(404).json({ error: 'User not found' });

      const txType: 'deposit' | 'withdrawal' = req.body?.type === 'withdrawal' ? 'withdrawal' : 'deposit';
      const isWithdrawal = txType === 'withdrawal';

      const sampleTx = {
        id: `tx-test-${Date.now()}`,
        userId: user.id,
        type: txType,
        amount: isWithdrawal ? -1.0 : 1.0,
        balanceAfter: user.balance,
        description: isWithdrawal ? 'Test withdrawal push notification' : 'Test deposit push notification',
        status: 'completed' as const,
        createdAt: new Date().toISOString()
      };

      const log = await dispatchTransactionNotification(sampleTx, user, {
        title: isWithdrawal
          ? '🔔 Test Withdrawal Push Alert: CryptoEarnGo Active!'
          : '🔔 Test Deposit Push Alert: CryptoEarnGo Active!',
        message: `Your account (${user.id}) is connected to real-time Deposit & Withdrawal push notifications. Current balance: $${user.balance.toFixed(2)} USDT.`
      });
      if (log) {
        db.addNotificationLog(log);
      }
      res.json({ success: true, log });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Test notification dispatch failed' });
    }
  });

  // ==========================================
  // 3B. PUSH NOTIFICATION WEBHOOK ENDPOINT
  // ==========================================
  app.get('/api/webhooks/push-notifications', (_req: Request, res: Response) => {
    res.json({
      status: 'active',
      endpoint: '/api/webhooks/push-notifications',
      supportedEvents: ['deposit', 'withdrawal'],
      channel: 'push',
      secretRequired: Boolean(process.env.PUSH_WEBHOOK_SECRET),
      examplePayload: {
        userId: 'CEG-882941',
        type: 'deposit',
        amount: 25.0,
        title: 'Deposit Successful: +$25.00 USDT',
        message: 'Your $25.00 USDT deposit has been approved.'
      }
    });
  });

  app.post('/api/webhooks/push-notifications', async (req: Request, res: Response) => {
    try {
      if (!verifyPushWebhookSecret(req)) {
        return res.status(401).json({ error: 'Unauthorized: Invalid or missing webhook secret' });
      }

      const body = req.body || {};
      const rawUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const rawType =
        typeof body.type === 'string'
          ? body.type.trim().toLowerCase()
          : typeof body.transactionType === 'string'
            ? body.transactionType.trim().toLowerCase()
            : '';

      if (!rawUserId) {
        return res.status(400).json({ error: 'userId is required' });
      }

      if (rawType !== 'deposit' && rawType !== 'withdrawal') {
        return res.status(400).json({
          error: 'Invalid type. Only "deposit" and "withdrawal" are supported.'
        });
      }

      const user = db.getUserById(rawUserId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const parsedAmount = body.amount !== undefined ? Number(body.amount) : 0;
      if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
        return res.status(400).json({ error: 'Invalid amount value' });
      }

      const txId =
        typeof body.transactionId === 'string' && body.transactionId.trim()
          ? body.transactionId.trim().slice(0, 80)
          : `wh-${Date.now()}`;

      const customTitle =
        typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : '';
      const customMessage =
        typeof body.message === 'string' && body.message.trim() ? body.message.trim().slice(0, 500) : '';

      const customOverride =
        customTitle && customMessage ? { title: customTitle, message: customMessage } : undefined;

      const syntheticTx = {
        id: txId,
        userId: user.id,
        type: rawType as 'deposit' | 'withdrawal',
        amount: rawType === 'withdrawal' ? -Math.abs(parsedAmount) : Math.abs(parsedAmount),
        balanceAfter: user.balance,
        description: `${rawType === 'deposit' ? 'Deposit' : 'Withdrawal'} Webhook Push Notification`,
        status: 'completed' as const,
        createdAt: new Date().toISOString()
      };

      const log = await dispatchTransactionNotification(syntheticTx, user, customOverride, {
        skipExternalWebhook: true,
        sourceLabel: 'Webhook Endpoint -> Real-time Web Push (SSE + Service Worker)'
      });

      if (log) {
        db.addNotificationLog(log);
        db.logAudit(
          'PUSH_WEBHOOK_TRIGGERED',
          `Push notification webhook triggered (${rawType}, $${Math.abs(parsedAmount).toFixed(2)}) for ${user.name} (${user.id})`
        );
      }

      return res.json({
        success: true,
        event: 'push_notification',
        notification: log
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Webhook dispatch failed' });
    }
  });

  // ==========================================
  // 4. PRODUCTS & ORDERS
  // ==========================================
  app.get('/api/products', (_req: Request, res: Response) => {
    res.json({ products: db.getProducts() });
  });

  app.get('/api/products/comments', (req: Request, res: Response) => {
    const productId =
      typeof req.query.productId === 'string' && req.query.productId.trim()
        ? req.query.productId.trim()
        : undefined;
    res.json({ comments: db.getProductComments(productId) });
  });

  app.get('/api/products/:productId/comments', (req: Request, res: Response) => {
    res.json({ comments: db.getProductComments(req.params.productId) });
  });

  app.post('/api/products/:productId/comments', (req: Request, res: Response) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      const comment = typeof req.body?.comment === 'string' ? req.body.comment : '';
      const rating = req.body?.rating !== undefined ? Number(req.body.rating) : 5;
      if (!userId) {
        return res.status(400).json({ error: 'Please sign in to post a comment.' });
      }
      const created = db.addProductComment(userId, req.params.productId, { comment, rating });
      res.json({ success: true, comment: created });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Could not post comment' });
    }
  });

  app.post('/api/products/buy', (req: Request, res: Response) => {
    try {
      const {
        userId,
        productId,
        paymentMode,
        shippingInfo,
        quantity,
        selectedOptions,
        clientRequestId
      } = req.body || {};
      if (!userId || !productId) {
        return res.status(400).json({ error: 'userId and productId are required' });
      }
      const result = db.buyProduct(userId, productId, {
        paymentMode,
        shippingInfo,
        quantity,
        selectedOptions,
        clientRequestId
      });
      const updatedUser = db.getUserById(userId);
      res.json({
        success: true,
        ...result,
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/products/buy:', err?.message || err);
      res.status(400).json({ error: err.message || 'Purchase failed' });
    }
  });

  app.get('/api/orders/:userId', (req: Request, res: Response) => {
    res.json({ orders: db.getUserOrders(req.params.userId) });
  });

  app.post('/api/orders/:orderId/claim', (req: Request, res: Response) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      const orderId = (req.params.orderId || '').trim();
      if (!userId || !orderId) {
        return res.status(400).json({ error: 'userId and orderId are required' });
      }
      const result = db.claimProductDailyReward(userId, orderId);
      const updatedUser = db.getUserById(userId);
      res.json({
        success: true,
        ...result,
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/orders/:orderId/claim:', err?.message || err);
      res.status(400).json({ error: err.message || 'Product daily claim failed' });
    }
  });

  app.post('/api/products/visual-search', async (req: Request, res: Response) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return res.status(503).json({
          error:
            'Visual product search requires GEMINI_API_KEY in Settings > Secrets. Please check your API key configuration.'
        });
      }

      const rawBase64 = typeof req.body?.imageBase64 === 'string' ? req.body.imageBase64.trim() : '';
      const rawMime =
        typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim().toLowerCase() : 'image/jpeg';
      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
      const mimeType = allowedMimes.includes(rawMime)
        ? rawMime === 'image/jpg'
          ? 'image/jpeg'
          : rawMime
        : '';

      if (!mimeType) {
        return res.status(400).json({ error: 'Unsupported image type. Please upload JPG, PNG, or WebP.' });
      }

      const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
      if (!cleanBase64 || cleanBase64.length < 32) {
        return res.status(400).json({ error: 'Please provide a valid product image.' });
      }
      if (cleanBase64.length > 5_500_000) {
        return res.status(400).json({ error: 'Image is too large. Please upload a photo under 4 MB.' });
      }

      const activeProducts = db
        .getProducts()
        .filter((p) => p.isAvailable !== false)
        .slice(0, 80);

      const catalogSummary = activeProducts.map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        description: (p.description || '').slice(0, 180),
        features: Array.isArray(p.features) ? p.features.slice(0, 4) : [],
        price: p.price
      }));

      if (catalogSummary.length === 0) {
        return res.json({
          detectedProduct: 'Product',
          matchedProductIds: [],
          matchSummary: 'Our store currently has no listed products.'
        });
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build'
          }
        }
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64
              }
            },
            {
              text:
                'Look closely at the uploaded photo and identify the main product or item shown. ' +
                'Then check the provided store catalog JSON below to see if our site carries the same product or a closely matching product of the exact same type/category.\n' +
                'Be honest and accurate: ONLY include product IDs in matchedProductIds if they genuinely match the item in the image (for example, smartwatch matches smartwatch, wireless earbuds match earbuds, backpack matches backpack, sneakers match sneakers, keyboard matches keyboard). If none of the catalog items match the photo, return an empty array [].\n\n' +
                `Store Catalog:\n${JSON.stringify(catalogSummary)}`
            }
          ]
        },
        config: {
          systemInstruction:
            'You are an accurate e-commerce visual product matcher. Respond strictly in JSON matching the schema. Keep detectedProduct concise (2-5 words) and matchSummary concise (1 short sentence).',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedProduct: {
                type: Type.STRING,
                description: 'Concise name of the product pictured in the uploaded photo.'
              },
              matchedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Ordered IDs of matching products from the store catalog, or [] if none match.'
              },
              matchSummary: {
                type: Type.STRING,
                description: 'Brief 1-sentence summary stating whether matching products were found on the site.'
              }
            }
          }
        }
      });

      const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
      const validIds = new Set(activeProducts.map((p) => p.id));
      const matchedProductIds: string[] = Array.isArray(parsed.matchedProductIds)
        ? Array.from(
            new Set(
              parsed.matchedProductIds.filter(
                (id: unknown): id is string => typeof id === 'string' && validIds.has(id)
              )
            )
          )
        : [];

      res.json({
        detectedProduct:
          typeof parsed.detectedProduct === 'string' && parsed.detectedProduct.trim()
            ? parsed.detectedProduct.trim()
            : 'Uploaded Item',
        matchedProductIds,
        matchSummary:
          typeof parsed.matchSummary === 'string' && parsed.matchSummary.trim()
            ? parsed.matchSummary.trim()
            : matchedProductIds.length > 0
              ? `Found ${matchedProductIds.length} matching product(s) on our site.`
              : 'No matching product found on our site.'
      });
    } catch (err: any) {
      const rawMsg = String(err?.message || 'Visual product search failed.');
      const statusCode =
        rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('400')
          ? 400
          : rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')
            ? 403
            : rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')
              ? 429
              : rawMsg.includes('NOT_FOUND') || rawMsg.includes('404')
                ? 404
                : 500;
      res.status(statusCode).json({ error: rawMsg });
    }
  });

  // ==========================================
  // 4B. VERIFIED SELLER MARKETPLACE & ESCROW ORDERS
  // ==========================================
  app.get('/api/seller/orders/:sellerId', (req: Request, res: Response) => {
    try {
      const sellerId = resolveSellerCallerId(req, req.params.sellerId);
      const orders = db.getSellerOrders(sellerId);
      res.json({ orders });
    } catch (err: any) {
      const msg = err?.message || 'Could not load seller orders';
      console.error('[API Error] GET /api/seller/orders/:sellerId:', msg);
      const status = msg.includes('V-Badge') || msg.includes('Unauthorized') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/seller/products', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const sellerId = resolveSellerCallerId(req, body.sellerId);
      const product = db.addSellerProduct(sellerId, {
        ...body,
        price: Number(body.price),
        ...(body.originalPrice !== undefined && body.originalPrice !== '' && body.originalPrice !== null
          ? { originalPrice: Number(body.originalPrice) }
          : { originalPrice: null }),
        ...(body.deliveryCharge !== undefined && body.deliveryCharge !== '' && body.deliveryCharge !== null
          ? { deliveryCharge: Number(body.deliveryCharge) }
          : { deliveryCharge: null })
      });
      res.json({ success: true, product });
    } catch (err: any) {
      const msg = err?.message || 'Could not create seller product';
      console.error('[API Error] POST /api/seller/products:', msg);
      const status = msg.includes('V-Badge') || msg.includes('Unauthorized') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.put('/api/seller/products/:id', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const sellerId = resolveSellerCallerId(req, body.sellerId);
      const product = db.updateSellerProduct(sellerId, req.params.id, body);
      res.json({ success: true, product });
    } catch (err: any) {
      const msg = err?.message || 'Could not update seller product';
      console.error('[API Error] PUT /api/seller/products/:id:', msg);
      const status = msg.includes('V-Badge') || msg.includes('Unauthorized') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.delete('/api/seller/products/:id', (req: Request, res: Response) => {
    try {
      const sellerId = resolveSellerCallerId(req, req.body?.sellerId || req.query?.sellerId);
      const deleted = db.deleteSellerProduct(sellerId, req.params.id);
      res.json({ success: deleted });
    } catch (err: any) {
      const msg = err?.message || 'Could not delete seller product';
      console.error('[API Error] DELETE /api/seller/products/:id:', msg);
      const status = msg.includes('V-Badge') || msg.includes('Unauthorized') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/seller/orders/:orderId/action', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const sellerId = resolveSellerCallerId(req, body.sellerId);
      const action = body.action === 'cancel' ? 'cancel' : body.action === 'complete' ? 'complete' : null;
      if (!action) {
        return res.status(400).json({ error: 'Invalid action. Use "complete" or "cancel".' });
      }
      const result = db.resolveSellerOrder(sellerId, req.params.orderId, action);
      res.json({
        success: true,
        ...result,
        ...(result.seller ? { userSessionToken: db.issueUserSessionToken(result.seller) } : {})
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not process seller order action';
      console.error('[API Error] POST /api/seller/orders/:orderId/action:', msg);
      const status = msg.includes('V-Badge') || msg.includes('Unauthorized') ? 403 : 400;
      res.status(status).json({ error: msg });
    }
  });

  // ==========================================
  // 5. DEPOSITS
  // ==========================================
  app.get('/api/deposits/:userId', (req: Request, res: Response) => {
    res.json({ deposits: db.getUserDeposits(req.params.userId) });
  });

  app.post('/api/deposits/submit', (req: Request, res: Response) => {
    try {
      const { userId, amount, txHash, network } = req.body || {};
      if (!userId || !amount || !txHash) {
        return res.status(400).json({ error: 'userId, amount, and txHash are required' });
      }
      const numAmount = Number(amount);
      if (isNaN(numAmount) || numAmount <= 0) {
        return res.status(400).json({ error: 'Invalid deposit amount' });
      }
      const networkStr = typeof network === 'string' && network.trim() ? network.trim() : undefined;
      const deposit = db.submitDeposit(userId, numAmount, txHash, networkStr);
      const updatedUser = db.getUserById(deposit.userId);
      const txs = db.getTransactionsByReferenceId(deposit.id);
      res.json({
        success: true,
        deposit,
        ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/deposits/submit:', err?.message || err);
      res.status(400).json({ error: err.message || 'Deposit submission failed' });
    }
  });

  // ==========================================
  // 6. WITHDRAWALS
  // ==========================================
  app.get('/api/withdrawals/:userId', (req: Request, res: Response) => {
    res.json({ withdrawals: db.getUserWithdrawals(req.params.userId) });
  });

  app.post('/api/withdrawals/submit', (req: Request, res: Response) => {
    try {
      const { userId, amount, toAddress, methodId } = req.body || {};
      if (!userId || !amount || !toAddress) {
        return res.status(400).json({ error: 'userId, amount, and toAddress are required' });
      }
      const numAmount = Number(amount);
      if (isNaN(numAmount) || numAmount <= 0) {
        return res.status(400).json({ error: 'Invalid withdrawal amount' });
      }
      const methodStr = typeof methodId === 'string' && methodId.trim() ? methodId.trim() : undefined;
      const withdrawal = db.submitWithdrawal(userId, numAmount, toAddress, methodStr);
      const updatedUser = db.getUserById(withdrawal.userId);
      const txs = db.getTransactionsByReferenceId(withdrawal.id);
      res.json({
        success: true,
        withdrawal,
        ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/withdrawals/submit:', err?.message || err);
      res.status(400).json({ error: err.message || 'Withdrawal submission failed' });
    }
  });

  // ==========================================
  // 7. EARNING & REWARDS
  // ==========================================
  app.get('/api/rewards/tasks', (req: Request, res: Response) => {
    const tasks = db.getTasks();
    const userId = req.query.userId as string;
    let userClaims: any[] = [];
    if (userId) {
      userClaims = db.getUserClaims(userId);
    }
    res.json({ tasks, userClaims });
  });

  app.post('/api/daily-claim', (req: Request, res: Response) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      if (!userId) {
        return res.status(400).json({ error: 'userId is required' });
      }
      const result = db.claimDailyReward(userId);
      const updatedUser = db.getUserById(userId);
      res.json({
        success: true,
        ...result,
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/daily-claim:', err?.message || err);
      res.status(400).json({ error: err.message || 'Daily claim failed' });
    }
  });

  app.post('/api/rewards/claim', (req: Request, res: Response) => {
    try {
      const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      const taskId =
        typeof req.body?.taskId === 'string' && req.body.taskId.trim()
          ? req.body.taskId.trim()
          : 'daily-claim';
      if (!userId) {
        return res.status(400).json({ error: 'userId is required' });
      }
      const result = db.claimTaskReward(userId, taskId);
      const updatedUser = db.getUserById(userId);
      res.json({
        success: true,
        ...result,
        ...(updatedUser
          ? { user: updatedUser, userSessionToken: db.issueUserSessionToken(updatedUser) }
          : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/rewards/claim:', err?.message || err);
      res.status(400).json({ error: err.message || 'Claim failed' });
    }
  });

  // ==========================================
  // 8. REFERRALS & TRANSACTIONS
  // ==========================================
  app.get('/api/referrals/validate/:code', (req: Request, res: Response) => {
    const baseUrl = getServerPublicBaseUrl(req);
    const code = normalizeReferralCodeInput(req.params.code || '');
    const referrer = db.getUserByReferralCode(code);
    const settings = db.getSettings();
    const tracking = referrer ? db.getReferralStats(referrer.id) : null;
    res.json({
      valid: Boolean(referrer),
      publicAppUrl: baseUrl,
      referrerName: referrer ? referrer.name : null,
      referrerAvatar: referrer ? referrer.avatar : null,
      referrerVerified: referrer ? Boolean(referrer.isVerified) : false,
      referralCode: referrer ? referrer.referralCode : null,
      firstTaskBonusPercent: settings.firstTaskBonusPercent ?? 20,
      commissionPercent: settings.referralCommissionPercent ?? 10,
      appVersion: settings.appVersion || 'v2.5.0',
      apkDownloadUrl: resolveAbsoluteApkUrl(settings.apkDownloadUrl, settings.appVersion, baseUrl),
      apkReleaseNotes: settings.apkReleaseNotes,
      tracking
    });
  });

  app.post('/api/referrals/track', (req: Request, res: Response) => {
    const { referralCode, eventType, source } = req.body || {};
    const normalizedEvent = eventType === 'apk_download' ? 'apk_download' : 'click';
    const result = db.trackReferralEvent(
      String(referralCode || ''),
      normalizedEvent,
      String(source || 'landing')
    );
    res.json({ success: true, ...result });
  });

  app.post('/api/referrals/apply', (req: Request, res: Response) => {
    try {
      const userId = String(req.body?.userId || '').trim();
      const rawCode = String(req.body?.referralCode || req.body?.code || '').trim();
      if (!userId) {
        return res.status(400).json({ error: 'Please sign in first to apply a referral code.' });
      }
      const { referrer, user, referralRecord, stats } = db.applyReferralCode(userId, rawCode);
      res.json({
        success: true,
        user,
        userSessionToken: db.issueUserSessionToken(user),
        referrerName: referrer.name,
        referrerId: referrer.id,
        referralCode: referrer.referralCode,
        referralRecord,
        tracking: stats
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/referrals/apply:', err?.message || err);
      res.status(400).json({ error: err?.message || 'Unable to apply referral code.' });
    }
  });

  app.get('/api/referrals/:userId', (req: Request, res: Response) => {
    const user = db.getUserById(req.params.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    const rawLimit = Number(req.query.limit ?? 100);
    const rawOffset = Number(req.query.offset ?? 0);
    const safeLimit =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(500, Math.floor(rawLimit)) : 100;
    const safeOffset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;

    const referrals = db.getUserReferrals(user.id, safeLimit, safeOffset);
    const settings = db.getSettings();
    const tracking = db.getReferralStats(user.id);
    res.json({
      referralCode: user.referralCode,
      referralCount: tracking.totalSignups,
      totalRecords: tracking.totalSignups,
      hasMore: safeOffset + referrals.length < tracking.totalSignups,
      referralEarnings: user.referralEarnings || 0,
      commissionPercent: settings.referralCommissionPercent,
      firstTaskBonusPercent: settings.firstTaskBonusPercent ?? 20,
      tracking,
      history: referrals
    });
  });

  app.get('/api/transactions/:userId', (req: Request, res: Response) => {
    res.json({ transactions: db.getUserTransactions(req.params.userId) });
  });

  // ==========================================
  // 9. ADMIN DASHBOARD APIS (PROTECTED)
  // ==========================================
  app.use('/api/admin', requireAdminAuth);

  const rawMediaBodyParser = express.raw({
    type: ['image/*', 'video/*', 'application/octet-stream'],
    limit: '35mb'
  });

  const ALLOWED_IMAGE_MIMES: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif'
  };
  const ALLOWED_VIDEO_MIMES: Record<string, string> = {
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'video/x-m4v': '.m4v',
    'video/ogg': '.ogg'
  };

  app.post('/api/admin/upload-media', rawMediaBodyParser, (req: Request, res: Response) => {
    try {
      let buffer: Buffer | null = null;
      let rawMime = String(req.headers['x-file-mime'] || req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      let rawName = String(req.headers['x-file-name'] || '').trim();

      if (Buffer.isBuffer(req.body)) {
        buffer = req.body;
      } else if (req.body && typeof req.body === 'object') {
        const { dataUrl, dataBase64, mimeType, fileName } = req.body as Record<string, unknown>;
        if (typeof mimeType === 'string' && mimeType.trim()) {
          rawMime = mimeType.trim().toLowerCase();
        }
        if (typeof fileName === 'string' && fileName.trim()) {
          rawName = fileName.trim();
        }
        const sourceStr = typeof dataUrl === 'string' ? dataUrl : typeof dataBase64 === 'string' ? dataBase64 : '';
        const match = sourceStr.match(/^data:([^;]+);base64,(.+)$/i);
        if (match) {
          if (!rawMime || rawMime === 'application/json') {
            rawMime = match[1].trim().toLowerCase();
          }
          buffer = Buffer.from(match[2], 'base64');
        } else if (typeof dataBase64 === 'string' && dataBase64.trim()) {
          buffer = Buffer.from(dataBase64.trim(), 'base64');
        }
      }

      if (!buffer || buffer.length === 0) {
        return res.status(400).json({ error: 'No media file payload received.' });
      }

      const maxBytes = 30 * 1024 * 1024;
      if (buffer.length > maxBytes) {
        return res.status(413).json({ error: 'File exceeds the 30 MB maximum upload limit.' });
      }

      const extFromName = path.extname(rawName).toLowerCase();
      if (!rawMime || rawMime === 'application/octet-stream' || rawMime === 'application/json') {
        if (extFromName === '.jpg' || extFromName === '.jpeg') rawMime = 'image/jpeg';
        else if (extFromName === '.png') rawMime = 'image/png';
        else if (extFromName === '.webp') rawMime = 'image/webp';
        else if (extFromName === '.gif') rawMime = 'image/gif';
        else if (extFromName === '.mp4' || extFromName === '.m4v') rawMime = 'video/mp4';
        else if (extFromName === '.webm') rawMime = 'video/webm';
        else if (extFromName === '.mov') rawMime = 'video/quicktime';
        else if (extFromName === '.ogg') rawMime = 'video/ogg';
      }

      const isImage = Boolean(ALLOWED_IMAGE_MIMES[rawMime]);
      const isVideo = Boolean(ALLOWED_VIDEO_MIMES[rawMime]);
      if (!isImage && !isVideo) {
        return res.status(400).json({
          error: 'Unsupported file format. Please upload JPG, PNG, WebP, GIF images or MP4, WebM, MOV video.'
        });
      }

      const ext = ALLOWED_IMAGE_MIMES[rawMime] || ALLOWED_VIDEO_MIMES[rawMime] || (isImage ? '.jpg' : '.mp4');
      const kind: 'image' | 'video' = isImage ? 'image' : 'video';

      // In stateless serverless environments, keep compact compressed images inline so they never 404 across instances
      if (IS_SERVERLESS_MEDIA_ENV) {
        if (isImage && buffer.length <= 900 * 1024) {
          return res.json({
            success: true,
            kind,
            mimeType: rawMime,
            size: buffer.length,
            url: `data:${rawMime};base64,${buffer.toString('base64')}`
          });
        }
        if (isVideo && buffer.length <= 3_500_000) {
          return res.json({
            success: true,
            kind,
            mimeType: rawMime,
            size: buffer.length,
            url: `data:${rawMime};base64,${buffer.toString('base64')}`
          });
        }
      }

      if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      }
      const savedName = `${kind}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, savedName);
      fs.writeFileSync(targetPath, buffer);

      console.log(`[Media Upload] Saved ${kind} (${(buffer.length / 1024).toFixed(1)} KB): /uploads/${savedName}`);
      return res.json({
        success: true,
        kind,
        mimeType: rawMime,
        size: buffer.length,
        filename: savedName,
        url: `/uploads/${savedName}`
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/upload-media:', err?.message || err);
      return res.status(500).json({ error: err?.message || 'Media upload failed' });
    }
  });

  app.post('/api/admin/change-password', (req: Request, res: Response) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      const token = extractAdminToken(req);
      const ownerUserId = db.getAdminTokenOwner(token);
      const newToken = db.changeAdminPassword(currentPassword, newPassword, ownerUserId);
      res.json({
        success: true,
        token: newToken,
        message: 'Admin password updated successfully!'
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/change-password:', err?.message || err);
      res.status(400).json({ error: err.message || 'Failed to change admin password' });
    }
  });

  app.get('/api/admin/stats', (_req: Request, res: Response) => {
    res.json({ stats: db.getAdminStats() });
  });

  app.get('/api/admin/users', (_req: Request, res: Response) => {
    res.json({ users: db.getUsers() });
  });

  app.post('/api/admin/users/:userId/status', (req: Request, res: Response) => {
    try {
      const { status, reason } = req.body || {};
      const user = db.updateUserStatus(req.params.userId, status, reason);
      res.json({ success: true, user });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/users/:userId/status:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/:userId/verify', (req: Request, res: Response) => {
    try {
      const { isVerified } = req.body || {};
      const user = db.toggleUserVerified(req.params.userId, Boolean(isVerified));
      res.json({ success: true, user });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/users/:userId/verify:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/users/create-verified', (req: Request, res: Response) => {
    try {
      const { name, email, password, country, customUserId, isVerified } = req.body || {};
      const user = db.adminCreateVerifiedUser({
        name,
        email,
        password,
        country,
        customUserId,
        isVerified: isVerified !== false
      });
      res.json({ success: true, user });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/users/create-verified:', err?.message || err);
      res.status(400).json({ error: err.message || 'Failed to create verified user account' });
    }
  });

  app.put('/api/admin/users/:userId/id', (req: Request, res: Response) => {
    try {
      const { newUserId } = req.body || {};
      const token = extractAdminToken(req);
      const tokenOwner = db.getAdminTokenOwner(token);
      const result = db.adminUpdateVerifiedUserId(req.params.userId, newUserId);
      let refreshedToken: string | undefined;
      if (tokenOwner && tokenOwner === result.oldUserId) {
        db.revokeAdminToken(token);
        refreshedToken = db.issueAdminTokenForUser(result.newUserId);
      }
      res.json({ success: true, ...result, ...(refreshedToken ? { adminToken: refreshedToken } : {}) });
    } catch (err: any) {
      console.error('[API Error] PUT /api/admin/users/:userId/id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/admin/users/:userId/ledger', (req: Request, res: Response) => {
    const userId = req.params.userId;
    const user = db.getUserById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({
      user,
      transactions: db.getUserTransactions(userId),
      deposits: db.getUserDeposits(userId),
      withdrawals: db.getUserWithdrawals(userId),
      orders: db.getUserOrders(userId).filter((o) => !o.sellerId),
      referrals: db.getUserReferrals(userId),
      claims: db.getUserClaims(userId)
    });
  });

  app.post('/api/admin/products', (req: Request, res: Response) => {
    try {
      const body = req.body || {};
      const product = db.addProduct({
        ...body,
        price: Number(body.price),
        ...(body.originalPrice !== undefined && body.originalPrice !== '' && body.originalPrice !== null
          ? { originalPrice: Number(body.originalPrice) }
          : {}),
        ...(body.deliveryCharge !== undefined && body.deliveryCharge !== '' && body.deliveryCharge !== null
          ? { deliveryCharge: Number(body.deliveryCharge) }
          : {})
      });
      res.json({ success: true, product });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/products:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/admin/products/:id', (req: Request, res: Response) => {
    try {
      const product = db.updateProduct(req.params.id, req.body || {});
      res.json({ success: true, product });
    } catch (err: any) {
      console.error('[API Error] PUT /api/admin/products/:id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/admin/products/:id', (req: Request, res: Response) => {
    try {
      const deleted = db.deleteProduct(req.params.id);
      res.json({ success: deleted });
    } catch (err: any) {
      console.error('[API Error] DELETE /api/admin/products/:id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/admin/product-comments/:commentId', (req: Request, res: Response) => {
    try {
      const deleted = db.deleteProductComment(req.params.commentId);
      res.json({ success: deleted });
    } catch (err: any) {
      console.error('[API Error] DELETE /api/admin/product-comments/:commentId:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/admin/orders', (_req: Request, res: Response) => {
    res.json({ orders: db.getAllOrders() });
  });

  app.post('/api/admin/orders/:id/action', (req: Request, res: Response) => {
    try {
      const action = req.body?.action === 'cancel' ? 'cancel' : req.body?.action === 'complete' ? 'complete' : null;
      if (!action) {
        return res.status(400).json({ error: 'Valid action ("complete" or "cancel") is required.' });
      }
      if (req.body?.snapshot) {
        db.importPendingOrderFromSnapshot(req.body.snapshot, req.body.userSnapshot);
      }
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : undefined;
      const result = db.resolveAdminOrder(req.params.id, action, reason);
      res.json({
        success: true,
        ...result,
        ...(result.buyer ? { targetUserSessionToken: db.issueUserSessionToken(result.buyer) } : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/orders/:id/action:', err?.message || err);
      res.status(400).json({ error: err?.message || 'Could not update order status' });
    }
  });

  app.get('/api/admin/deposits', (_req: Request, res: Response) => {
    res.json({ deposits: db.getAllDeposits() });
  });

  app.post('/api/admin/deposits/:id/approve', (req: Request, res: Response) => {
    try {
      const { notes, snapshot, userSnapshot } = req.body || {};
      if (snapshot) {
        db.importPendingDepositFromSnapshot(snapshot, userSnapshot);
      }
      const deposit = db.approveDeposit(req.params.id, notes);
      const affectedUser = db.getUserById(deposit.userId);
      const txs = db.getTransactionsByReferenceId(deposit.id);
      res.json({
        success: true,
        deposit,
        ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
        user: affectedUser,
        ...(affectedUser ? { targetUserSessionToken: db.issueUserSessionToken(affectedUser) } : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/deposits/:id/approve:', err?.message || err);
      const existing = db.getDepositById(req.params.id);
      if (existing && existing.status !== 'pending') {
        const existingUser = db.getUserById(existing.userId);
        const txs = db.getTransactionsByReferenceId(existing.id);
        return res.status(409).json({
          error: err?.message || `Deposit is already ${existing.status}`,
          alreadyProcessed: true,
          currentStatus: existing.status,
          deposit: existing,
          ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
          user: existingUser,
          ...(existingUser ? { targetUserSessionToken: db.issueUserSessionToken(existingUser) } : {})
        });
      }
      res.status(400).json({ error: err?.message || 'Failed to approve deposit' });
    }
  });

  app.post('/api/admin/deposits/:id/reject', (req: Request, res: Response) => {
    try {
      const { reason, snapshot, userSnapshot } = req.body || {};
      if (snapshot) {
        db.importPendingDepositFromSnapshot(snapshot, userSnapshot);
      }
      const deposit = db.rejectDeposit(req.params.id, reason);
      const affectedUser = db.getUserById(deposit.userId);
      const txs = db.getTransactionsByReferenceId(deposit.id);
      res.json({
        success: true,
        deposit,
        ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
        user: affectedUser,
        ...(affectedUser ? { targetUserSessionToken: db.issueUserSessionToken(affectedUser) } : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/deposits/:id/reject:', err?.message || err);
      const existing = db.getDepositById(req.params.id);
      if (existing && existing.status !== 'pending') {
        const existingUser = db.getUserById(existing.userId);
        const txs = db.getTransactionsByReferenceId(existing.id);
        return res.status(409).json({
          error: err?.message || `Deposit is already ${existing.status}`,
          alreadyProcessed: true,
          currentStatus: existing.status,
          deposit: existing,
          ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
          user: existingUser,
          ...(existingUser ? { targetUserSessionToken: db.issueUserSessionToken(existingUser) } : {})
        });
      }
      res.status(400).json({ error: err?.message || 'Failed to reject deposit' });
    }
  });

  app.get('/api/admin/withdrawals', (_req: Request, res: Response) => {
    res.json({ withdrawals: db.getAllWithdrawals() });
  });

  app.post('/api/admin/withdrawals/:id/approve', (req: Request, res: Response) => {
    try {
      const { txHash, notes, snapshot, userSnapshot } = req.body || {};
      if (snapshot) {
        db.importPendingWithdrawalFromSnapshot(snapshot, userSnapshot);
      }
      const withdrawal = db.approveWithdrawal(req.params.id, txHash, notes);
      const affectedUser = db.getUserById(withdrawal.userId);
      const txs = db.getTransactionsByReferenceId(withdrawal.id);
      res.json({
        success: true,
        withdrawal,
        ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
        user: affectedUser,
        ...(affectedUser ? { targetUserSessionToken: db.issueUserSessionToken(affectedUser) } : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/withdrawals/:id/approve:', err?.message || err);
      const existing = db.getWithdrawalById(req.params.id);
      if (existing && existing.status !== 'pending') {
        const existingUser = db.getUserById(existing.userId);
        const txs = db.getTransactionsByReferenceId(existing.id);
        return res.status(409).json({
          error: err?.message || `Withdrawal is already ${existing.status}`,
          alreadyProcessed: true,
          currentStatus: existing.status,
          withdrawal: existing,
          ...(txs[0] ? { transaction: txs[0], transactions: txs } : {}),
          user: existingUser,
          ...(existingUser ? { targetUserSessionToken: db.issueUserSessionToken(existingUser) } : {})
        });
      }
      res.status(400).json({ error: err?.message || 'Failed to approve withdrawal' });
    }
  });

  app.post('/api/admin/withdrawals/:id/reject', (req: Request, res: Response) => {
    try {
      const { reason, snapshot, userSnapshot } = req.body || {};
      if (snapshot) {
        db.importPendingWithdrawalFromSnapshot(snapshot, userSnapshot);
      }
      const withdrawal = db.rejectWithdrawal(req.params.id, reason);
      const affectedUser = db.getUserById(withdrawal.userId);
      const txs = db.getTransactionsByReferenceId(withdrawal.id);
      const primaryTx = txs.find((t) => t.type === 'refund') || txs[0];
      res.json({
        success: true,
        withdrawal,
        ...(primaryTx ? { transaction: primaryTx, transactions: txs } : {}),
        user: affectedUser,
        ...(affectedUser ? { targetUserSessionToken: db.issueUserSessionToken(affectedUser) } : {})
      });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/withdrawals/:id/reject:', err?.message || err);
      const existing = db.getWithdrawalById(req.params.id);
      if (existing && existing.status !== 'pending') {
        const existingUser = db.getUserById(existing.userId);
        const txs = db.getTransactionsByReferenceId(existing.id);
        const primaryTx = txs.find((t) => t.type === 'refund') || txs[0];
        return res.status(409).json({
          error: err?.message || `Withdrawal is already ${existing.status}`,
          alreadyProcessed: true,
          currentStatus: existing.status,
          withdrawal: existing,
          ...(primaryTx ? { transaction: primaryTx, transactions: txs } : {}),
          user: existingUser,
          ...(existingUser ? { targetUserSessionToken: db.issueUserSessionToken(existingUser) } : {})
        });
      }
      res.status(400).json({ error: err?.message || 'Failed to reject withdrawal' });
    }
  });

  app.get('/api/admin/transactions', (_req: Request, res: Response) => {
    res.json({ transactions: db.getAllTransactions() });
  });

  app.get('/api/admin/settings', (_req: Request, res: Response) => {
    res.json({ settings: db.getSettings() });
  });

  app.post('/api/admin/settings', (req: Request, res: Response) => {
    try {
      const updated = db.updateSettings(req.body);
      res.json({ success: true, settings: updated });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/settings:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/admin/deposit-markets', (req: Request, res: Response) => {
    try {
      const settings = db.addDepositMarket(req.body || {});
      res.json({ success: true, settings });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/deposit-markets:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/admin/deposit-markets/:id', (req: Request, res: Response) => {
    try {
      const settings = db.updateDepositMarket(req.params.id, req.body || {});
      res.json({ success: true, settings });
    } catch (err: any) {
      console.error('[API Error] PUT /api/admin/deposit-markets/:id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/admin/deposit-markets/:id', (req: Request, res: Response) => {
    try {
      const settings = db.deleteDepositMarket(req.params.id);
      res.json({ success: true, settings });
    } catch (err: any) {
      console.error('[API Error] DELETE /api/admin/deposit-markets/:id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.put('/api/admin/withdrawal-methods/:id', (req: Request, res: Response) => {
    try {
      const settings = db.updateWithdrawalMethod(req.params.id, req.body || {});
      res.json({ success: true, settings });
    } catch (err: any) {
      console.error('[API Error] PUT /api/admin/withdrawal-methods/:id:', err?.message || err);
      res.status(400).json({ error: err.message });
    }
  });

  app.get('/api/admin/banners', (_req: Request, res: Response) => {
    res.json({ banners: db.getBanners() });
  });

  app.post('/api/admin/banners', (req: Request, res: Response) => {
    try {
      if (!Array.isArray(req.body?.banners)) {
        return res.status(400).json({ error: 'Valid banners array is required.' });
      }
      const banners = db.updateBanners(req.body.banners);
      res.json({ success: true, banners });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/banners:', err?.message || err);
      res.status(400).json({ error: err?.message || 'Failed to update banners' });
    }
  });

  app.get('/api/admin/videos', (_req: Request, res: Response) => {
    res.json({ videos: db.getVideoBanners() });
  });

  app.post('/api/admin/videos', (req: Request, res: Response) => {
    try {
      if (!Array.isArray(req.body?.videos)) {
        return res.status(400).json({ error: 'Valid videos array is required.' });
      }
      const videos = db.updateVideoBanners(req.body.videos);
      res.json({ success: true, videos });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/videos:', err?.message || err);
      res.status(400).json({ error: err?.message || 'Failed to update video banners' });
    }
  });

  app.get('/api/admin/audit-logs', (_req: Request, res: Response) => {
    res.json({ logs: db.getAuditLogs() });
  });

  app.get('/api/admin/notifications', (_req: Request, res: Response) => {
    res.json({
      logs: db.getAllNotificationLogs(),
      providers: getNotificationProviderStatus(),
      webhookPath: '/api/webhooks/push-notifications'
    });
  });

  app.get('/api/admin/apk/info', (_req: Request, res: Response) => {
    try {
      hooks.ensureApkSynced?.(PROJECT_ROOT);
      if (hooks.getApkSummary) {
        return res.json({ success: true, apk: hooks.getApkSummary(PROJECT_ROOT) });
      }
      return res.json({
        success: true,
        apk: { exists: false, runtime: 'serverless' }
      });
    } catch (err: any) {
      console.error('[API Error] GET /api/admin/apk/info:', err?.message || err);
      res.status(500).json({ error: err.message || 'Could not inspect APK status' });
    }
  });

  app.post('/api/admin/apk/sync', (_req: Request, res: Response) => {
    try {
      if (!hooks.syncApk) {
        return res.status(501).json({
          error: 'APK rebuild is only available on the full Node server runtime.'
        });
      }
      const apk = hooks.syncApk(PROJECT_ROOT);
      res.json({ success: true, apk });
    } catch (err: any) {
      console.error('[API Error] POST /api/admin/apk/sync:', err?.message || err);
      res.status(500).json({ error: err.message || 'APK sync failed' });
    }
  });

  app.post('/api/admin/reset-demo', (_req: Request, res: Response) => {
    res.json({ success: true, message: 'Database state healthy', db: db.getStorageDiagnostics() });
  });

  // Ensure unmatched /api/* routes return clean JSON 404 rather than HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  return app;
}
