// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBMED-1..3: crypto/aesGcm and crypto/media are Building Blocks' /crypto (docs/product/SPEC-BB-MEDIA.md).
// Red until app/src/crypto/{aesGcm,media}.ts re-export it (no copy of the cipher or the chunk format stays in Hearth).
import { readFileSync } from 'fs';
import { join } from 'path';
import * as bb from '@holroyd/building-blocks/crypto';
import * as hearthAes from '../aesGcm';
import * as hearthMedia from '../media';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('BBMED crypto switch', () => {
  it("BBMED-1 crypto/aesGcm exports are Building Blocks' own (same functions, one native-provider slot)", () => {
    for (const k of ['nobleAesGcm', 'webCryptoAesGcm', 'pickAesGcm', 'registerNativeAesGcm'] as const) {
      expect(hearthAes[k]).toBe(bb[k]);
    }
    // the slot is shared: registering through Hearth's path is seen by BB's picker
    const fake = { ...bb.nobleAesGcm, name: 'fake-native' };
    hearthAes.registerNativeAesGcm(fake);
    try {
      expect(bb.pickAesGcm().name).toBe('fake-native');
    } finally {
      hearthAes.registerNativeAesGcm(null);
    }
  });

  it("BBMED-2 crypto/media exports are Building Blocks' own, and the scheme name and chunk size did not change", () => {
    for (const k of [
      'encryptMedia',
      'decryptMedia',
      'encryptMediaAsync',
      'decryptMediaAsync',
      'encryptedSize',
    ] as const) {
      expect(hearthMedia[k]).toBe(bb[k]);
    }
    expect(hearthMedia.ENC_SCHEME).toBe('aes-256-gcm-chunked-v1');
    expect(hearthMedia.CHUNK_SIZE).toBe(64 * 1024);
  });

  it("BBMED-2 a file sealed by BB opens with Hearth's decryptMedia and the other way round (stored bytes stay readable)", async () => {
    const key = new Uint8Array(32).map((_, i) => i + 1);
    const plain = Uint8Array.from({ length: 64 * 1024 * 2 + 17 }, (_, i) => (i * 7) & 0xff);
    const a = await bb.encryptMediaAsync(plain, key);
    expect(Buffer.from(hearthMedia.decryptMedia(a, key))).toEqual(Buffer.from(plain));
    const b = hearthMedia.encryptMedia(plain, key);
    expect(Buffer.from(await bb.decryptMediaAsync(b, key))).toEqual(Buffer.from(plain));
  });

  it('BBMED-3 Hearth keeps no copy: both files are thin and import @holroyd/building-blocks, not @noble/ciphers', () => {
    for (const f of ['aesGcm.ts', 'media.ts']) {
      const src = read(f);
      expect(src).toContain('@holroyd/building-blocks/crypto');
      expect(src).not.toContain('@noble/ciphers');
      expect(src.split('\n').length).toBeLessThan(25);
    }
  });
});
