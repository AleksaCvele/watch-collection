import { useEffect, useState, useSyncExternalStore } from 'react';

/** Current time, refreshed every `ms` milliseconds. */
export function useNow(ms = 1000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

// --- Hash routing -----------------------------------------------------------

export type Route =
  | { name: 'collection' }
  | { name: 'checks' }
  | { name: 'new' }
  | { name: 'watch'; id: string }
  | { name: 'edit'; id: string };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'checks') return { name: 'checks' };
  if (parts[0] === 'new') return { name: 'new' };
  if (parts[0] === 'watch' && parts[1]) return parts[2] === 'edit' ? { name: 'edit', id: parts[1] } : { name: 'watch', id: parts[1] };
  return { name: 'collection' };
}

function subscribeHash(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash);
  return parse(hash);
}

export function navigate(path: string) {
  window.location.hash = path;
}

// --- Installing as an app -------------------------------------------------------

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferredInstall: InstallPromptEvent | null = null;
const installListeners = new Set<() => void>();
const emitInstall = () => installListeners.forEach((l) => l());

if (typeof window !== 'undefined') {
  // Chrome/Edge/Android: keep the event so our own Install button can show the prompt.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e as InstallPromptEvent;
    emitInstall();
  });
  window.addEventListener('appinstalled', () => {
    deferredInstall = null;
    emitInstall();
  });
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIOS(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function useInstall() {
  const canPrompt = useSyncExternalStore(
    (cb) => {
      installListeners.add(cb);
      return () => installListeners.delete(cb);
    },
    () => deferredInstall !== null,
  );
  return {
    canPrompt,
    standalone: isStandalone(),
    ios: isIOS(),
    install: async () => {
      const e = deferredInstall;
      if (!e) return;
      await e.prompt();
      await e.userChoice.catch(() => undefined);
      deferredInstall = null;
      emitInstall();
    },
  };
}

// --- Toasts -------------------------------------------------------------------

export interface Toast {
  id: number;
  message: string;
  undo?: () => void;
}

let toasts: Toast[] = [];
const toastListeners = new Set<() => void>();
let nextToast = 1;

function emitToasts() {
  toastListeners.forEach((l) => l());
}

export function toast(message: string, undo?: () => void) {
  const t = { id: nextToast++, message, undo };
  toasts = [...toasts.slice(-2), t];
  emitToasts();
  setTimeout(() => dismissToast(t.id), 6000);
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emitToasts();
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (cb) => {
      toastListeners.add(cb);
      return () => toastListeners.delete(cb);
    },
    () => toasts,
  );
}
