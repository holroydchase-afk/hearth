// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBMED-4..10: media/cache and media/diskCache are adapters over Building Blocks' /media-cache
// (docs/product/SPEC-BB-MEDIA.md). Red until the adapters exist. BBMED-8..10 pin the three deliberate behaviour changes.
import { readFileSync } from 'fs';
import { join } from 'path';
import { MediaCache as BBMediaCache, memoryKeptStore } from '@holroyd/building-blocks/media-cache';
import { ApiError } from '../../api/HearthApi';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { seedPost, seedVideoPost } from '../../test/seed';
import { MediaCache } from '../cache';
import { memoryMediaStore } from '../diskCache';

const tick = () => new Promise((r) => setImmediate(r));
const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('BBMED media-cache switch', () => {
  it("BBMED-4 diskCache is BB's kept store: memoryMediaStore is memoryKeptStore, no second copy", () => {
    expect(memoryMediaStore).toBe(memoryKeptStore);
    const s = src('diskCache.ts');
    expect(s).toContain('@holroyd/building-blocks/media-cache');
    expect(s.split('\n').length).toBeLessThan(25);
  });

  it('BBMED-5 cache.ts is an adapter: a Hearth MediaCache is a BB MediaCache, built from the HearthApi alone', async () => {
    const be = FakeBackend.withFixture();
    const cache = new MediaCache(be.clientFor(FIXTURE.users.jo.id));
    expect(cache).toBeInstanceOf(BBMediaCache);
    const s = src('cache.ts');
    expect(s).toContain('@holroyd/building-blocks/media-cache');
    expect(s).not.toContain('decryptMediaAsync');
    expect(s.split('\n').length).toBeLessThan(60);
  });

  it("BBMED-6 a refusal is still Hearth's own ApiError P0002 (not BB's plain error), so screens branch as before", async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be);
    const media = (await be.clientFor(FIXTURE.users.jo.id).getFeed({ space: FIXTURE.space.id }))[0]!.media[0]!;
    const cache = new MediaCache(be.clientFor(FIXTURE.users.ruth.id));
    const e = await cache.uri(id, media.media_id, 'display').catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ code: 'P0002' });
    // an id missing from a grant the user may open is the same "not found"
    const api = be.clientFor(FIXTURE.users.jo.id);
    const missing = await new MediaCache(api).uri(id, 'not-a-media-id', 'display').catch((x: unknown) => x);
    expect(missing).toBeInstanceOf(ApiError);
    expect(missing).toMatchObject({ code: 'P0002' });
  });

  it("BBMED-7 the keychain entry keeps Hearth's name (hearth.mediaKeys.v1.<userId>) without the caller passing a prefix", async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be);
    const api = be.clientFor(FIXTURE.users.jo.id);
    const m = (await api.getFeed({ space: FIXTURE.space.id }))[0]!.media[0]!.media_id;
    const keys = memoryKV();
    const cache = new MediaCache(api, { disk: { store: memoryMediaStore(), keys, userId: FIXTURE.users.jo.id } });
    await cache.uri(id, m, 'display');
    await cache.flush();
    expect(await keys.getItem(`hearth.mediaKeys.v1.${FIXTURE.users.jo.id}`)).toEqual(
      expect.stringContaining(`${m}.display`),
    );
    expect(await keys.getItem(`bb.mediaKeys.v1.${FIXTURE.users.jo.id}`)).toBeNull();
  });

  it('BBMED-8 (change 1) sign-out stops a video still downloading: nothing is written after clearDisk, the caller gets AbortError', async () => {
    const be = FakeBackend.withFixture();
    const v = await seedVideoPost(be, { circles: [FIXTURE.circles.dadSide.id] });
    const api = be.clientFor(FIXTURE.users.jo.id);
    const real = api.getObject.bind(api);
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    jest.spyOn(api, 'getObject').mockImplementation(async (u: string) => {
      await gate;
      return real(u);
    });
    const write = jest.fn(async (name: string) => `file:///cache/video/${name}`);
    const remove = jest.fn(async () => {});
    const cache = new MediaCache(api, { videoFiles: { write, remove, clear: jest.fn(async () => {}) } });
    const p = cache.videoUri(v.id, v.mediaId);
    const settled = p.then(
      () => 'ok',
      (e: Error) => e.name,
    );
    await tick();
    await cache.clearDisk(); // sign-out while the file is still on its way
    release();
    await tick();
    expect(await settled).toBe('AbortError');
    expect(write).not.toHaveBeenCalled();
  });

  it('BBMED-8 (change 1) sign-out drops the in-memory grants and decoded items: the next viewer is checked again', async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be);
    const jo = be.clientFor(FIXTURE.users.jo.id);
    const m = (await jo.getFeed({ space: FIXTURE.space.id }))[0]!.media[0]!.media_id;
    const spy = jest.spyOn(jo, 'signView');
    const cache = new MediaCache(jo);
    await cache.uri(id, m, 'display');
    await cache.clearDisk();
    await cache.uri(id, m, 'display');
    expect(spy).toHaveBeenCalledTimes(2); // Hearth today answers the second from memory with no check
  });

  it("BBMED-9 (change 2) a grant's mime is trusted only as image/* or video/*: anything else is application/octet-stream", async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be);
    const jo = be.clientFor(FIXTURE.users.jo.id);
    const m = (await jo.getFeed({ space: FIXTURE.space.id }))[0]!.media[0]!.media_id;
    const real = jo.signView.bind(jo);
    const mime = { v: 'text/html' };
    jest.spyOn(jo, 'signView').mockImplementation(async (pid: string) => {
      const g = await real(pid);
      return { ...g, items: g.items.map((i) => ({ ...i, mime_type: mime.v })) };
    });
    const bad = await new MediaCache(jo).uri(id, m, 'display');
    expect(bad).toMatch(/^data:application\/octet-stream;base64,/);
    mime.v = 'image/png';
    expect(await new MediaCache(jo).uri(id, m, 'display')).toMatch(/^data:image\/png;base64,/);
  });

  it('BBMED-10 (change 3) clearVideos() returns a promise that settles after the video files are cleared', async () => {
    const be = FakeBackend.withFixture();
    let cleared = false;
    const clear = jest.fn(async () => {
      await tick();
      cleared = true;
    });
    const cache = new MediaCache(be.clientFor(FIXTURE.users.jo.id), {
      videoFiles: { write: async (n: string) => n, clear },
    });
    const r = cache.clearVideos();
    expect(r).toBeInstanceOf(Promise);
    await r;
    expect(clear).toHaveBeenCalledTimes(1);
    expect(cleared).toBe(true);
  });
});
