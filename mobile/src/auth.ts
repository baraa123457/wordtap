import 'react-native-url-polyfill/auto';
import { createClient, processLock, type Session, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { SITE, SHARE_GROUP, SUPABASE_URL, SUPABASE_ANON_KEY, IOS_SHARE_ENABLED } from './config';

// Supabase PKCE requires cryptographically strong entropy and SHA-256. Hermes may not
// expose all WebCrypto functions, so fill only the missing primitives using Expo Crypto.
if (!globalThis.crypto?.getRandomValues || !globalThis.crypto?.subtle?.digest) {
  const prior = globalThis.crypto as { getRandomValues?: typeof globalThis.crypto.getRandomValues; randomUUID?: typeof globalThis.crypto.randomUUID; subtle?: Partial<SubtleCrypto> } | undefined;
  const replacement = {
    getRandomValues: prior?.getRandomValues?.bind(prior) ?? Crypto.getRandomValues,
    randomUUID: prior?.randomUUID?.bind(prior) ?? Crypto.randomUUID,
    subtle: prior?.subtle?.digest ? prior.subtle : {
      digest: (algorithm: string, data: BufferSource) => {
        if (algorithm !== 'SHA-256') throw new Error('Unsupported digest');
        return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
      }
    }
  };
  Object.defineProperty(globalThis, 'crypto', { value: replacement, configurable: true });
}

const baseOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
const sharedOptions = { ...baseOptions, accessGroup: SHARE_GROUP };

function secureAdapter(options: SecureStore.SecureStoreOptions) {
  // Avoid platform keychain value-size limits; publish the manifest only after writing every chunk.
  async function getManifest(key: string) {
    const raw = await SecureStore.getItemAsync(key + '.manifest', options);
    if (!raw) return null;
    try {
      const m = JSON.parse(raw) as { generation: string; count: number };
      return /^[a-f0-9-]+$/.test(m.generation) && Number.isInteger(m.count) && m.count > 0 && m.count <= 200 ? m : null;
    } catch { return null; }
  }
  async function removeChunks(key: string, m: { generation: string; count: number } | null) {
    if (m) await Promise.all(Array.from({ length: m.count }, (_, i) =>
      SecureStore.deleteItemAsync(key + '.' + m.generation + '.' + i, options)));
  }
  return {
    async getItem(key: string) {
      const m = await getManifest(key);
      if (!m) return null;
      const chunks = await Promise.all(Array.from({ length: m.count }, (_, i) =>
        SecureStore.getItemAsync(key + '.' + m.generation + '.' + i, options)));
      return chunks.some(c => c === null) ? null : chunks.join('');
    },
    async setItem(key: string, value: string) {
      const old = await getManifest(key);
      const points = Array.from(value);
      const chunks: string[] = [];
      for (let i = 0; i < points.length; i += 400) chunks.push(points.slice(i, i + 400).join(''));
      if (!chunks.length) chunks.push('');
      if (chunks.length > 200) throw new Error("Session is too large to store securely.");
      const generation = Crypto.randomUUID();
      const manifest = { generation, count: chunks.length };
      try {
        await Promise.all(chunks.map((part, i) => SecureStore.setItemAsync(key + '.' + generation + '.' + i, part, options)));
        await SecureStore.setItemAsync(key + '.manifest', JSON.stringify(manifest), options);
      } catch (error) { await removeChunks(key, manifest).catch(() => undefined); throw error; }
      await removeChunks(key, old).catch(() => undefined);
    },
    async removeItem(key: string) {
      const old = await getManifest(key);
      await SecureStore.deleteItemAsync(key + '.manifest', options);
      await removeChunks(key, old);
    }
  };
}
const nativeStorage = secureAdapter(baseOptions);
const shareStorage = secureAdapter(sharedOptions);
const SHARE_KEY = 'wordtap-share-session';
const OWNER_KEY = 'wordtap-share-owner';

function client(storage: ReturnType<typeof secureAdapter>, storageKey: string) {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { storage, storageKey, persistSession: true, autoRefreshToken: false,
      detectSessionInUrl: false, flowType: 'pkce', lock: processLock }
  });
}
let main: SupabaseClient | undefined;
let share: SupabaseClient | undefined;
export const mainClient = () => main ??= client(nativeStorage, 'wordtap-mobile-session');
export const shareClient = () => share ??= client(shareStorage, SHARE_KEY);

export function temporaryClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' }
  });
}

export async function independentSession(accessToken: string): Promise<Session> {
  const response = await fetch(SITE + '/api/auth/desktop-token', {
    method: 'POST', headers: { Authorization: 'Bearer ' + accessToken }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || typeof body.token_hash !== 'string') throw new Error(body.error || 'Could not connect WordTap. Try again.');
  const temp = temporaryClient();
  const { data, error } = await temp.auth.verifyOtp({ type: 'magiclink', token_hash: body.token_hash });
  if (error || !data.session) throw new Error(error?.message || 'Connection expired. Try again.');
  return data.session;
}

export async function connectShare(session: Session, force = false): Promise<void> {
  if (Platform.OS !== 'ios' || !IOS_SHARE_ENABLED) return;
  const owner = await SecureStore.getItemAsync(OWNER_KEY, sharedOptions);
  if (!force && owner === session.user.id) return;
  await disconnectShare();
  const separate = await independentSession(session.access_token);
  if (separate.user.id !== session.user.id) throw new Error('Account mismatch.');
  // The extension owns its own refresh token; the main app does not refresh it in the background.
  const { error } = await shareClient().auth.setSession({
    access_token: separate.access_token, refresh_token: separate.refresh_token
  });
  if (error) throw error;
  await SecureStore.setItemAsync(OWNER_KEY, session.user.id, sharedOptions);
}

export async function disconnectShare(): Promise<void> {
  if (Platform.OS !== 'ios' || !IOS_SHARE_ENABLED) return;
  try { await shareClient().auth.signOut({ scope: 'local' }); }
  finally {
    await shareStorage.removeItem(SHARE_KEY);
    await SecureStore.deleteItemAsync(OWNER_KEY, sharedOptions);
  }
}
