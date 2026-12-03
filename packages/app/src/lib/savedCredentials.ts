import { safeStorage } from '@shared/lib/storage';

/**
 * "Saved accounts" on the login screen: phone number, name and password of recent accounts, so
 * picking one fills the whole form.
 *
 * The password is never stored as text. It is encrypted with AES-GCM using a device key that is
 * generated once, kept in IndexedDB and marked non-extractable (the key bytes cannot be read back
 * out), so a copy of localStorage alone does not reveal it. Older builds stored a base64 `secret`;
 * those entries are wiped on first read.
 */
export interface SavedCredential {
  identifier: string;
  name?: string;
}

interface StoredAccount {
  identifier: string;
  name?: string;
  /** Encrypted password: base64 IV and ciphertext. */
  enc?: { iv: string; data: string };
}

const KEY = 'aanganos.savedCredentials';
const KEY_DB = 'aanganos-keys';
const KEY_STORE = 'keys';
const KEY_ID = 'saved-credentials';

function read(): StoredAccount[] {
  const raw = safeStorage.getJson<unknown>(KEY, []);
  if (!Array.isArray(raw)) return [];
  const list = raw
    .filter((c): c is StoredAccount => !!c && typeof (c as { identifier?: unknown }).identifier === 'string')
    .map((c) => ({
      identifier: c.identifier,
      ...(c.name ? { name: c.name } : {}),
      ...(c.enc?.iv && c.enc?.data ? { enc: { iv: c.enc.iv, data: c.enc.data } } : {}),
    }));
  // Wipe plain-text passwords saved by older builds.
  if (raw.some((c) => c && typeof c === 'object' && 'secret' in c)) safeStorage.setJson(KEY, list);
  return list;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** The device key; created on first use. Null when the WebView has no Web Crypto / IndexedDB. */
async function deviceKey(): Promise<CryptoKey | null> {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) return null;
  try {
    const open = indexedDB.open(KEY_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(KEY_STORE);
    const db = await request(open);
    const existing = await request(db.transaction(KEY_STORE, 'readonly').objectStore(KEY_STORE).get(KEY_ID));
    if (existing instanceof CryptoKey) return existing;
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await request(db.transaction(KEY_STORE, 'readwrite').objectStore(KEY_STORE).put(key, KEY_ID));
    return key;
  } catch {
    return null;
  }
}

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (text: string) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));

export function getSavedCredentials(): SavedCredential[] {
  return read().map((c) => ({ identifier: c.identifier, ...(c.name ? { name: c.name } : {}) }));
}

/** The saved password for an account, or '' when none was saved or it cannot be decrypted. */
export async function getSavedPassword(identifier: string): Promise<string> {
  const enc = read().find((c) => c.identifier === identifier.trim())?.enc;
  if (!enc) return '';
  const key = await deviceKey();
  if (!key) return '';
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(enc.iv) }, key, fromB64(enc.data));
    return new TextDecoder().decode(plain);
  } catch {
    return '';
  }
}

/** Remember an account (most recent first, max 5). The password is stored encrypted. */
export async function saveCredential(cred: SavedCredential & { password?: string }): Promise<void> {
  const id = cred.identifier.trim();
  if (!id) return;
  let enc: StoredAccount['enc'];
  const key = cred.password ? await deviceKey() : null;
  if (key && cred.password) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(cred.password));
    enc = { iv: toB64(iv), data: toB64(new Uint8Array(data)) };
  }
  const all = read();
  // Signed in with the PIN (no password given): keep the password saved earlier.
  enc ??= all.find((c) => c.identifier === id)?.enc;
  const list = all.filter((c) => c.identifier !== id);
  list.unshift({ identifier: id, ...(cred.name ? { name: cred.name } : {}), ...(enc ? { enc } : {}) });
  safeStorage.setJson(KEY, list.slice(0, 5));
}

export function removeCredential(identifier: string): void {
  safeStorage.setJson(KEY, read().filter((c) => c.identifier !== identifier.trim()));
}
