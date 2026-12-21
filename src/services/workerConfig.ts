/**
 * Runtime configuration for the Jaraqeh Cloudflare Worker backend (`jaraqeh-api`).
 * NEVER store APINEX_API_KEY in frontend config or localStorage.
 */
const WORKER_URL_STORAGE_KEY = 'jaraqeh_worker_url_v1';

export const DEFAULT_WORKER_URL = 'https://jaraqeh-api.hh09981960321.workers.dev';

// Can be overridden at build time via VITE_JARAQEH_API_URL
const BUILD_TIME_WORKER_URL = (
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_JARAQEH_API_URL ??
  DEFAULT_WORKER_URL
)
  .trim()
  .replace(/\/+$/, '');

export function getWorkerBaseUrl(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(WORKER_URL_STORAGE_KEY)?.trim().replace(/\/+$/, '');
      if (saved) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return BUILD_TIME_WORKER_URL;
}

export function setWorkerBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = url.trim().replace(/\/+$/, '');
    if (!clean) window.localStorage.removeItem(WORKER_URL_STORAGE_KEY);
    else window.localStorage.setItem(WORKER_URL_STORAGE_KEY, clean);
  } catch {
    // ignore storage errors
  }
}

export interface WorkerHealthStatus {
  ok: boolean;
  configured: boolean;
  hasApiKey: boolean;
  modelsCount?: number;
  error?: string;
}

export async function checkWorkerHealth(explicitUrl?: string): Promise<WorkerHealthStatus> {
  const baseUrl = (explicitUrl ?? getWorkerBaseUrl()).trim().replace(/\/+$/, '');
  if (!baseUrl) {
    return {
      ok: false,
      configured: false,
      hasApiKey: false,
      error: 'آدرس Cloudflare Worker هنوز تنظیم نشده است.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${baseUrl}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        ok: false,
        configured: true,
        hasApiKey: false,
        error: `پاسخ نامعتبر از Worker (HTTP ${res.status})`,
      };
    }
    const json = (await res.json()) as {
      ok?: boolean;
      hasApiKey?: boolean;
      modelsCount?: number;
    };
    return {
      ok: Boolean(json.ok),
      configured: true,
      hasApiKey: Boolean(json.hasApiKey),
      modelsCount: json.modelsCount,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      hasApiKey: false,
      error: err instanceof Error ? err.message : 'عدم دسترسی به Worker',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
