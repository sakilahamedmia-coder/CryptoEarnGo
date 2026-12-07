import type { Request, Response } from 'express';
import { createApiApp } from '../server/apiApp.js';

export const config = {
  maxDuration: 30
};

const apiApp = createApiApp();

function normalizeServerlessUrl(rawUrl: string | undefined): string {
  const input = rawUrl || '/api/health';
  try {
    const parsed = new URL(input, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__path');
    parsed.searchParams.delete('__path');

    if (rewrittenPath) {
      const cleaned = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
      if (cleaned.startsWith('/api/') || cleaned === '/api' || cleaned.startsWith('/downloads/')) {
        const qs = parsed.searchParams.toString();
        return qs ? `${cleaned}?${qs}` : cleaned;
      }
    }

    return parsed.pathname + parsed.search;
  } catch {
    return input;
  }
}

export default function handler(req: Request, res: Response) {
  req.url = normalizeServerlessUrl(req.url);
  return apiApp(req, res);
}
