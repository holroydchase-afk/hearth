// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBI-12 (docs/product/SPEC-BB-SMALL.md, R129): the session store is Building Blocks' code, and a session sealed by the
// build before the switch still opens. Old values are made here with the old on-disk format written out by hand
// (independent of Building Blocks), so one wrong character in a key or database name fails a test.
import { gcm } from '@noble/ciphers/aes.js';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { secureSessionStorage } from '../secureSession';

const SESSION = JSON.stringify({
  access_token: 'old-access-AAA',
  refresh_token: 'old-refresh-BBB',
  user: { id: 'u-old' },
});
// Every item name Hearth stores through this store (sessions, messenger identity and groups, media keys). None has an
// underscore, so Building Blocks' injective key names leave Hearth's Keychain names alone.
const NAMES = [
  'sb-abcdefgh-auth-token',
  'sb-abcdefgh-auth-token-user',
  'chat.identity.6f1c2a90-1111-4abc-8def-0123456789ab',
  'chat.group.u1.c1',
];

const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');

describe('BBI-12 native: a session sealed by the old build still opens', () => {
  it.each(NAMES)('BBI-12 reads %s written the old way (hs_ blob, hk_ key)', async (name) => {
    const key = new Uint8Array(32).map((_, i) => (i * 7 + 3) & 255);
    const nonce = new Uint8Array(12).map((_, i) => 200 - i);
    const ct = gcm(key, nonce).encrypt(new TextEncoder().encode(SESSION));
    const out = new Uint8Array(12 + ct.length);
    out.set(nonce);
    out.set(ct, 12);
    await SecureStore.setItemAsync(`hk_${name}`, b64(key));
    await AsyncStorage.setItem(`hs_${name}`, b64(out));
    await expect(secureSessionStorage.getItem(name)).resolves.toBe(SESSION);
  });
  it.each(NAMES)('BBI-12 writes %s where the old build read it (hs_ and hk_)', async (name) => {
    await secureSessionStorage.setItem(name, SESSION);
    const key = await SecureStore.getItemAsync(`hk_${name}`);
    const blob = await AsyncStorage.getItem(`hs_${name}`);
    expect(key && Buffer.from(key, 'base64').length).toBe(32);
    const raw = Buffer.from(blob!, 'base64');
    const plain = gcm(Buffer.from(key!, 'base64'), raw.subarray(0, 12)).decrypt(raw.subarray(12));
    expect(new TextDecoder().decode(plain)).toBe(SESSION);
  });
  it('BBI-12 removeItem deletes the old-named blob and key', async () => {
    await secureSessionStorage.setItem(NAMES[0]!, SESSION);
    await secureSessionStorage.removeItem(NAMES[0]!);
    expect(await AsyncStorage.getItem(`hs_${NAMES[0]}`)).toBeNull();
    expect(await SecureStore.getItemAsync(`hk_${NAMES[0]}`)).toBeNull();
  });
});

describe('BBI-12 web: Hearth names are kept', () => {
  const web = () => require('../secureSession.web');
  it('BBI-12 the key database is still hearth.session, store keys, key id seal', async () => {
    const opened: string[] = [];
    const stores: string[] = [];
    const idb = {
      open: (name: string) => {
        opened.push(name);
        const req: Record<string, unknown> = {};
        const db = {
          createObjectStore: (s: string) => {
            stores.push(s);
          },
          transaction: () => {
            throw new Error('stop');
          },
        };
        req.result = db;
        setTimeout(() => {
          (req.onupgradeneeded as () => void)?.();
          (req.onsuccess as () => void)?.();
        }, 0);
        return req;
      },
    } as unknown as IDBFactory;
    await web()
      .indexedDbKeyStore(idb)
      .get()
      .catch(() => undefined);
    expect(opened).toEqual(['hearth.session']);
    expect(stores).toEqual(['keys']);
  });
  it('BBI-12 a session sealed by the old web build opens (hs.<name> in localStorage, name bound as extra data)', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const name = 'sb-abcdefgh-auth-token';
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: new TextEncoder().encode(name) },
        key,
        new TextEncoder().encode(SESSION),
      ),
    );
    const out = new Uint8Array(12 + ct.length);
    out.set(nonce);
    out.set(ct, 12);
    const m = new Map<string, string>([[`hs.${name}`, b64(out)]]);
    const ls = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
    const g = globalThis as unknown as { localStorage?: unknown };
    const old = g.localStorage;
    g.localStorage = ls;
    try {
      const s = web().createSecureSessionStorage({
        keys: { get: async () => key, put: async () => undefined, delete: async () => undefined },
      });
      await expect(s.getItem(name)).resolves.toBe(SESSION);
    } finally {
      g.localStorage = old;
    }
  });
  it('BBI-12 old plain-text sb-*-auth-token and chat.* values are still sealed on first use (legacy pattern kept)', async () => {
    const m = new Map<string, string>([
      ['sb-abcdefgh-auth-token', SESSION],
      ['chat.group.u1.c1', 'g'],
      ['hearth.easyView', 'on'],
    ]);
    const ls = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      key: (i: number) => [...m.keys()][i] ?? null,
      get length() {
        return m.size;
      },
    };
    const g = globalThis as unknown as { localStorage?: unknown };
    const old = g.localStorage;
    g.localStorage = ls;
    try {
      let key: CryptoKey | null = null;
      const s = web().createSecureSessionStorage({
        keys: {
          get: async () => key,
          put: async (k: CryptoKey) => {
            key = k;
          },
          delete: async () => {
            key = null;
          },
        },
      });
      await expect(s.getItem('sb-abcdefgh-auth-token')).resolves.toBe(SESSION);
      expect(m.has('sb-abcdefgh-auth-token')).toBe(false);
      expect(m.get('hearth.easyView')).toBe('on'); // not a session name: left alone
    } finally {
      g.localStorage = old;
    }
  });
});
