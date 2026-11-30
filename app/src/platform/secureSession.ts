// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Supabase session storage (JOIN-5, signed in for months): Building Blocks' encrypted store (BBI-12, R129). Sessions can
// exceed SecureStore's ~2 KB comfort limit, so the session JSON is AES-256-GCM encrypted into AsyncStorage and only the
// 32-byte key lives in the Keychain / Keystore. Hearth's names stay as they were: blob `hs_<item>`, key `hk_<item>`
// (prefix `h`), so a phone that is already signed in stays signed in.
import { asyncStorageKV, createSecureSessionStorage, secureStoreKeys } from '@holroyd/building-blocks/platform';

export const secureSessionStorage = createSecureSessionStorage({
  kv: asyncStorageKV,
  keys: secureStoreKeys(),
  prefix: 'h',
});
