// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-1, 2, 7..13, 17 (docs/product/SPEC-CATCHUP.md, DEC-95): the Gallery opens as a plain timeline and, once,
// raises the catch-up sheet; the Feed tab keeps the count. Default placement. Written first (red), Dec 7.
// Module paths and testIDs: see the contract at the top of src/feed/__tests__/unseenNewPosts.test.ts.
// Pinned clock Mon 2026-12-07 09:00 -05:00; last visit Tue 2026-12-01 12:00 -05:00 unless a test says otherwise.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { BackHandler, RefreshControl, Text } from 'react-native';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { NEW_FOR_YOU_PLACEMENT } from '../../feed/placement';
import { memoryKV, type KV } from '../../platform/kv';
import { useFeedNewCount } from '../../state/catchUp';
import {
  CATCHUP_KEY, GAMMY, LASTSEEN_KEY, MOM, PAWPAW, nameSenders, pinClock, publishedAt, seedAt,
} from '../../test/catchUpSeed';
import { renderApp } from '../../test/renderApp';
import { FeedScreen, GalleryScreen } from '../../test/redesignScreens';
import { apiFor, offline } from '../../test/states';

const jo = FIXTURE.users.jo.id;
const NOW = '2026-12-07T09:00:00-05:00';
const TUE = '2026-12-01T12:00:00-05:00';
const slow = { timeout: 5000 };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => pinClock(NOW));
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function Count() {
  return <Text testID="feed-count">{String(useFeedNewCount())}</Text>;
}
const count = () => Number(screen.getByTestId('feed-count').props.children);
const stored = (kv: KV) => JSON.parse((kv as ReturnType<typeof memoryKV>).dump()[CATCHUP_KEY(jo)] ?? 'null') as { seenThrough: string | null; lastShownOpen: boolean } | null;

async function world(n = 4, opts: { lastSeen?: string | null; catchUp?: object | null; mineOnly?: boolean } = {}) {
  const be = FakeBackend.withFixture();
  nameSenders(be);
  if (opts.mineOnly) for (const m of be.state.members) if (m.user === jo) m.role = 'adult'; // a viewer cannot post
  const who = [MOM, PAWPAW, MOM, PAWPAW, GAMMY];
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const day = String(Math.min(2 + i, 6)).padStart(2, '0');
    const hour = String(8 + (i % 10)).padStart(2, '0');
    ids.push(await seedAt(be, `2026-12-${day}T${hour}:00:00-05:00`, opts.mineOnly ? jo : who[i % 5]!));
  }
  const seed: Record<string, string> = {};
  if (opts.lastSeen !== null) seed[LASTSEEN_KEY(jo)] = opts.lastSeen ?? TUE;
  if (opts.catchUp) seed[CATCHUP_KEY(jo)] = JSON.stringify(opts.catchUp);
  return { be, ids, kv: memoryKV(seed) };
}
async function openGallery(be: FakeBackend, kv: KV, deps?: object) {
  return renderApp(
    <>
      <GalleryScreen />
      <Count />
    </>,
    { be, kv, user: 'jo', deps },
  );
}
const sheet = () => screen.queryByTestId('catch-up-sheet');
const notNow = () => screen.getByRole('button', { name: 'Skip these, close and see the Gallery' });
const wordsOf = (id: string) => {
  const out: string[] = [];
  screen.getByTestId(id).findAll((n) => n.type === Text).forEach((t) => out.push(String(t.props.children)));
  return out.join('|');
};

describe('CATCHUP-1 the Gallery is a plain timeline', () => {
  it('CATCHUP-1 the default placement is the catch-up sheet', () => {
    expect(NEW_FOR_YOU_PLACEMENT).toBe('catch-up-sheet');
  });
  it('CATCHUP-1 with 4 new posts there is no New for you row, and the Gallery body reads the same as with nothing new', async () => {
    const { be, kv } = await world(4);
    const a = await openGallery(be, kv);
    await screen.findByTestId('catch-up-sheet', {}, slow);
    expect(screen.queryByTestId('new-for-you')).toBeNull();
    expect(screen.queryByText('New for you')).toBeNull();
    await waitFor(() => expect(wordsOf('gallery-scroll').length).toBeGreaterThan(0), slow);
    const withNew = wordsOf('gallery-scroll');
    a.unmount();
    const none = await world(4, { lastSeen: '2026-12-07T08:59:00-05:00' }); // nothing newer than the last visit
    await openGallery(none.be, none.kv);
    await waitFor(() => expect(wordsOf('gallery-scroll').length).toBeGreaterThan(0), slow);
    expect(sheet()).toBeNull();
    expect(wordsOf('gallery-scroll')).toBe(withNew); // TodayLine and the rest identical
  });
});

describe('CATCHUP-2 the sheet rises once, after the first good load', () => {
  it('CATCHUP-2 four posts since Tuesday: "4 new since Tuesday", "From Mom and Pawpaw" (Gammy sent none)', async () => {
    const { be, kv } = await world(4);
    await openGallery(be, kv);
    expect(await screen.findByRole('header', { name: '4 new since Tuesday' }, slow)).toBeTruthy();
    expect(screen.getByText('From Mom and Pawpaw')).toBeTruthy();
    expect(screen.getByText('1 of 4')).toBeTruthy();
  });
});

describe('CATCHUP-7 Not now and Done mark the cohort seen', () => {
  it('CATCHUP-7 Not now saves seenThrough = the newest post time (not the clock) and lastShownOpen true; the posts never come back', async () => {
    const { be, ids, kv } = await world(4);
    const a = await openGallery(be, kv);
    await screen.findByTestId('catch-up-sheet', {}, slow);
    // a post that arrives after the sheet opened
    const late = await seedAt(be, '2026-12-07T09:30:00-05:00', MOM);
    fireEvent.press(notNow());
    await waitFor(() => expect(sheet()).toBeNull());
    await waitFor(() => expect(stored(kv)).not.toBeNull());
    const s = stored(kv)!;
    expect(Date.parse(s.seenThrough!)).toBe(Date.parse(publishedAt(be, ids[3]!)));
    expect(Date.parse(s.seenThrough!)).toBeLessThan(Date.parse(publishedAt(be, late))); // the late one stays unseen
    expect(s.lastShownOpen).toBe(true);
    a.unmount();
    await openGallery(be, kv); // next open: skipped because it showed last time; the late post counts on Feed only
    await act(async () => { await sleep(100); });
    expect(sheet()).toBeNull();
    await waitFor(() => expect(count()).toBe(1), slow);
  });
  it('CATCHUP-7 Done on the last post saves the same way', async () => {
    const { be, ids, kv } = await world(2);
    await openGallery(be, kv);
    await screen.findByText('1 of 2', {}, slow);
    fireEvent.press(screen.getByRole('button', { name: /^Next photo/ }));
    await screen.findByText('2 of 2');
    fireEvent.press(screen.getByRole('button', { name: 'Done, back to the Gallery' }));
    await waitFor(() => expect(stored(kv)).not.toBeNull());
    expect(Date.parse(stored(kv)!.seenThrough!)).toBe(Date.parse(publishedAt(be, ids[1]!)));
    expect(stored(kv)!.lastShownOpen).toBe(true);
    expect(sheet()).toBeNull();
  });
  it('CATCHUP-16 Android back on the sheet closes it and saves like Not now', async () => {
    const { be, kv } = await world(2);
    await openGallery(be, kv);
    await screen.findByTestId('catch-up-sheet', {}, slow);
    act(() => { (BackHandler as unknown as { mockPressBack: () => void }).mockPressBack(); });
    await waitFor(() => expect(sheet()).toBeNull());
    await waitFor(() => expect(stored(kv)?.lastShownOpen).toBe(true));
  });
});

describe('CATCHUP-8 no sheet, nothing saved', () => {
  it('CATCHUP-8 first ever open (no last visit): no sheet, no catch-up key, no count', async () => {
    const { be, kv } = await world(3, { lastSeen: null });
    await openGallery(be, kv);
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
    expect(stored(kv)).toBeNull();
    expect(count()).toBe(0);
  });
  it('CATCHUP-8 only my own posts: no sheet, no catch-up key', async () => {
    const { be, kv } = await world(3, { mineOnly: true });
    await openGallery(be, kv);
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
    expect(stored(kv)).toBeNull();
  });
  it('CATCHUP-8 a failed or offline load: no sheet, nothing saved, the old last visit stays', async () => {
    const { be, kv } = await world(3);
    const api = apiFor(be, 'jo');
    jest.spyOn(api, 'getFeed').mockRejectedValue(offline());
    await openGallery(be, kv, { api });
    await waitFor(() => expect(api.getFeed).toHaveBeenCalled());
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
    expect(stored(kv)).toBeNull();
    expect((kv as ReturnType<typeof memoryKV>).dump()[LASTSEEN_KEY(jo)]).toBe(TUE);
  });
});

describe('CATCHUP-9 never shown twice in a row', () => {
  it('CATCHUP-9 shown last open, 2 new posts: no sheet, lastShownOpen false, Feed count 2; the next open shows only what is newer', async () => {
    const { be, kv } = await world(2, { catchUp: { seenThrough: null, lastShownOpen: true } });
    const a = await openGallery(be, kv);
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
    await waitFor(() => expect(count()).toBe(2), slow);
    await waitFor(() => expect(stored(kv)?.lastShownOpen).toBe(false));
    a.unmount();
    // the next day, one more post: the sheet shows for it, not for the two that were skipped
    jest.setSystemTime(new Date('2026-12-08T09:00:00-05:00'));
    await seedAt(be, '2026-12-08T07:00:00-05:00', GAMMY);
    await openGallery(be, kv);
    expect(await screen.findByRole('header', { name: '1 new since yesterday' }, slow)).toBeTruthy();
    expect(screen.getByText('1 of 1')).toBeTruthy();
  });
});

describe('CATCHUP-10 the count behind the Feed tab', () => {
  it('CATCHUP-10 the hook counts whole unseen posts: 2 with 2 unseen, 12 with 12 (the badge caps, the count does not)', async () => {
    const two = await world(2, { catchUp: { seenThrough: null, lastShownOpen: true } });
    const a = await openGallery(two.be, two.kv);
    await waitFor(() => expect(count()).toBe(2), slow);
    a.unmount();
    const many = await world(12, { catchUp: { seenThrough: null, lastShownOpen: true } });
    await openGallery(many.be, many.kv);
    await waitFor(() => expect(count()).toBe(12), slow);
  });
  it('CATCHUP-10 nothing unseen: 0', async () => {
    const { be, kv } = await world(0);
    await openGallery(be, kv);
    await act(async () => { await sleep(100); });
    expect(count()).toBe(0);
  });
});

describe('CATCHUP-11 opening Feed clears the count', () => {
  it('CATCHUP-11 count 2, open Feed: count 0 and seenThrough = the newest post shown; opening Feed again changes nothing', async () => {
    const { be, ids, kv } = await world(2, { catchUp: { seenThrough: null, lastShownOpen: true } });
    const store = kv as ReturnType<typeof memoryKV>;
    const a = await renderApp(<><FeedScreen /><Count /></>, { be, kv, user: 'jo' });
    await waitFor(() => expect(count()).toBe(0), slow);
    await waitFor(() => expect(stored(kv)).not.toBeNull());
    expect(Date.parse(stored(kv)!.seenThrough!)).toBe(Date.parse(publishedAt(be, ids[1]!)));
    const after = store.dump()[CATCHUP_KEY(jo)];
    const setItem = jest.spyOn(kv, 'setItem');
    a.unmount();
    await renderApp(<><FeedScreen /><Count /></>, { be, kv, user: 'jo' });
    await act(async () => { await sleep(150); });
    expect(count()).toBe(0);
    expect(store.dump()[CATCHUP_KEY(jo)]).toBe(after);
    expect(setItem.mock.calls.filter(([k]) => k === CATCHUP_KEY(jo))).toHaveLength(0);
  });
});

describe('CATCHUP-12 a post I can no longer see is skipped', () => {
  it('CATCHUP-12 a post deleted before the walk reaches it: the heading shrinks to what is visible', async () => {
    const { be, ids, kv } = await world(4);
    await openGallery(be, kv);
    await screen.findByRole('header', { name: '4 new since Tuesday' }, slow);
    await be.clientFor(MOM).deletePost(ids[0]!); // Mom's own post is deleted while the sheet is open
    await act(async () => { await openGalleryRefresh(); });
    expect(await screen.findByRole('header', { name: '3 new since Tuesday' }, slow)).toBeTruthy();
    expect(screen.getByText('1 of 3')).toBeTruthy();
  });
  it('CATCHUP-12 every new post deleted before the Gallery loads: no sheet is drawn', async () => {
    const { be, ids, kv } = await world(2);
    for (const id of ids) await be.clientFor(MOM).deletePost(id).catch(() => be.clientFor(PAWPAW).deletePost(id));
    await openGallery(be, kv);
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
  });
});
/** Pull to refresh stand-in: the feed store reloads when the app comes back to the front. */
async function openGalleryRefresh() {
  await sleep(0);
  screen.UNSAFE_getByType(RefreshControl).props.onRefresh(); // RNTL has no 'refresh' event
}

describe('CATCHUP-13 every consumer calls unseenNewPosts', () => {
  it('CATCHUP-13 the sheet and the Feed count call it with (posts, lastSeenBeforeLoad Tuesday, seenThrough null, me) and get the same 4 ids oldest first', async () => {
    const mod = require('../../feed/newForYou') as typeof import('../../feed/newForYou');
    const spy = jest.spyOn(mod, 'unseenNewPosts');
    const { be, ids, kv } = await world(4);
    await openGallery(be, kv);
    await screen.findByTestId('catch-up-sheet', {}, slow);
    const hit = spy.mock.calls.find((c) => c[1] === TUE && c[2] === null && c[3] === jo && c[0].length >= 4);
    expect(hit).toBeTruthy();
    const got = spy.mock.results.map((r) => (r.value as { post_id: string }[]).map((p) => p.post_id));
    expect(got).toContainEqual(ids);
    // the Feed count (sheet skipped last time) reads through the same selector
    spy.mockClear();
    const skipped = await world(4, { catchUp: { seenThrough: null, lastShownOpen: true } });
    await openGallery(skipped.be, skipped.kv);
    await waitFor(() => expect(count()).toBe(4), slow);
    expect(spy).toHaveBeenCalled();
    expect(spy.mock.results.map((r) => (r.value as { post_id: string }[]).map((p) => p.post_id))).toContainEqual(skipped.ids);
  });
});

describe('CATCHUP-17 the sheet reads the last visit from before this open saved it', () => {
  it('CATCHUP-17 lastSeen is saved after the first load (OPEN-5) yet the sheet still shows its 4; a second open with nothing new shows none', async () => {
    const { be, kv } = await world(4);
    const store = kv as ReturnType<typeof memoryKV>;
    const a = await openGallery(be, kv);
    await waitFor(() => expect(Date.parse(store.dump()[LASTSEEN_KEY(jo)]!)).toBeGreaterThanOrEqual(Date.parse(NOW)), slow);
    expect(screen.getByRole('header', { name: '4 new since Tuesday' })).toBeTruthy(); // not erased by its own save
    a.unmount();
    store.setItem(CATCHUP_KEY(jo), JSON.stringify({ seenThrough: stored(kv)?.seenThrough ?? null, lastShownOpen: false }));
    await openGallery(be, kv);
    await act(async () => { await sleep(150); });
    expect(sheet()).toBeNull();
  });
});
