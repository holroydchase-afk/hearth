// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// HRT-WEB.1 (docs/product/SPEC-WEB-APP.md, WEB-APP-3..9): the web session store is Building Blocks' (BBI-12, R129):
// every value (the Supabase session, the messenger's MLS identity and group state) is sealed with AES-256-GCM
// (WebCrypto) into localStorage under `hs.<name>`, and the non-extractable key lives in IndexedDB database
// `hearth.session`. Hearth only supplies its names: the database, and the plain-text names an older build wrote
// (supabase-js session keys, the messenger store), which are sealed on first use.
import {
  createSecureSessionStorage as createStore,
  indexedDbKeyStore as idbKeyStore,
  type SecureSessionStorage,
  type SessionKeyStore,
} from '@holroyd/building-blocks/platform/secure-session.web';

export type { SecureSessionStorage, SessionKeyStore };

/** Names the old plain-text build wrote through this store (supabase-js session keys, the messenger store). */
const LEGACY = /^(sb-.+-auth-token(-.*)?|chat\..*)$/;

export function createSecureSessionStorage({ keys }: { keys: SessionKeyStore }): SecureSessionStorage {
  return createStore({ keys, legacyKeys: LEGACY });
}

/** The sealing key in IndexedDB database `hearth.session`, where the earlier build kept it. */
export function indexedDbKeyStore(idb?: IDBFactory): SessionKeyStore {
  return idbKeyStore(idb ?? (globalThis as { indexedDB?: IDBFactory }).indexedDB, 'hearth.session');
}

export const secureSessionStorage: SecureSessionStorage = createSecureSessionStorage({ keys: indexedDbKeyStore() });
