import { useEffect, useState } from 'react';
import { menu, tokenStore } from '@shared/services';
import type { MenuNode } from '@shared/api/menu';
import { safeStorage } from '@shared/lib/storage';

// Module-level cache: the menu is per-user and changes rarely, so fetch it ONCE and reuse it across
// every screen/mount. This prevents the "all tiles flash then filter" effect — without a cache,
// each Home/Services mount re-fetched and briefly showed the fallback (full catalog) before the
// permission-filtered menu arrived. Cleared on logout via resetMenuCache().
// The last menu is also kept on the device, so after the app was closed Home shows its tiles at once
// (and starts its widget calls) while the startup call refreshes it. `fresh` = loaded this run.
const STORAGE_KEY = 'aanganos.menuCache';
interface StoredMenu { userId: string; items: MenuNode[] }

function currentUserId(): string | null {
  return tokenStore.getAccessToken() ? tokenStore.getUser<{ id?: string }>()?.id ?? null : null;
}

function readStored(): MenuNode[] | null {
  const userId = currentUserId();
  const stored = safeStorage.getJson<StoredMenu | null>(STORAGE_KEY, null);
  return userId && stored?.userId === userId && Array.isArray(stored.items) && stored.items.length > 0 ? stored.items : null;
}

function store(items: MenuNode[]): void {
  const userId = currentUserId();
  if (userId && items.length > 0) safeStorage.setJson(STORAGE_KEY, { userId, items } satisfies StoredMenu);
}

let cache: MenuNode[] | null = readStored();
let fresh = false;
let inflight: Promise<MenuNode[]> | null = null;
const subscribers = new Set<() => void>();

function notify() {
  for (const fn of subscribers) fn();
}

export function resetMenuCache(): void {
  cache = null;
  fresh = false;
  inflight = null;
  safeStorage.remove(STORAGE_KEY);
  notify();
}

// While the startup bootstrap (which includes the menu) is in flight, wait for it instead of
// sending a separate GET /menu.
let pendingSource: Promise<unknown> | null = null;

/** The bootstrap call registers itself here; when it resolves it primes the cache. */
export function waitForMenuFrom(promise: Promise<unknown>): void {
  pendingSource = promise;
  void promise.catch(() => undefined).finally(() => { if (pendingSource === promise) pendingSource = null; });
}

/** Fill the cache from the bootstrap response. */
export function primeMenuCache(items: MenuNode[]): void {
  cache = items;
  fresh = true;
  inflight = null;
  store(items);
  notify();
}

async function loadMenu(): Promise<MenuNode[]> {
  if (cache && fresh) return cache;
  if (pendingSource) {
    await pendingSource.catch(() => undefined);
    if (cache && fresh) return cache;
  }
  if (!inflight) {
    inflight = menu
      .get()
      .then((items) => {
        cache = items;
        fresh = true;
        inflight = null;
        store(items);
        notify();
        return items;
      })
      .catch(() => {
        inflight = null;
        return cache ?? [];
      });
  }
  return inflight;
}

export function useMenu(fallback: MenuNode[] = []): { items: MenuNode[]; loading: boolean } {
  const [items, setItems] = useState<MenuNode[] | null>(cache);

  useEffect(() => {
    let active = true;
    const sync = () => { if (active) setItems(cache); };
    subscribers.add(sync);
    if (!fresh) {
      void loadMenu().then(() => { if (active) setItems(cache); });
    }
    return () => { active = false; subscribers.delete(sync); };
  }, []);

  const resolved = items && items.length > 0 ? items : fallback;
  return { items: resolved, loading: cache === null };
}
