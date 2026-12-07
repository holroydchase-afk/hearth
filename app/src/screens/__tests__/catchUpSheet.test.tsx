// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-2..6, 12, 15, 16 (docs/product/SPEC-CATCHUP.md, DEC-95): the CatchUpSheet component alone, given `posts`,
// `since`, `onNotNow`, `onDone`. Written first (red), Dec 7. Module paths and testIDs: see the contract at the top of
// src/feed/__tests__/unseenNewPosts.test.ts. Pinned clock: Mon 2026-12-07 09:00 -05:00 (only Date is faked).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { BackHandler, StyleSheet } from 'react-native';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import type { FeedPost } from '../../api/HearthApi';
import { memoryKV } from '../../platform/kv';
import { useFeed } from '../../state/AppContext';
import { GAMMY, MOM, PAWPAW, nameSenders, pinClock, seedAt } from '../../test/catchUpSeed';
import { renderApp } from '../../test/renderApp';
import { SAGE_PALETTE } from '../../ui/sageTheme';
import { TabBarSpaceContext, TAB_BAR_FLOAT_SPACE } from '../../ui/tabBarSpace';
import { CatchUpSheet } from '../CatchUpSheet';

const NOW = '2026-12-07T09:00:00-05:00';
const TUE = '2026-12-01T12:00:00-05:00';
const slow = { timeout: 5000 };
const flat = (s: unknown) =>
  (StyleSheet.flatten((typeof s === 'function' ? (s as (p: object) => unknown)({ pressed: false }) : s) as never) ??
    {}) as Record<string, unknown>;

beforeEach(() => pinClock(NOW));
afterEach(() => jest.useRealTimers());

type Spec = { at: string; by: string; photos?: number }[];
async function open(
  spec: Spec,
  since = TUE,
  o: { space?: number; ghost?: boolean; easyView?: boolean; onNotNow?: jest.Mock; onDone?: jest.Mock } = {},
) {
  const be = FakeBackend.withFixture();
  nameSenders(be);
  for (const s of spec) await seedAt(be, s.at, s.by, { photos: s.photos });
  const onNotNow = o.onNotNow ?? jest.fn();
  const onDone = o.onDone ?? jest.fn();
  const kv = memoryKV({ [`hearth.prefs.v1.${FIXTURE.users.jo.id}`]: JSON.stringify({ easyView: o.easyView ?? true }) });
  function Harness() {
    const { posts } = useFeed();
    if (posts.length < spec.length) return null;
    const mine: FeedPost[] = [...posts].sort((a, b) => Date.parse(a.published_at) - Date.parse(b.published_at));
    const shown = o.ghost ? [{ ...mine[1]!, post_id: 'ghost-deleted' }, ...mine] : mine;
    const sheet = <CatchUpSheet posts={shown} since={since} onNotNow={onNotNow} onDone={onDone} />;
    return o.space === undefined ? sheet : <TabBarSpaceContext.Provider value={o.space}>{sheet}</TabBarSpaceContext.Provider>;
  }
  const r = await renderApp(<Harness />, { be, kv, user: 'jo' });
  return { ...r, be, onNotNow, onDone };
}
const four: Spec = [
  { at: '2026-12-02T10:00:00-05:00', by: MOM },
  { at: '2026-12-03T10:00:00-05:00', by: PAWPAW },
  { at: '2026-12-05T10:00:00-05:00', by: MOM },
  { at: '2026-12-06T10:00:00-05:00', by: PAWPAW },
];
const next = () => screen.getByRole('button', { name: /^Next photo/ });
const notNow = () => screen.getByRole('button', { name: 'Skip these, close and see the Gallery' });

describe('CATCHUP-2 heading and senders', () => {
  it('CATCHUP-2 four posts from Mom and Pawpaw since Tuesday: "4 new since Tuesday" and "From Mom and Pawpaw"', async () => {
    await open(four);
    expect(await screen.findByRole('header', { name: '4 new since Tuesday' }, slow)).toBeTruthy();
    expect(screen.getByText('From Mom and Pawpaw')).toBeTruthy();
  });
});

describe('CATCHUP-20 plain hint under From (GUX-R1)', () => {
  it('CATCHUP-20 "Tap Next photo to see them." shows on the first and last post, body size 17 or more', async () => {
    await open(four);
    await screen.findByText('1 of 4', {}, slow);
    const hint = screen.getByText('Tap Next photo to see them.');
    expect(Number(flat(hint.props.style).fontSize)).toBeGreaterThanOrEqual(17);
    for (let i = 0; i < 3; i++) fireEvent.press(next());
    await screen.findByText('4 of 4', {}, slow);
    expect(screen.getByText('Tap Next photo to see them.')).toBeTruthy();
  });
});

describe('CATCHUP-3 heading words follow newSinceDay and andList', () => {
  it('CATCHUP-3 one post sent today: "1 new today"', async () => {
    await open([{ at: '2026-12-07T08:00:00-05:00', by: MOM }], '2026-12-07T06:00:00-05:00');
    expect(await screen.findByRole('header', { name: '1 new today' }, slow)).toBeTruthy();
    expect(screen.getByText('From Mom')).toBeTruthy();
  });
  it('CATCHUP-3 one post, last visit Dec 6: "1 new since yesterday"', async () => {
    await open([{ at: '2026-12-06T20:00:00-05:00', by: MOM }], '2026-12-06T09:00:00-05:00');
    expect(await screen.findByRole('header', { name: '1 new since yesterday' }, slow)).toBeTruthy();
  });
  it('CATCHUP-3 last visit 8 days back: "3 new since Nov 29", and three senders read "From Mom, Pawpaw and Gammy"', async () => {
    await open(
      [
        { at: '2026-12-01T10:00:00-05:00', by: MOM },
        { at: '2026-12-03T10:00:00-05:00', by: PAWPAW },
        { at: '2026-12-05T10:00:00-05:00', by: GAMMY },
      ],
      '2026-11-29T12:00:00-05:00',
    );
    expect(await screen.findByRole('header', { name: '3 new since Nov 29' }, slow)).toBeTruthy();
    expect(screen.getByText('From Mom, Pawpaw and Gammy')).toBeTruthy();
  });
  it('CATCHUP-3 month edge: last visit Nov 30 reads "since Nov 30", and Dec 1 posts still count', async () => {
    await open([{ at: '2026-12-01T10:00:00-05:00', by: MOM }], '2026-11-30T12:00:00-05:00');
    expect(await screen.findByRole('header', { name: '1 new since Nov 30' }, slow)).toBeTruthy();
  });
});

describe('CATCHUP-4 one post at a time, oldest first, Next never moves', () => {
  it('CATCHUP-4 shows "1 of 4" with the oldest post card; Next goes to "2 of 4" and the button keeps its place and width', async () => {
    await open(four);
    await screen.findByText('1 of 4', {}, slow);
    expect(screen.getAllByTestId(/^post-/)).toHaveLength(1); // the full post card, one at a time
    const first = screen.getAllByTestId(/^post-/)[0]!.props.testID as string;
    const before = flat(next().props.style);
    expect(before.backgroundColor).toBe(SAGE_PALETTE.light.accent); // filled
    expect(before.width === '100%' || before.alignSelf === 'stretch').toBe(true); // full width
    fireEvent.press(next());
    await screen.findByText('2 of 4');
    expect(screen.getAllByTestId(/^post-/)[0]!.props.testID).not.toBe(first);
    expect(flat(next().props.style)).toEqual(before);
  });
  it('CATCHUP-4 the posts come oldest first (Mom\'s Dec 2 post, then Pawpaw\'s Dec 3 post)', async () => {
    await open(four);
    await screen.findByText('1 of 4', {}, slow);
    expect(within(screen.getAllByTestId(/^card-head-/)[0]!).getByText(/Mom/)).toBeTruthy();
    fireEvent.press(next());
    await screen.findByText('2 of 4');
    expect(within(screen.getAllByTestId(/^card-head-/)[0]!).getByText(/Pawpaw/)).toBeTruthy();
  });
  it('CATCHUP-4 a 3-photo post counts as one: "1 of 1", never "1 of 3"', async () => {
    await open([{ at: '2026-12-05T10:00:00-05:00', by: MOM, photos: 3 }]);
    expect(await screen.findByText('1 of 1', {}, slow)).toBeTruthy();
    expect(screen.getByRole('header', { name: '1 new since Tuesday' })).toBeTruthy();
  });
});

describe('CATCHUP-5 Done on the last post', () => {
  it('CATCHUP-5 on "4 of 4" the main button reads Done (spoken "Done, back to the Gallery") and closes once on a double tap', async () => {
    const { onDone, onNotNow } = await open(four);
    await screen.findByText('1 of 4', {}, slow);
    for (const n of [2, 3, 4]) {
      fireEvent.press(next());
      await screen.findByText(`${n} of 4`);
    }
    expect(screen.queryByText('Next photo')).toBeNull();
    const done = screen.getByRole('button', { name: 'Done, back to the Gallery' });
    expect(within(done).getByText('Done')).toBeTruthy();
    act(() => {
      fireEvent.press(done);
      fireEvent.press(done); // the same frame
    });
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onNotNow).not.toHaveBeenCalled();
  });
});

describe('CATCHUP-6 Not now on every step', () => {
  it('CATCHUP-6 a plain 48 pt button with the spoken label on the first and the last step; it closes', async () => {
    const { onNotNow } = await open(four);
    await screen.findByText('1 of 4', {}, slow);
    const check = () => {
      const s = flat(notNow().props.style);
      expect(Number(s.minHeight ?? s.height ?? 0)).toBeGreaterThanOrEqual(48);
      expect(Number(s.minWidth ?? s.width ?? (s.alignSelf === 'stretch' ? 999 : 0))).toBeGreaterThanOrEqual(48);
      expect(s.backgroundColor === undefined || s.backgroundColor === 'transparent').toBe(true); // not filled
      expect(within(notNow()).getByText('Skip these')).toBeTruthy(); // words, not an icon
    };
    check();
    for (const n of [2, 3, 4]) {
      fireEvent.press(next());
      await screen.findByText(`${n} of 4`);
    }
    check();
    fireEvent.press(notNow());
    expect(onNotNow).toHaveBeenCalledTimes(1);
  });
});

describe('CATCHUP-12 a post that is gone is "not found" and skipped', () => {
  it('CATCHUP-12 one of five given posts is not in the feed: the heading and "k of N" count the four that are visible', async () => {
    await open(four, TUE, { ghost: true });
    expect(await screen.findByRole('header', { name: '4 new since Tuesday' }, slow)).toBeTruthy();
    expect(screen.getByText('1 of 4')).toBeTruthy();
    expect(screen.queryByText(/of 5/)).toBeNull();
  });
  it('CATCHUP-12 none visible: nothing is drawn and the sheet closes (onNotNow once)', async () => {
    const be = FakeBackend.withFixture();
    const onNotNow = jest.fn();
    const ghost = { post_id: 'gone', author_id: MOM, author_name: 'Mom', published_at: '2026-12-05T15:00:00.000Z', media: [] } as unknown as FeedPost;
    await renderApp(<CatchUpSheet posts={[ghost]} since={TUE} onNotNow={onNotNow} onDone={jest.fn()} />, { be, user: 'jo' });
    await waitFor(() => expect(onNotNow).toHaveBeenCalledTimes(1), slow);
    expect(screen.queryByTestId('catch-up-sheet')).toBeNull();
  });
});

describe('CATCHUP-15 large text and Easy view', () => {
  it.each([true, false])('CATCHUP-15 Easy view %s: reading text is 17 or more, the body scrolls, both buttons sit outside the scroll, 48 pt', async (easyView) => {
    await open(four, TUE, { easyView });
    await screen.findByText('1 of 4', {}, slow);
    const scroll = screen.getByTestId('catch-up-scroll');
    for (const b of [next(), notNow()]) {
      expect(scroll.findAll((n) => n === b)).toHaveLength(0); // never inside the scrolling body
      const s = flat(b.props.style);
      expect(Number(s.minHeight ?? s.height ?? 0)).toBeGreaterThanOrEqual(48);
    }
    const heading = screen.getByRole('header', { name: '4 new since Tuesday' });
    const sizes = [heading, screen.getByText('From Mom and Pawpaw'), screen.getByText('1 of 4')].map((n) => Number(flat(n.props.style).fontSize));
    if (easyView) for (const s of sizes) expect(s).toBeGreaterThanOrEqual(17); // TYPE-3
    expect(Number(flat(screen.getByText('From Mom and Pawpaw').props.style).fontSize)).toBeGreaterThanOrEqual(17); // Body 17 reads
  });
});

describe('CATCHUP-16 every action is a tap, and the phone\'s Back is Not now', () => {
  it('CATCHUP-16 Next, Done and Not now are buttons with spoken labels (no swipe-only action)', async () => {
    await open(four);
    await screen.findByText('1 of 4', {}, slow);
    expect(next().props.accessibilityLabel).toMatch(/Next photo/);
    expect(notNow().props.accessibilityLabel).toBe('Skip these, close and see the Gallery');
    for (const n of [2, 3, 4]) {
      fireEvent.press(next());
      await screen.findByText(`${n} of 4`);
    }
    expect(screen.getByRole('button', { name: 'Done, back to the Gallery' })).toBeTruthy();
  });
  it('CATCHUP-16 Android back does what Not now does (and is handled, so the app does not exit)', async () => {
    const { onNotNow, onDone } = await open(four);
    await screen.findByText('1 of 4', {}, slow);
    act(() => {
      (BackHandler as unknown as { mockPressBack: () => void }).mockPressBack();
    });
    expect(onNotNow).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('CATCHUP-21 the sheet sits above the floating tab bar', () => {
  it('CATCHUP-21 with the web floating bar (96 pt) the sheet panel ends 96 pt above the screen bottom, so Next photo and Skip these are not under the bar', async () => {
    await open(four, TUE, { space: TAB_BAR_FLOAT_SPACE });
    await screen.findByText('1 of 4', {}, slow);
    const panel = flat(screen.getByTestId('catch-up-panel').props.style);
    expect(panel.bottom).toBe(TAB_BAR_FLOAT_SPACE);
    expect(panel.height).toBeUndefined(); // top and bottom bound it, so it cannot run off the top on a short screen
    expect(panel.top).toBeDefined();
  });
  it('CATCHUP-21 with no floating bar (iPhone and Android native bars, Easy view) the panel stays at the bottom', async () => {
    await open(four);
    await screen.findByText('1 of 4', {}, slow);
    expect(flat(screen.getByTestId('catch-up-panel').props.style).bottom).toBe(0);
  });
});
