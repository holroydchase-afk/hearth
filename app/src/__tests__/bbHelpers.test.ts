// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBH: the small helpers switch to Building Blocks (docs/product/SPEC-BB-HELPERS.md). Red until Hearth uses BB's versions.
import { autoplayOn as bbAutoplayOn, defaultDataPrefs as bbDefaultDataPrefs } from '@holroyd/building-blocks/app-kit';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { memoryKV } from '../platform/kv';

const src = (p: string) => join(__dirname, '..', p);
const read = (p: string) => readFileSync(src(p), 'utf8');
const APP_KIT = '@holroyd/building-blocks/app-kit';

describe('BBH-1: files that moved whole are gone from Hearth', () => {
  it.each(['ui/emailSuggest.ts', 'ui/greeting.ts', 'share/dayPicker.ts'])('%s is deleted', (f) => {
    expect(existsSync(src(f))).toBe(false);
  });
});

describe('BBH-2: callers import the BB helpers directly', () => {
  it.each([
    ['screens/EmailCodeFlow.tsx', 'suggestEmail', 'emailSuggest'],
    ['screens/GalleryTop.tsx', 'greeting', 'ui/greeting'],
    ['screens/DaySheet.tsx', 'dayLabel', 'share/dayPicker'],
    ['screens/ShareKinds.tsx', 'dayLabel', 'share/dayPicker'],
  ])('%s imports %s from app-kit, not %s', (file, name, old) => {
    const s = read(file);
    expect(s).toMatch(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '${APP_KIT}'`));
    expect(s).not.toContain(old);
  });
});

describe('BBH-3: data prefs are built on BB', () => {
  it('re-exports BB autoplayOn and defaultDataPrefs, keeps the key and the per-call kv API', async () => {
    const mod = require('../state/dataPrefs') as typeof import('../state/dataPrefs');
    expect(mod.autoplayOn).toBe(bbAutoplayOn);
    expect(mod.defaultDataPrefs).toBe(bbDefaultDataPrefs);
    expect(mod.DATA_PREFS_KEY).toBe('hearth.dataPrefs.v1');
    expect(read('state/dataPrefs.ts')).toContain('createDataPrefs');
    const kv = memoryKV();
    await mod.saveDataPrefs(kv, { autoplay: false, saveData: true });
    expect(Object.keys(kv.dump())).toEqual(['hearth.dataPrefs.v1']);
  });
});

describe('BBH-4: last audience is built on BB createLastPicks', () => {
  it('uses createLastPicks and keeps hearth.lastAudience.v1.<user>', async () => {
    expect(read('share/audienceMemory.ts')).toContain('createLastPicks');
    const { saveLastAudience, loadLastAudience } =
      require('../share/audienceMemory') as typeof import('../share/audienceMemory');
    const kv = memoryKV();
    await saveLastAudience(kv, 'u1', ['a', 'b']);
    expect(Object.keys(kv.dump())).toEqual(['hearth.lastAudience.v1.u1']);
    expect(await loadLastAudience(kv, 'u1', ['b'])).toEqual(['b']);
    expect(await loadLastAudience(kv, 'u2', ['a', 'b'])).toEqual([]);
  });
});

describe('BBH-5: notice timing log is built on BB createArrivalLog', () => {
  it('uses createArrivalLog, keeps key hearth.latency.v1.<user>, stores {id, arrived_at}', async () => {
    expect(read('notify/latency.ts')).toContain('createArrivalLog');
    const { recordArrival, loadArrivals, clearArrivals } =
      require('../notify/latency') as typeof import('../notify/latency');
    const kv = memoryKV();
    await recordArrival(kv, 'u1', 'p1', 5);
    await recordArrival(kv, 'u1', 'p1', 9);
    expect(JSON.parse(kv.dump()['hearth.latency.v1.u1']!)).toEqual([{ id: 'p1', arrived_at: 5 }]);
    expect(await loadArrivals(kv, 'u1')).toEqual([{ id: 'p1', arrived_at: 5 }]);
    await clearArrivals(kv, 'u1');
    expect(kv.dump()).toEqual({});
  });
});

describe("BBH-6: the report keeps Hearth's title and BB's wording", () => {
  it('Measured: N, samples wording, title Hearth notice timing, still takes post_id posts', () => {
    const { timingReport } = require('../notify/latency') as typeof import('../notify/latency');
    const r = timingReport(
      [{ id: 'p1', arrived_at: 7_000 }],
      [{ post_id: 'p1', published_at: new Date(0).toISOString() }],
    );
    const lines = r.text.split('\n');
    expect(lines[0]).toBe('Hearth notice timing');
    expect(lines[1]).toBe('Measured: 1');
    expect(r.text).toContain('Meets the 60-second goal: not enough samples yet (need 10)');
    expect(r.text).not.toContain('Posts measured');
    expect(r.p50s).toBe(7);
  });
});

describe('BBH-7: push is built on BB createPush', () => {
  it('uses createPush and no longer calls expo-notifications itself, same four exports', () => {
    const s = read('notify/push.ts');
    expect(s).toContain('createPush');
    expect(s).toContain('@holroyd/building-blocks/platform');
    expect(s).not.toContain('getPermissionsAsync');
    expect(s).not.toContain('addNotificationReceivedListener');
    for (const name of ['registerForPush', 'pushStatus', 'listenForArrivals', 'useNotificationTaps']) {
      expect(s).toContain(`export`);
      expect(s).toContain(name);
    }
  });
});

describe('BBH-8: the push payload field stays post_id', () => {
  it("passes dataKey 'post_id' (BB's default is 'id')", () => {
    expect(read('notify/push.ts')).toMatch(/dataKey:\s*'post_id'/);
  });
});
