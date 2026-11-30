// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// DEC-73 (Chase, Nov 19): Share is a postcard. docs/product/SPEC-REDESIGN.md 1j, SHARE-PC-1..SHARE-PC-12 (SHARE-PC-13 is
// Playwright in app/e2e-web/demo.spec.js; SHARE-PC-14 is a manual phone check). Reference look: direction B of
// /mnt/project-files/design/share-redo-2026-11-19/share-tester.html. Written first (red), Nov 19, by qa-tdd.
//
// Seams the engineer builds (named here so the tests can find them; the behaviour is what is checked):
//   - testID "share-card" on the card, testID "share-to" on its To: section (the line "To: <names>" lives inside).
//   - Each face tile's spoken label is "<name>, N people, picked" / "..., not picked" (any role).
//   - The big photo shows "1 of 3" in words; each thumbnail is a button "Show photo N"; the Add tile is a button
//     whose words are "Add".
//   - Nav gets goFeed() (wired to /feed in app/_layout.tsx and the demo); Send calls it instead of goPhotos().
//   - "Shared with <names>." is app state Feed reads (shown when Share and Feed share one AppProvider).
//   - src/share/postcard.ts  export function namesLine(names: string[]): string   (SHARE-PC-9's wording).
// Retargeted Nov 21 by qa-tdd for DEC-79: Share opens on an empty postcard whose "Add photos" target opens the picker
// (SHARE-ST-1..9, src/screens/__tests__/shareStart.test.tsx). With no pickBulk in deps, a parent's target uses pickPhotos.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { ApiError } from '../../api/HearthApi';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import type { Circle, Space } from '../../api/types';
import { memoryKV, type KV } from '../../platform/kv';
import { saveLastAudience } from '../../share/audienceMemory';
import { expectGrandparentSafe, renderApp, screenWords, type FixtureUser } from '../../test/renderApp';
import { seedPost } from '../../test/seed';
import { paletteFor, photoShadow } from '@holroyd/building-blocks/native';
import { UploadQueue } from '../../upload/queue';
import type { AppDeps } from '../../state/AppContext';
import { FeedScreen } from '../FeedScreen';
import { ShareScreen } from '../ShareScreen';

const DAD = "Grandparents – Dad's side";
const MOM = "Grandparents – Mom's side";
const { chase, jo } = FIXTURE.users;
const light = () => paletteFor(Platform.OS as 'ios', false);
const slow = { timeout: 5000 };

type Inst = ReturnType<typeof screen.getByTestId>;
const flat = (s: unknown) =>
  (StyleSheet.flatten((typeof s === 'function' ? (s as (p: object) => unknown)({ pressed: false }) : s) as never) ??
    {}) as Record<string, unknown>;
const isHost = (n: Inst) => typeof n.type === 'string';
const hostOrder = () => screen.UNSAFE_root.findAll(isHost) as Inst[];
const inside = (n: Inst, root: Inst) => {
  for (let p: Inst | null = n; p; p = p.parent) if (p === root) return true;
  return false;
};
function wordsIn(root: Inst): string {
  const parts: string[] = [];
  const walk = (c: unknown) => {
    if (typeof c === 'string' || typeof c === 'number') parts.push(String(c));
    else if (Array.isArray(c)) c.forEach(walk);
  };
  for (const t of root.findAll((n: Inst) => n.type === Text)) walk(t.props.children);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

const photo = (i: number) => ({ uri: `file:///pick/${i}.jpg`, kind: 'photo' as const, width: 4032, height: 3024 });
const photos = (n: number, from = 1) => Array.from({ length: n }, (_, i) => photo(from + i));
const easyKV = (u: FixtureUser) =>
  memoryKV({ [`hearth.prefs.v1.${FIXTURE.users[u].id}`]: JSON.stringify({ easyView: true }) });

/** Render Share (with Feed beside it when asked, in one AppProvider) and get to the "New post" page with `n` photos. */
async function openPostcard(
  opts: { user?: FixtureUser; n?: number; kv?: KV; be?: FakeBackend; deps?: Partial<AppDeps>; withFeed?: boolean } = {},
) {
  const pickPhotos = jest.fn(async () => ({ items: photos(opts.n ?? 1) }));
  const ui = opts.withFeed ? (
    <>
      <ShareScreen />
      <FeedScreen />
    </>
  ) : (
    <ShareScreen />
  );
  const r = await renderApp(ui, {
    user: opts.user ?? 'chase',
    kv: opts.kv,
    be: opts.be,
    deps: { pickPhotos, ...opts.deps },
  });
  await waitFor(async () => {
    const pickBtn = screen.queryAllByRole('button', { name: /^Add photos/ })[0];
    if (pickBtn && !(r.deps.pickPhotos as jest.Mock).mock.calls.length) fireEvent.press(pickBtn);
    expect((r.deps.pickPhotos as jest.Mock).mock.calls.length).toBeGreaterThan(0);
  }, slow);
  await screen.findByRole('header', { name: 'New post' }, slow);
  return { ...r, pickPhotos: r.deps.pickPhotos as jest.Mock };
}

/** DEC-91: the tiles live on step 2; "Next: who gets it" gets there. */
async function toWho() {
  fireEvent.press(await screen.findByRole('button', { name: 'Next: who gets it' }, slow));
  await screen.findByRole('header', { name: 'Who gets it?' }, slow);
}
const tile = (name: string | RegExp) =>
  screen.getByLabelText(
    typeof name === 'string' ? new RegExp(`^${esc(name)}, \\d+ (person|people), (not )?picked$`) : name,
  );
const tiles = () =>
  screen.UNSAFE_root.findAll(
    (n: Inst) => isHost(n) && /, \d+ (person|people), (not )?picked$/.test(String(n.props.accessibilityLabel ?? '')),
  ) as Inst[];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** DEC-91: the summary line on step 2 ("<names> will see your photos."), with its "will see" tail dropped; '' when nothing is picked. */
function toWords(): string {
  const t = wordsIn(screen.getByTestId('share-summary'));
  return /^Nothing is picked/.test(t) ? '' : t.replace(/ will see .*$/, '');
}
const sendButton = () =>
  screen
    .getAllByRole('button')
    .find((b) => /^(Send to |Next: who gets it$)/.test(String(b.props.accessibilityLabel ?? wordsIn(b))))!;

/** A family with Everyone and 5 groups, for SHARE-PC-5. */
function sixCircles(): Circle[] {
  const g = (id: string, name: string, names: string[], kind: Circle['kind'] = 'group'): Circle => ({
    circle_id: id,
    name,
    member_count: names.length,
    member_names: names,
    kind,
    parent_ids: [],
  });
  return [
    g(
      FIXTURE.circles.everyone.id,
      'Everyone',
      ['Alex', 'Chase', 'Grandma Jo', 'Grandpa Earl', 'Nana Ruth'],
      'everyone',
    ),
    g(FIXTURE.circles.dadSide.id, DAD, ['Chase', 'Grandma Jo', 'Grandpa Earl']),
    g(FIXTURE.circles.momSide.id, MOM, ['Alex', 'Chase', 'Nana Ruth']),
    g('00000000-0000-4000-8000-000000000301', 'Our house', ['Alex', 'Chase']),
    g('00000000-0000-4000-8000-000000000302', 'Aunts and uncles', ['Aunt Kim', 'Chase', 'Tammy']),
    g('00000000-0000-4000-8000-000000000303', 'Cousins', ['Aunt Kim', 'Chase', 'Tammy']),
  ];
}

afterEach(() => jest.restoreAllMocks());

describe('SHARE-PC-1 one "New post" page holding a card', () => {
  it('SHARE-PC-1 (DEC-91) the card (c.surface, photo shadow) holds the big photo and the note box, in that order; no dashed divider, no To:; nothing but the pinned Next button below it', async () => {
    await openPostcard({ n: 3 });
    const card = screen.getByTestId('share-card');
    const c = light();
    const shadowed = [card, card.parent]
      .filter(Boolean)
      .some((n) => flat(n!.props.style).boxShadow === photoShadow(false)!.boxShadow);
    expect({ fill: flat(card.props.style).backgroundColor, shadowed }).toEqual({ fill: c.surface, shadowed: true });

    const order = hostOrder();
    const at = (n: Inst) => order.indexOf(n);
    const big = screen.getByText('1 of 3');
    const note = screen.getByLabelText('Say something, optional');
    const divider = card.findAll(
      (n: Inst) => isHost(n) && flat(n.props.style).borderStyle === 'dashed' && n.props.accessibilityRole !== 'button',
    );
    expect(
      divider.filter((n: Inst) => flat(n.props.style).borderWidth === 2 && flat(n.props.style).height === 6),
    ).toHaveLength(0);
    expect(screen.queryByTestId('share-to')).toBeNull();
    expect(wordsIn(card)).not.toMatch(/To:/);
    expect([big, note].map((n) => inside(n, card))).toEqual([true, true]);
    expect(at(big) < at(note)).toBe(true);

    // Below the card: only the pinned button's words (and the step/hint lines).
    const send = sendButton();
    const after = order.filter(
      (n) => at(n) > at(card) && !inside(n, card) && (n.type as unknown) === 'Text' && !inside(n, send),
    );
    expect(after.map((n) => wordsIn(n)).filter((w) => !/^Step 1 of 2$/.test(w))).toEqual([]);
    expect(screen.queryByRole('header', { name: 'Who can see it' })).toBeNull();
  });
});

describe('SHARE-PC-2 the big photo, thumbnails and Add', () => {
  it('SHARE-PC-2 3 photos: "1 of 3", thumbnails, tapping one makes it "2 of 3"; Add (48 pt, word under the icon) reopens the picker', async () => {
    const { pickPhotos } = await openPostcard({ n: 3 });
    expect(screen.getByText('1 of 3')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Show photo 2' }));
    expect(await screen.findByText('2 of 3')).toBeTruthy();
    const add = screen.getAllByRole('button').find((b) => wordsIn(b) === 'Add');
    expect(add).toBeTruthy();
    const calls = pickPhotos.mock.calls.length;
    fireEvent.press(add!);
    await waitFor(() => expect(pickPhotos.mock.calls.length).toBe(calls + 1));
    expectGrandparentSafe();
  });

  it('SHARE-PC-2 HARD-2 Add keeps the 10 max and says how many were left out', async () => {
    const { pickPhotos } = await openPostcard({ n: 3 });
    pickPhotos.mockResolvedValueOnce({ items: photos(9, 10) });
    fireEvent.press(screen.getAllByRole('button').find((b) => wordsIn(b) === 'Add')!);
    expect(await screen.findByText('1 of 10')).toBeTruthy();
    expect(screen.getByText(/10 at a time.*2 photos were left out/)).toBeTruthy();
  });

  it('SHARE-PC-2 one photo: no "1 of 1"', async () => {
    await openPostcard({ n: 1 });
    expect(screen.queryByText('1 of 1')).toBeNull();
    expect(screen.getAllByRole('button').some((b) => wordsIn(b) === 'Add')).toBe(true);
  });
});

describe('SHARE-PC-3 one note field, no title', () => {
  it('SHARE-PC-3 (DEC-91) exactly one text field, "Say something, optional" (placeholder and label); no Title, no "What\'s happening?"', async () => {
    await openPostcard({ n: 1 });
    const inputs = screen.UNSAFE_queryAllByType(TextInput);
    expect(inputs.map((i) => i.props.accessibilityLabel)).toEqual(['Say something, optional']);
    expect(inputs[0]!.props.placeholder).toBe('Say something, optional');
    expect(screenWords()).not.toMatch(/\bTitle\b|What's happening\?/);
    expectGrandparentSafe();
  });

  it('SHARE-PC-3 Send saves the note as the caption and title null; an empty note sends caption null', async () => {
    const enqueue = jest.spyOn(UploadQueue.prototype, 'enqueue');
    const first = await openPostcard({ n: 1 });
    fireEvent.changeText(screen.getByLabelText('Say something, optional'), '  First snow! ');
    await toWho();
    fireEvent.press(tile(DAD));
    fireEvent.press(sendButton());
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    expect(enqueue.mock.calls[0]![0]).toMatchObject({ caption: 'First snow!', title: null });
    first.unmount();

    await openPostcard({ n: 1 });
    await toWho();
    fireEvent.press(tile(DAD));
    fireEvent.press(sendButton());
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(2));
    expect(enqueue.mock.calls[1]![0]).toMatchObject({ caption: null, title: null });
  });
});

describe('SHARE-PC-4 old titles still show; new posts have none', () => {
  it("SHARE-PC-4 an old post's title shows on Feed; a post sent from the postcard shows no title line", async () => {
    const be = FakeBackend.withFixture();
    const old = await seedPost(be, { title: 'Mia turns 5', caption: 'Cake' });
    await openPostcard({ be, withFeed: true });
    expect(await screen.findByTestId(`post-title-${old.id}`, {}, slow)).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Say something, optional'), 'Leaf pile');
    await toWho();
    fireEvent.press(tile(DAD));
    fireEvent.press(sendButton());
    await waitFor(
      () =>
        expect(Object.values(be.state.posts).some((p) => p.caption === 'Leaf pile' && p.status === 'published')).toBe(
          true,
        ),
      slow,
    );
    const mine = Object.values(be.state.posts).find((p) => p.caption === 'Leaf pile')!;
    expect(mine.title ?? null).toBeNull();
    await screen.findByText('Leaf pile', {}, slow);
    expect(screen.queryByTestId(`post-title-${mine.id}`)).toBeNull();
  });
});

describe('SHARE-PC-5 face tiles inside the card (parents)', () => {
  async function six(kv?: KV) {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    jest.spyOn(api, 'myCircles').mockResolvedValue(sixCircles());
    await openPostcard({ be, kv, deps: { api } });
    await toWho();
    await waitFor(() => expect(tiles()).toHaveLength(6));
  }
  /** Columns from a tile's width (or flexBasis) as a share of its row, on the tile or one of its two wrappers. */
  const across = (t: Inst) => {
    for (let n: Inst | null = t, i = 0; n && i < 3; n = n.parent, i++) {
      const s = flat(n.props.style);
      const w = s.width ?? s.flexBasis;
      if (typeof w === 'string' && w.endsWith('%')) return Math.floor(100 / parseFloat(w) + 0.05);
    }
    return null;
  };

  it('SHARE-PC-5 (DEC-91) Everyone and 5 groups: 6 tiles on step 2 (in share-tiles-grid), Everyone first, each "<name>, N people, not picked", 2 across here (GUX-R1), no sideways scroll', async () => {
    await six();
    const card = screen.getByTestId('share-tiles-grid');
    const all = tiles();
    expect(all.every((t) => inside(t, card))).toBe(true);
    expect(String(all[0]!.props.accessibilityLabel)).toMatch(/^Everyone, \d+ people, not picked$/);
    expect(all.map((t) => String(t.props.accessibilityLabel).split(',')[0])).toEqual([
      'Everyone',
      DAD,
      MOM,
      'Our house',
      'Aunts and uncles',
      'Cousins',
    ]);
    // Retargeted Nov 19 by engineer for GUX-R1, flagged for qa-tdd: "Grandparents" is wider than a 3-across tile on
    // this 375 pt test phone, so these tiles go 2 across (the column rule is in shareGux.test.tsx).
    expect(all.map(across)).toEqual(Array(6).fill(2));
    const to = screen.getByTestId('share-tiles-grid');
    expect((to.findAll((n: Inst) => n.type === ScrollView && n.props.horizontal) as Inst[]).length).toBe(0);
    expect(wordsIn(all[1]!)).toMatch(/3 people/);
    expectGrandparentSafe();
  });

  it('SHARE-PC-5 (DEC-91) Easy view On: 1 across (FLOW-9)', async () => {
    await six(easyKV('chase'));
    expect(tiles().map(across)).toEqual(Array(6).fill(1));
    expectGrandparentSafe();
  });
});

describe('SHARE-PC-6 a relative who can post sees people, never group names', () => {
  it('SHARE-PC-6 (DEC-91) tiles and the summary line name people (≤2, then "and N more"); no group name anywhere; no Everyone (BETA-AUD-21)', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    const space: Space = {
      space_id: FIXTURE.space.id,
      name: FIXTURE.space.name,
      role: 'viewer',
      inviter_name: 'Chase',
      can_post: true,
      reply_audience: 'parents',
    };
    jest.spyOn(api, 'mySpaces').mockResolvedValue([space]);
    jest
      .spyOn(api, 'myCircles')
      .mockResolvedValue(
        sixCircles().concat([
          {
            circle_id: '00000000-0000-4000-8000-000000000304',
            name: 'Kids',
            member_count: 5,
            member_names: ['Alex', 'Chase', 'Grandma Jo', 'Nana Ruth', 'Tammy'],
            kind: 'group',
            parent_ids: [],
          },
        ]),
      );
    await openPostcard({ user: 'jo', be, deps: { api } });
    await toWho();
    await waitFor(() => expect(tiles().length).toBeGreaterThan(0));
    const labels = tiles().map((t) => String(t.props.accessibilityLabel));
    const GROUP = /Everyone|Grandparents|Dad's side|Mom's side|Our house|Aunts and uncles|Cousins|Kids/;
    expect(labels.filter((l) => GROUP.test(l))).toEqual([]);
    // Grandma Jo is the sender, so she isn't named on her own tiles.
    expect(labels.some((l) => /^Chase and Grandpa Earl, \d+ (person|people), not picked$/.test(l))).toBe(true);
    expect(labels.some((l) => /^Alex, Chase and 2 more, \d+ people, not picked$/.test(l))).toBe(true);
    expect(wordsIn(screen.getByTestId('share-card'))).not.toMatch(GROUP);
    fireEvent.press(tile(/^Chase and Grandpa Earl, /));
    expect(toWords()).toBe('Chase and Grandpa Earl');
    expect(toWords()).not.toMatch(GROUP);
  });
});

describe('SHARE-PC-7 nothing is picked at the start', () => {
  it('SHARE-PC-7 (DEC-91) a saved last audience ticks nothing: every tile "not picked", the summary says "Nothing is picked yet. Tap one or more."', async () => {
    const kv = memoryKV();
    await saveLastAudience(kv, chase.id, [FIXTURE.circles.dadSide.id]);
    await openPostcard({ kv });
    await toWho();
    await waitFor(() => expect(tiles().length).toBe(3));
    expect(
      tiles()
        .map((t) => String(t.props.accessibilityLabel))
        .filter((l) => !l.endsWith('not picked')),
    ).toEqual([]);
    expect(wordsIn(screen.getByTestId('share-summary'))).toBe('Nothing is picked yet. Tap one or more.');
  });

  // Retargeted Nov 21 by qa-tdd for DEC-79 (SHARE-ST-4): only 11+ picked reach bulk review, so 12 photos, not 4.
  it('SHARE-PC-7 bulk: a saved last audience ticks nothing on the review either; Send waits', async () => {
    const kv = memoryKV();
    await saveLastAudience(kv, chase.id, [FIXTURE.circles.dadSide.id]);
    const day = Array.from({ length: 12 }, (_, i) => ({
      uri: `file:///picked/IMG_pc7_${i}.jpg`,
      type: 'image' as const,
      mimeType: 'image/jpeg',
      width: 4032,
      height: 3024,
      exif: { DateTimeOriginal: `2024:07:04 ${String(i + 1).padStart(2, '0')}:00:00` },
    }));
    await renderApp(<ShareScreen />, { user: 'chase', kv, deps: { pickBulk: jest.fn(async () => ({ assets: day })) } });
    fireEvent.press(await screen.findByRole('button', { name: 'Add photos, up to 100 at a time' }, slow));
    await screen.findByText('12 photos from 1 day');
    expect(screen.queryByText(`Send to: ${DAD}`)).toBeNull();
    const boxes = await screen.findAllByRole('checkbox');
    for (const b of boxes) expect(b.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByRole('button', { name: 'Send 12 photos' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });
});

describe('SHARE-PC-8 tapping a tile picks it', () => {
  it('SHARE-PC-8 tap: "picked", accent check and accent border (not color alone); tap again: "not picked"', async () => {
    await openPostcard();
    await toWho();
    await waitFor(() => expect(tiles().length).toBe(3));
    fireEvent.press(tile(DAD));
    const picked = screen.getByLabelText(new RegExp(`^${esc(DAD)}, \\d+ people, picked$`));
    const c = light();
    const borders = [picked, ...(picked.findAll((n: Inst) => isHost(n)) as Inst[])]
      .map((n) => flat(n.props.style))
      .filter((s) => Number(s.borderWidth ?? 0) > 0 && s.borderColor === c.accent);
    // Widened Nov 19 by engineer for GUX-R4, flagged for qa-tdd: the check may sit in accentInk on a filled accent disc.
    const checks = picked.findAll(
      (n: Inst) =>
        (/check/.test(JSON.stringify(n.props.name ?? '')) && n.props.tintColor === c.accent) ||
        (n.type === Text && /[✓✔]/.test(String(n.props.children)) && flat(n.props.style).color === c.accent) ||
        (isHost(n) &&
          flat(n.props.style).backgroundColor === c.accent &&
          n.findAll((m: Inst) => /check/.test(JSON.stringify(m.props.name ?? '')) && m.props.tintColor === c.accentInk)
            .length > 0),
    );
    expect({ border: borders.length > 0, check: checks.length > 0 }).toEqual({ border: true, check: true });
    fireEvent.press(picked);
    expect(screen.getByLabelText(new RegExp(`^${esc(DAD)}, \\d+ people, not picked$`))).toBeTruthy();
  });
});

describe('SHARE-PC-9 (DEC-91) the summary line names the people', () => {
  const namesLine = (names: string[]): string =>
    (require('../../share/postcard') as { namesLine: (n: string[]) => string }).namesLine(names);
  it('SHARE-PC-9 unit: ≤2 names, then "and N more"', () => {
    expect(namesLine([])).toBe('');
    expect(namesLine(['Gammy'])).toBe('Gammy');
    expect(namesLine(['Gammy', 'Pawpaw'])).toBe('Gammy and Pawpaw');
    expect(namesLine(['Gammy', 'Pawpaw', 'Mom'])).toBe('Gammy, Pawpaw and 1 more');
    expect(namesLine(['Gammy', 'Pawpaw', 'Mom', 'Aunt Kim', 'Tammy'])).toBe('Gammy, Pawpaw and 3 more');
  });

  it('SHARE-PC-9 Everyone gives "Everyone in the family"; two groups give the union of their people (not me), each once', async () => {
    await openPostcard();
    await toWho();
    await waitFor(() => expect(tiles().length).toBe(3));
    fireEvent.press(tile(DAD));
    expect(toWords()).toBe('Grandma Jo and Grandpa Earl');
    fireEvent.press(tile(MOM));
    // Dad's side (Jo, Earl) + Mom's side (Alex, Ruth); Chase is the sender.
    expect(toWords()).toMatch(/^[^,]+, [^,]+ and 2 more$/);
    fireEvent.press(tile('Everyone'));
    expect(toWords()).toBe('Everyone in the family');
  });
});

describe('SHARE-PC-10 the pinned button', () => {
  it('SHARE-PC-10 (DEC-91) step 1 "Next: who gets it"; step 2 nothing picked: Send off; a pick: "Send to <names>", on', async () => {
    await openPostcard();
    expect(screen.getByRole('button', { name: 'Next: who gets it' })).toBeTruthy();
    await toWho();
    await waitFor(() => expect(tiles().length).toBe(3));
    const off = screen.getByRole('button', { name: /^Send/ });
    expect(off.props.accessibilityState).toMatchObject({ disabled: true });
    fireEvent.press(tile(DAD));
    const on = screen.getByRole('button', { name: 'Send to Grandma Jo and Grandpa Earl' });
    expect(on.props.accessibilityState?.disabled ?? false).toBe(false);
    expect(screen.queryByRole('button', { name: 'Post' })).toBeNull();
  });

  it('SHARE-PC-10 (DEC-91) the button sits outside the scrolling page (pinned above the keyboard and tab bar)', async () => {
    await openPostcard();
    const btn = screen.getByRole('button', { name: 'Next: who gets it' });
    const card = screen.getByTestId('share-card');
    let scroller: Inst | null = null;
    for (let p: Inst | null = card.parent; p; p = p.parent)
      if (p.type === ScrollView || (p.type as unknown) === 'RCTScrollView') {
        scroller = p;
        break;
      }
    expect(scroller).toBeTruthy();
    expect(inside(btn, scroller!)).toBe(false);
  });
});

describe('SHARE-PC-11 Send lands on Feed', () => {
  it('SHARE-PC-11 (DEC-91) Send queues the post to the picked groups, shows the sent page; "See it in Feed" goes to Feed (not Gallery); no "Shared with" banner', async () => {
    const be = FakeBackend.withFixture();
    const enqueue = jest.spyOn(UploadQueue.prototype, 'enqueue');
    const { nav } = await openPostcard({ be, withFeed: true, n: 2 });
    fireEvent.changeText(screen.getByLabelText('Say something, optional'), 'Pumpkin patch');
    await toWho();
    fireEvent.press(tile(DAD));
    fireEvent.press(screen.getByRole('button', { name: 'Send to Grandma Jo and Grandpa Earl' }));
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    expect(enqueue.mock.calls[0]![0]).toMatchObject({
      space: FIXTURE.space.id,
      circleIds: [FIXTURE.circles.dadSide.id],
      caption: 'Pumpkin patch',
    });
    expect(enqueue.mock.calls[0]![0].items).toHaveLength(2);
    const goFeed = (nav as unknown as { goFeed: jest.Mock }).goFeed;
    await screen.findByRole('header', { name: 'Sent' }, slow);
    fireEvent.press(screen.getByRole('button', { name: 'See it in Feed' }));
    expect(goFeed).toHaveBeenCalled();
    expect(nav.goPhotos).not.toHaveBeenCalled();
    expect(screen.queryByText('Shared with Grandma Jo and Grandpa Earl.')).toBeNull();
    await waitFor(
      async () =>
        expect((await be.clientFor(jo.id).getFeed({ space: FIXTURE.space.id }))[0]?.caption).toBe('Pumpkin patch'),
      slow,
    );
  });
});

describe('SHARE-PC-12 a send error keeps everything', () => {
  it('SHARE-PC-12 (DEC-91) the notice shows on step 2; photos, note and picks stay; no Feed', async () => {
    jest.spyOn(UploadQueue.prototype, 'enqueue').mockRejectedValue(new ApiError('FAMILY_FULL'));
    const { nav } = await openPostcard({ n: 3 });
    fireEvent.changeText(screen.getByLabelText('Say something, optional'), 'Leaf pile');
    await toWho();
    fireEvent.press(tile(DAD));
    fireEvent.press(screen.getByRole('button', { name: 'Send to Grandma Jo and Grandpa Earl' }));
    expect(await screen.findByText(/Your family is full for now/)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Who gets it?' })).toBeTruthy(); // DEC-91: step 2 stays
    expect(screen.getByLabelText(new RegExp(`^${esc(DAD)}, \\d+ people, picked$`))).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('1 of 3', {}, slow)).toBeTruthy();
    expect(screen.getByLabelText('Say something, optional').props.value).toBe('Leaf pile');
    expect((nav as unknown as { goFeed: jest.Mock }).goFeed).not.toHaveBeenCalled();
    expect(nav.goPhotos).not.toHaveBeenCalled();
  });
});
