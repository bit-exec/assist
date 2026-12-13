import type { NativeFetchResult } from '../types/native';

export function isNativeDesktop(): boolean {
  return Boolean(typeof window !== 'undefined' && window.nativeBridge?.isDesktop);
}

export function isNativeMobile(): boolean {
  return Boolean(
    typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()
  );
}

export async function fetchLiveWebpage(url: string): Promise<NativeFetchResult> {
  if (!/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'Invalid URL' };
  }

  // Electron Desktop: full CORS-free fetch via Node.js main process
  if (typeof window !== 'undefined' && window.nativeBridge?.fetchUrl) {
    try {
      return await window.nativeBridge.fetchUrl(url);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Desktop fetch failed',
      };
    }
  }

  // Capacitor Mobile (with CapacitorHttp) or Browser fallback
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch = html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
    );
    const excerpt = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000);
    return {
      ok: true,
      url,
      title: titleMatch?.[1]?.trim(),
      description: descMatch?.[1]?.trim(),
      excerpt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Fetch blocked',
    };
  }
}

export async function sendNativeNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (typeof window !== 'undefined' && window.nativeBridge?.notify) {
    return window.nativeBridge.notify(title, body);
  }
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'granted') {
      new Notification(title, { body });
      return true;
    }
    if (Notification.permission === 'default') {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        new Notification(title, { body });
        return true;
      }
    }
  }
  return false;
}

export async function syncWindowIdentity(assistantName: string): Promise<void> {
  const clean = assistantName.trim() || 'V.Y.O.M.';
  if (typeof document !== 'undefined') {
    document.title = `${clean} — Personal Intelligence`;
  }
  if (typeof window !== 'undefined' && window.nativeBridge?.setAssistantName) {
    await window.nativeBridge.setAssistantName(clean);
  }
}
