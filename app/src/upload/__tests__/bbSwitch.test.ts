// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// UPL-BB: the upload queue switch to Building Blocks (docs/product/SPEC-BB-UPLOAD.md). Red until app/src/upload/queue is the adapter.
import { UploadQueue as BBUploadQueue } from '@holroyd/building-blocks/upload';
import { ApiError, type HearthApi, type UploadItemSpec } from '../../api/HearthApi';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { encryptedSize } from '../../crypto/media';
import { memoryKV } from '../../platform/kv';
import * as hearthQueue from '../queue';
import { UploadQueue, type Prepared, type QueueDeps } from '../queue';

const CHASE = FIXTURE.users.chase.id;
const tick = () => new Promise((r) => setImmediate(r));
async function until(cond: () => boolean, tries = 5000) {
  for (let i = 0; i < tries && !cond(); i++) await tick();
  if (!cond()) throw new Error('condition never became true');
}
function prepared(): Prepared {
  const display = new Uint8Array(3000).map((_, i) => (i * 13) & 0xff);
  const thumb = new Uint8Array(400).map((_, i) => (i * 3) & 0xff);
  const spec: UploadItemSpec = {
    kind: 'photo',
    mime_type: 'image/jpeg',
    width: 2048,
    height: 1536,
    duration_ms: null,
    byte_size: encryptedSize(display.length),
    thumb_byte_size: encryptedSize(thumb.length),
    exif_stripped: true,
  };
  return { spec, display, thumb };
}
type Hook = Partial<Record<keyof HearthApi, (real: () => Promise<unknown>, n: number) => Promise<unknown>>>;
function wrap(api: HearthApi, hooks: Hook): HearthApi {
  const calls: Record<string, number> = {};
  return new Proxy(api, {
    get(target, prop: string) {
      const orig = (target as unknown as Record<string, unknown>)[prop];
      if (typeof orig !== 'function') return orig;
      return (...args: unknown[]) => {
        calls[prop] = (calls[prop] ?? 0) + 1;
        const real = () => (orig as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        const hook = hooks[prop as keyof HearthApi];
        return hook ? hook(real, calls[prop]!) : real();
      };
    },
  }) as HearthApi;
}
function setup() {
  const be = FakeBackend.withFixture();
  const kv = memoryKV();
  const deps = (api: HearthApi): QueueDeps => ({
    api,
    kv,
    userId: CHASE,
    prepare: async () => prepared(),
    setTimer: () => () => {},
  });
  const live = () => Object.values(be.state.posts).filter((p) => p.author === CHASE && !p.deleted);
  const input = {
    space: FIXTURE.space.id,
    caption: 'Mia at the park',
    circleIds: [FIXTURE.circles.dadSide.id],
    items: [
      { uri: 'file:///a.jpg', kind: 'photo' as const },
      { uri: 'file:///b.jpg', kind: 'photo' as const },
    ],
  };
  return { be, kv, deps, live, input };
}

describe('UPL-BB-1 removing a job mid-upload never publishes it', () => {
  it('UPL-BB-1 remove() while a photo is being sent: after the send finishes there is no live post', async () => {
    const s = setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let puts = 0;
    const api = wrap(s.be.clientFor(CHASE), {
      putObject: async (real) => {
        puts += 1;
        await gate;
        return real();
      },
    });
    const q = await UploadQueue.open(s.deps(api));
    const job = await q.enqueue(s.input);
    await until(() => puts > 0);
    q.remove(job.id);
    release();
    await q.idle();
    await tick();
    expect(q.jobs()).toEqual([]);
    expect(s.live()).toHaveLength(0);
  });
});

describe('UPL-BB-1b removing a job while its post is still being created', () => {
  it('UPL-BB-1b remove() while createPost is in flight: the post that appears is not published', async () => {
    const s = setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let creating = 0;
    const api = wrap(s.be.clientFor(CHASE), {
      createPost: async (real) => {
        creating += 1;
        await gate;
        return real();
      },
    });
    const q = await UploadQueue.open(s.deps(api));
    const job = await q.enqueue(s.input);
    await until(() => creating > 0);
    q.remove(job.id);
    release();
    await q.idle();
    for (let i = 0; i < 50; i++) await tick();
    q.stop();
    expect(s.live()).toHaveLength(0);
  });
});

describe('UPL-BB-2 a lost "published" answer never makes a second post', () => {
  it('UPL-BB-2 publish ran but its answer was lost, the retry is told "not ready": no new post is started and the sent one stays', async () => {
    const s = setup();
    let creates = 0;
    const api = wrap(s.be.clientFor(CHASE), {
      createPost: async (real) => {
        creates += 1;
        return real();
      },
      publishPost: async (real, n) => {
        if (n === 1) {
          await real();
          throw new ApiError('NETWORK');
        }
        if (n === 2) throw new ApiError('23514'); // ambiguous answer: the queue must not start over once publish was sent
        return real();
      },
    });
    const q = await UploadQueue.open({
      ...s.deps(api),
      setTimer: (fn) => {
        setImmediate(fn);
        return () => {};
      },
    });
    await q.enqueue(s.input);
    await until(() => creates > 1 || (s.live().length > 0 && q.jobs().every((j) => j.state === 'published')), 300);
    await q.idle();
    q.stop();
    expect(creates).toBe(1);
    expect(s.live()).toHaveLength(1);
  });
});

describe('UPL-BB-3 app/src/upload/queue is the Building Blocks queue behind an adapter', () => {
  it('UPL-BB-3 UploadQueue.open gives a BB UploadQueue and Hearth screens keep their exports', async () => {
    const s = setup();
    const q = await UploadQueue.open(s.deps(s.be.clientFor(CHASE)));
    expect(q).toBeInstanceOf(BBUploadQueue);
    q.stop();
    for (const name of ['UploadQueue', 'backoffMs', 'batchLabel', 'jobLabel', 'STORAGE_KEY', 'SEND_CONCURRENCY']) {
      expect(Object.keys(hearthQueue)).toContain(name);
    }
  });
});
