// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-7/8/9 storage side (docs/product/SPEC-CATCHUP.md, A3): seen state stays on the phone, one KV key per person,
// `hearth.catchUp.v1.<user>` = { seenThrough, lastShownOpen }. Module paths: see feed/__tests__/unseenNewPosts.test.ts.
import { memoryKV } from '../../platform/kv';
import { loadCatchUp, saveCatchUp } from '../catchUp';

describe('CATCHUP-7 seen state kept on this phone', () => {
  it('CATCHUP-8 nothing saved yet reads as nothing seen and not shown last time', async () => {
    expect(await loadCatchUp(memoryKV(), 'u-jo')).toEqual({ seenThrough: null, lastShownOpen: false });
  });
  it('CATCHUP-7 saved per person under hearth.catchUp.v1.<user>, beside the other keys, and read back', async () => {
    const kv = memoryKV({ 'hearth.lastSeen.v1.u-jo': '2026-12-01T17:00:00.000Z' });
    await saveCatchUp(kv, 'u-jo', { seenThrough: '2026-12-06T15:00:00.000Z', lastShownOpen: true });
    const dump = kv.dump();
    expect(Object.keys(dump).sort()).toEqual(['hearth.catchUp.v1.u-jo', 'hearth.lastSeen.v1.u-jo']);
    expect(JSON.parse(dump['hearth.catchUp.v1.u-jo']!)).toEqual({ seenThrough: '2026-12-06T15:00:00.000Z', lastShownOpen: true });
    expect(await loadCatchUp(kv, 'u-jo')).toEqual({ seenThrough: '2026-12-06T15:00:00.000Z', lastShownOpen: true });
    expect(await loadCatchUp(kv, 'u-ruth')).toEqual({ seenThrough: null, lastShownOpen: false }); // another person, same phone
  });
  it('CATCHUP-8 a damaged value (not JSON, wrong shape, bad time) reads as nothing seen, not shown last time, no crash', async () => {
    const fresh = { seenThrough: null, lastShownOpen: false };
    for (const bad of ['not json', '[]', '{"seenThrough":"nope","lastShownOpen":true}', '{"seenThrough":5}', 'null']) {
      expect(await loadCatchUp(memoryKV({ 'hearth.catchUp.v1.u-jo': bad }), 'u-jo')).toEqual(
        bad.includes('"nope"') ? { seenThrough: null, lastShownOpen: true } : fresh,
      );
    }
  });
  it('CATCHUP-8 a phone store that throws neither crashes the read nor the write', async () => {
    const broken = { getItem: async () => { throw new Error('disk'); }, setItem: async () => { throw new Error('disk'); }, removeItem: async () => {} };
    expect(await loadCatchUp(broken as never, 'u-jo')).toEqual({ seenThrough: null, lastShownOpen: false });
    await expect(saveCatchUp(broken as never, 'u-jo', { seenThrough: null, lastShownOpen: false })).resolves.toBeUndefined();
  });
});
