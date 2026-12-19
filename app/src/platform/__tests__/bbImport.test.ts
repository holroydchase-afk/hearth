// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBI-1..BBI-3, BBI-8: Hearth's generic platform files are Building Blocks' code
// (docs/product/SPEC-BB-IMPORT.md, PR1). Hearth keeps its import paths; the code is BB's.
import * as fs from 'fs';
import * as path from 'path';

const appRoot = path.resolve(__dirname, '../../..');
const pkg = JSON.parse(fs.readFileSync(path.join(appRoot, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(appRoot, 'package-lock.json'), 'utf8'));

describe('BBI-1 Hearth platform modules re-export Building Blocks (same identity)', () => {
  // Required lazily so a transform failure (BBI-3) fails each test with a clear message.
  const bb = () => require('@holroyd/building-blocks/platform');

  it('BBI-1 bytes.readBytes is BB readBytes', () => {
    expect(require('../bytes').readBytes).toBe(bb().readBytes);
  });
  it('BBI-1 bytes.web.readBytes is BB readBytes', () => {
    expect(require('../bytes.web').readBytes).toBe(bb().readBytes);
  });
  it('BBI-1 kv.memoryKV is BB memoryKV', () => {
    expect(require('../kv').memoryKV).toBe(bb().memoryKV);
  });
  it('BBI-1 storage.asyncStorageKV is BB asyncStorageKV', () => {
    expect(require('../storage').asyncStorageKV).toBe(bb().asyncStorageKV);
  });
  it('BBI-1 storage.web.asyncStorageKV is BB asyncStorageKV', () => {
    expect(require('../storage.web').asyncStorageKV).toBe(bb().asyncStorageKV);
  });
  it('BBI-1 haptics.haptic is BB haptic', () => {
    expect(require('../haptics').haptic).toBe(bb().haptic);
  });
  it('BBI-1 webStorage.webStorage and webKV are BB', () => {
    const m = require('../webStorage');
    expect(m.webStorage).toBe(bb().webStorage);
    expect(m.webKV).toBe(bb().webKV);
  });
});

describe('BBI-3 jest transforms the Building Blocks TS source', () => {
  it('BBI-3 imports @holroyd/building-blocks/platform without a syntax error', () => {
    expect(() => require('@holroyd/building-blocks/platform')).not.toThrow();
  });
  it('BBI-3 transformIgnorePatterns allows @holroyd/building-blocks', () => {
    const pattern = (pkg.jest.transformIgnorePatterns as string[])[0] ?? '';
    expect(pattern).toContain('@holroyd/building-blocks');
    expect(new RegExp(pattern).test('/x/node_modules/@holroyd/building-blocks/src/platform/index.ts')).toBe(false);
  });
});

describe('BBI-8 the pin is a full commit sha over https', () => {
  it('BBI-8 package.json pins git+https with a 40-char sha', () => {
    expect(pkg.dependencies['@holroyd/building-blocks']).toMatch(
      /^git\+https:\/\/github\.com\/holroydchase-afk\/building-blocks\.git#[0-9a-f]{40}$/,
    );
  });
  it('BBI-8 lockfile resolved uses git+https, never ssh', () => {
    const r = lock.packages['node_modules/@holroyd/building-blocks'].resolved as string;
    expect(r).toMatch(/^git\+https:\/\/github\.com\/holroydchase-afk\/building-blocks\.git#[0-9a-f]{40}$/);
    expect(r).not.toMatch(/ssh/);
  });
});

describe('BBI-2 no nested copies under the library', () => {
  it('BBI-2 lockfile has no react-native, react or expo beneath building-blocks', () => {
    const nested = Object.keys(lock.packages).filter((k) =>
      /^node_modules\/@holroyd\/building-blocks\/node_modules\/(react-native|react|expo)(\/|$)/.test(k),
    );
    expect(nested).toEqual([]);
  });
  it('BBI-2 installed tree has no nested react-native, react or expo', () => {
    const base = path.join(appRoot, 'node_modules/@holroyd/building-blocks/node_modules');
    for (const n of ['react-native', 'react', 'expo']) {
      expect(fs.existsSync(path.join(base, n))).toBe(false);
    }
  });
});
