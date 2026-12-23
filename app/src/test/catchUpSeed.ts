// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-* test helpers (docs/product/SPEC-CATCHUP.md): a pinned clock and posts published at chosen times.
import { FIXTURE, type FakeBackend } from '../api/fake/FakeBackend';
import { seedPost } from './seed';

export const CATCHUP_KEY = (u: string) => `hearth.catchUp.v1.${u}`;
export const LASTSEEN_KEY = (u: string) => `hearth.lastSeen.v1.${u}`;

/** Fake only Date (so waitFor and the app's timers keep running); the clock is pinned to `iso`. */
export function pinClock(iso: string) {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame',
      'requestIdleCallback', 'cancelIdleCallback', 'setImmediate', 'clearImmediate', 'setInterval',
      'clearInterval', 'setTimeout', 'clearTimeout',
    ],
  });
}

/** Persona names for the fixture senders, so "From Mom and Pawpaw" can be read as written in the spec. */
export function nameSenders(be: FakeBackend) {
  const names: Record<string, string> = {
    [FIXTURE.users.chase.id]: 'Mom',
    [FIXTURE.users.alex.id]: 'Pawpaw',
    [FIXTURE.users.earl.id]: 'Gammy',
  };
  for (const u of Object.values(be.state.users)) if (names[u.id]) u.name = names[u.id]!;
  // Gammy (a viewer in the fixture) posts in these tests, so she is a parent here.
  for (const m of be.state.members) if (m.user === FIXTURE.users.earl.id) m.role = 'adult';
}
export const MOM = FIXTURE.users.chase.id;
export const PAWPAW = FIXTURE.users.alex.id;
export const GAMMY = FIXTURE.users.earl.id;
export const GRANDMA = FIXTURE.users.jo.id;

/** Publish a post as `author` with the pinned clock set to `iso` (published_at is the clock), then put the clock back. */
export async function seedAt(be: FakeBackend, iso: string, author: string, opts: { photos?: number; caption?: string } = {}) {
  const back = Date.now();
  jest.setSystemTime(new Date(iso));
  const r = await seedPost(be, { author, ...opts });
  jest.setSystemTime(new Date(back));
  return r.id;
}

export const publishedAt = (be: FakeBackend, id: string): string => be.state.posts[id]!.published_at!;
