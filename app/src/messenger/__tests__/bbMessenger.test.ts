// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBM-1..BBM-6: Hearth's messenger runs on Building Blocks' /messenger (docs/product/SPEC-BB-MESSENGER.md).
import * as fs from 'fs';
import * as path from 'path';

const appRoot = path.resolve(__dirname, '../../..');
const repo = path.resolve(appRoot, '..');
const read = (p: string) => fs.readFileSync(path.join(repo, p), 'utf8');
const pkg = JSON.parse(read('app/package.json'));
const lock = JSON.parse(read('app/package-lock.json'));
const bb = () => require('@holroyd/building-blocks/messenger');

describe('BBM-1 the adapter imports Building Blocks', () => {
  for (const f of ['client.ts', 'mlsCrypto.ts', 'newMessages.ts']) {
    it(`BBM-1 app/src/messenger/${f} does not import @holroyd/messenger`, () => {
      expect(read(`app/src/messenger/${f}`)).not.toMatch(/['"]@holroyd\/messenger['"]/);
    });
  }
  it("BBM-1 client.ts and mlsCrypto.ts import from '@holroyd/building-blocks/messenger'", () => {
    expect(read('app/src/messenger/client.ts')).toContain("'@holroyd/building-blocks/messenger'");
    expect(read('app/src/messenger/mlsCrypto.ts')).toContain("'@holroyd/building-blocks/messenger'");
  });
});

describe('BBM-2 the shared package is gone', () => {
  it('BBM-2 packages/messenger no longer exists', () => {
    expect(fs.existsSync(path.join(repo, 'packages/messenger'))).toBe(false);
  });
  it('BBM-2 app/node_modules has no @holroyd/messenger link', () => {
    expect(fs.existsSync(path.join(appRoot, 'node_modules/@holroyd/messenger'))).toBe(false);
  });
});

describe('BBM-3 package.json and the lockfile', () => {
  it('BBM-3 no @holroyd/messenger dependency', () => {
    expect(pkg.dependencies['@holroyd/messenger']).toBeUndefined();
    expect(pkg.dependencies['@holroyd/building-blocks']).toBeDefined();
  });
  it('BBM-3 lockfile has no @holroyd/messenger or packages/messenger entry', () => {
    const keys = Object.keys(lock.packages ?? {}).join('\n') + JSON.stringify(lock.packages?.[''] ?? {});
    expect(keys).not.toMatch(/@holroyd\/messenger|packages\/messenger/);
  });
  it('BBM-3 ts-mls and @noble stay pinned (BB needs them to dedupe)', () => {
    for (const d of ['ts-mls', '@noble/ciphers', '@noble/curves', '@noble/hashes'])
      expect(pkg.dependencies[d]).toBeDefined();
  });
});

describe('BBM-4 metro, jest and tsconfig', () => {
  it('BBM-4 metro.config.js does not watch ../packages/messenger', () => {
    expect(read('app/metro.config.js')).not.toMatch(/packages\/messenger/);
  });
  it('BBM-4 jest roots and tsconfig do not mention packages/messenger', () => {
    expect(JSON.stringify(pkg.jest)).not.toMatch(/packages\/messenger/);
    expect(read('app/tsconfig.json')).not.toMatch(/packages\/messenger|@holroyd\/messenger/);
  });
});

describe('BBM-5 scripts, CI and docs point at Building Blocks', () => {
  it('BBM-5 backend test runners, spdx check and dependabot do not use packages/messenger', () => {
    for (const f of [
      'backend/tests/run.sh',
      'backend/tests/run_supabase.sh',
      'scripts/check-spdx.sh',
      'scripts/tests/check_spdx_test.sh',
      '.github/dependabot.yml',
    ]) {
      expect(`${f}: ${/packages\/messenger/.test(read(f))}`).toBe(`${f}: false`);
    }
  });
  it("BBM-5 the relay SQL test runs from BB's copy", () => {
    expect(read('backend/tests/run.sh')).toMatch(/building-blocks\/src\/messenger\/relay\/test\.sql/);
  });
  it('BBM-5 migration 0015 stays (Hearth-owned chat tables)', () => {
    expect(fs.existsSync(path.join(repo, 'backend/supabase/migrations/0015_messenger.sql'))).toBe(true);
  });
});

describe('BBM-6 behaviour is unchanged, on the BB engine', () => {
  it("BBM-6 HEARTH_SUITE is BB's MESSENGER_SUITE", () => {
    expect(require('../mlsCrypto').HEARTH_SUITE).toBe(bb().MESSENGER_SUITE);
  });
  it("BBM-6 client.memoryStore is BB's memoryStore", () => {
    expect(require('../client').memoryStore).toBe(bb().memoryStore);
  });
  it("BBM-6 storage keys keep the 'chat' prefix", async () => {
    const { FakeBackend, FIXTURE } = require('../../api/fake/FakeBackend');
    const { ChatClient, memoryStore } = require('../client');
    const be = FakeBackend.withFixture({ joIsMember: true });
    const store = memoryStore();
    const seen: string[] = [];
    const spy = { ...store, setItem: (k: string, v: string) => (seen.push(k), store.setItem(k, v)) };
    await new ChatClient(be.clientFor(FIXTURE.users.chase.id), FIXTURE.users.chase.id, spy).open(
      FIXTURE.circles.dadSide.id,
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((k) => k.startsWith('chat.'))).toBe(true);
  });
});
