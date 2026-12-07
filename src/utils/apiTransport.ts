import {
  getOnlineApiCandidateUrls,
  getPublicAppBaseUrl,
  isNonPublicOrigin,
  setCachedPublicAppUrl
} from './publicUrl';
import { handleNativeApiRequest } from './nativeBackend';

let interceptorInstalled = false;
let transportMode: 'online' | 'local-fallback' = 'online';
let lastProbeAt = 0;
const PROBE_COOLDOWN_MS = 30000;

function setTransportMode(nextMode: 'online' | 'local-fallback'): void {
  const changed = transportMode !== nextMode;
  transportMode = nextMode;
  if (changed && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('ceg-transport-mode', { detail: { mode: nextMode } }));
    } catch {
      // ignore event dispatch errors in restricted environments
    }
  }
}

export function isUsingLocalNativeBackend(): boolean {
  return transportMode === 'local-fallback';
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = (window as any).Capacitor;
    if (cap) {
      if (typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
        return true;
      }
      if (typeof cap.getPlatform === 'function') {
        const platform = cap.getPlatform();
        if (platform === 'android' || platform === 'ios') {
          return true;
        }
      }
    }
    const protocol = window.location?.protocol || '';
    if (protocol === 'capacitor:' || protocol === 'file:') {
      return true;
    }
  } catch {
    // ignore detection errors
  }
  return false;
}

function setCachedRemoteApiBase(url: string): void {
  if (typeof window === 'undefined' || !url) return;
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed || isNonPublicOrigin(trimmed) || !/^https?:\/\//i.test(trimmed)) return;
  try {
    window.localStorage.setItem('ceg_api_base_url', trimmed);
  } catch {
    // ignore storage errors
  }
  setCachedPublicAppUrl(trimmed);
}

export function getRemoteApiBaseUrl(): string {
  try {
    const envBase = (import.meta as any)?.env?.VITE_API_BASE_URL;
    if (typeof envBase === 'string' && envBase.trim() && !isNonPublicOrigin(envBase)) {
      return envBase.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore
  }

  if (isCapacitorNative()) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      const origin = window.location.origin.replace(/\/+$/, '');
      if (/^https?:\/\//i.test(origin) && !isNonPublicOrigin(origin)) {
        return origin;
      }
    }
    const candidates = getOnlineApiCandidateUrls();
    return candidates[0] || getPublicAppBaseUrl();
  }

  return '';
}

export function hasRemoteApiBase(): boolean {
  return Boolean(getRemoteApiBaseUrl());
}

function extractApiPath(input: RequestInfo | URL): string | null {
  let rawUrl = '';
  if (typeof input === 'string') {
    rawUrl = input;
  } else if (input instanceof URL) {
    rawUrl = input.toString();
  } else if (typeof Request !== 'undefined' && input instanceof Request) {
    rawUrl = input.url;
  }

  if (!rawUrl) return null;

  if (rawUrl.startsWith('/api/')) {
    return rawUrl;
  }

  try {
    if (typeof window !== 'undefined') {
      const parsed = new URL(rawUrl, window.location.origin);
      if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
        return parsed.pathname + parsed.search;
      }
    }
  } catch {
    // ignore
  }

  return null;
}

const nativeFetchRef =
  typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
    ? globalThis.fetch.bind(globalThis)
    : undefined;

async function fetchWithTimeout(
  baseFetch: typeof fetch,
  targetUrl: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = 15000
): Promise<Response> {
  if (init?.signal || typeof AbortController === 'undefined') {
    return baseFetch(targetUrl, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await baseFetch(targetUrl, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function isHtmlOrGatewayFailure(res: Response): boolean {
  if (res.type === 'opaqueredirect' || res.status === 0 || (res.status >= 300 && res.status < 400)) {
    return true;
  }
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return res.status >= 502 || ct.includes('text/html');
}

function buildOnlineErrorResponse(message: string, status = 503): Response {
  return new Response(
    JSON.stringify({
      error: message,
      offline: true
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/json'
      }
    }
  );
}

function getNativeCandidateUrls(): string[] {
  const urls: string[] = [];
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    if (/^https?:\/\//i.test(origin) && !isNonPublicOrigin(origin)) {
      urls.push(origin);
    }
  }
  for (const candidate of getOnlineApiCandidateUrls()) {
    if (!urls.includes(candidate)) {
      urls.push(candidate);
    }
  }
  return urls;
}

export async function probeOnlineApiBaseUrl(): Promise<string> {
  const baseFetch =
    nativeFetchRef ||
    (typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : undefined);
  if (!baseFetch) return getRemoteApiBaseUrl();

  if (!isCapacitorNative()) {
    setTransportMode('online');
    return '';
  }

  lastProbeAt = Date.now();
  const candidates = getNativeCandidateUrls();
  if (candidates.length === 0) {
    setTransportMode('local-fallback');
    return getRemoteApiBaseUrl();
  }

  try {
    const workingBase = await Promise.any(
      candidates.map(async (base) => {
        const res = await fetchWithTimeout(
          baseFetch,
          `${base}/api/health`,
          { method: 'GET', redirect: 'manual' },
          4500
        );
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('application/json')) {
          return base;
        }
        throw new Error('Not JSON health response');
      })
    );
    setTransportMode('online');
    setCachedRemoteApiBase(workingBase);
    return workingBase;
  } catch {
    setTransportMode('local-fallback');
    return getRemoteApiBaseUrl();
  }
}

function getStoredUserAuthHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    if (window.localStorage.getItem('ceg_logged_out') === '1') return {};
    const out: Record<string, string> = {};
    const token = window.localStorage.getItem('ceg_current_user_token');
    const userId = window.localStorage.getItem('ceg_current_user_id');
    if (token && token.trim()) out['x-user-session'] = token.trim();
    if (userId && userId.trim()) out['x-user-id'] = userId.trim();
    return out;
  } catch {
    return {};
  }
}

function mergeSessionHeaders(existingHeaders?: HeadersInit): HeadersInit | undefined {
  const sessionHeaders = getStoredUserAuthHeaders();
  if (!sessionHeaders['x-user-session'] && !sessionHeaders['x-user-id']) {
    return existingHeaders;
  }
  if (typeof Headers !== 'undefined') {
    const merged = new Headers(existingHeaders || undefined);
    if (sessionHeaders['x-user-session'] && !merged.has('x-user-session')) {
      merged.set('x-user-session', sessionHeaders['x-user-session']);
    }
    if (sessionHeaders['x-user-id'] && !merged.has('x-user-id')) {
      merged.set('x-user-id', sessionHeaders['x-user-id']);
    }
    return merged;
  }
  return {
    ...sessionHeaders,
    ...(existingHeaders as Record<string, string> | undefined)
  };
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const baseFetch =
    nativeFetchRef ||
    (typeof window !== 'undefined' && typeof window.fetch === 'function' ? window.fetch.bind(window) : undefined);

  const apiPath = extractApiPath(input);
  if (!apiPath) {
    if (!baseFetch) {
      throw new Error('Fetch API is unavailable in this environment.');
    }
    return baseFetch(input, init);
  }

  const headersWithSession = mergeSessionHeaders(init?.headers);
  const native = isCapacitorNative();

  if (!native) {
    if (!baseFetch) {
      return buildOnlineErrorResponse('Network transport unavailable. Please connect to the internet.');
    }

    const remoteBase = getRemoteApiBaseUrl();
    const attemptTargets = remoteBase ? [`${remoteBase}${apiPath}`, apiPath] : [apiPath, apiPath];

    for (let idx = 0; idx < attemptTargets.length; idx++) {
      const target = attemptTargets[idx];
      const isSameOrigin = target.startsWith('/');
      const requestInit: RequestInit = {
        ...init,
        headers: headersWithSession,
        credentials: init?.credentials || (isSameOrigin ? 'same-origin' : 'omit')
      };

      try {
        const res = await fetchWithTimeout(baseFetch, target, requestInit, 15000);
        if (!isHtmlOrGatewayFailure(res)) {
          setTransportMode('online');
          return res;
        }
      } catch {
        // Retry next attempt after brief pause
      }

      if (idx === 0) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }

    return buildOnlineErrorResponse(
      'Unable to reach the backend server right now. Please check your connection and try again.'
    );
  }

  // Native Capacitor APK: if recent probe confirmed remote hosts are behind interactive auth proxy or offline,
  // respond immediately via built-in engine instead of blocking Sign-In / Wallet actions with repeated multi-second timeouts.
  const recentlyProbedLocal =
    transportMode === 'local-fallback' &&
    lastProbeAt > 0 &&
    Date.now() - lastProbeAt < PROBE_COOLDOWN_MS;

  if (baseFetch && !recentlyProbedLocal) {
    const candidates = getNativeCandidateUrls();
    for (const base of candidates) {
      try {
        const isCurrentOrigin =
          typeof window !== 'undefined' &&
          window.location?.origin?.replace(/\/+$/, '') === base;
        const response = await fetchWithTimeout(
          baseFetch,
          `${base}${apiPath}`,
          {
            ...init,
            headers: headersWithSession,
            redirect: 'manual',
            credentials: init?.credentials || (isCurrentOrigin ? 'include' : 'omit')
          },
          8000
        );
        if (isHtmlOrGatewayFailure(response)) {
          continue;
        }
        setTransportMode('online');
        lastProbeAt = Date.now();
        setCachedRemoteApiBase(base);
        return response;
      } catch {
        // Try next live online endpoint
      }
    }
    lastProbeAt = Date.now();
  }

  setTransportMode('local-fallback');
  return handleNativeApiRequest(apiPath, { ...init, headers: headersWithSession });
}

export function installApiFetchInterceptor(): void {
  if (interceptorInstalled || typeof window === 'undefined') {
    return;
  }
  interceptorInstalled = true;

  const remoteBase = getRemoteApiBaseUrl();
  if (!isCapacitorNative() && !remoteBase) {
    return;
  }

  try {
    const desc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (desc && !desc.configurable && !desc.writable) {
      return;
    }
    Object.defineProperty(window, 'fetch', {
      value: apiFetch,
      configurable: true,
      writable: true
    });
  } catch {
    // Gracefully skip if host environment exposes read-only getter for window.fetch; apiFetch handles all calls directly.
  }
}
