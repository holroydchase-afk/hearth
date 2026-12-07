// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-13 (docs/product/SPEC-CATCHUP.md, DEC-95): the one selector every consumer calls. Written first (red), Dec 7.
//
// THE ENGINEER'S CONTRACT FOR ALL CATCHUP-* TESTS (module paths; everything else is found by role, label and words):
//   app/src/feed/newForYou.ts          export function unseenNewPosts(posts, lastSeenBeforeLoad: string|null,
//                                        seenThrough: string|null, me: string): T[]   (others' posts, oldest first,
//                                        published after the LATER of lastSeenBeforeLoad and seenThrough; [] when
//                                        lastSeenBeforeLoad is null (first open, OPEN-5))
//   app/src/feed/placement.ts          export const NEW_FOR_YOU_PLACEMENT: 'catch-up-sheet' | 'gallery-row'
//                                        ('catch-up-sheet' by default; read at call time through the module binding
//                                        so jest.mock of this module flips it)
//   app/src/state/catchUp.ts           export type CatchUpState = { seenThrough: string | null; lastShownOpen: boolean }
//                                      export async function loadCatchUp(kv, userId): Promise<CatchUpState>
//                                      export async function saveCatchUp(kv, userId, s: CatchUpState): Promise<void>
//                                        key `hearth.catchUp.v1.<user>`, JSON {seenThrough, lastShownOpen}
//                                      export function useFeedNewCount(): number   (unseen posts, whole posts; 0 until
//                                        the first successful load; read by the Feed tab)
//   app/src/screens/CatchUpSheet.tsx   export function CatchUpSheet({ posts, since, onNotNow, onDone })
//                                        testIDs: `catch-up-sheet` (root), `catch-up-scroll` (the scrolling body),
//                                        buttons found by role and spoken label; the post is the full PostCard; posts
//                                        not found in feed state are skipped; if none are left it renders nothing and
//                                        calls onNotNow once. Heading is role=header "N new <since>", the sender line
//                                        "From <andList>", the step "k of N". Rendered by GalleryScreen OUTSIDE
//                                        `gallery-scroll`.
//   app/src/screens/TabBar.tsx         HearthTabBar gets `feedNew?: number`; tabSpoken(tab, newMessages, feedNew = 0)
//                                        says "Feed, 2 new"; the badge text is "2" or "9+" (testID `feed-new-badge`).
// Gallery wiring is tested through GalleryScreen / FeedScreen (src/test/redesignScreens).
import { newForYou, unseenNewPosts } from '../newForYou';

const p = (id: string, author_id: string, published_at: string) => ({ post_id: id, author_id, published_at });
const ME = 'u-jo';
const TUE = '2026-12-01T12:00:00-05:00';
const four = [
  p('d', 'u-mom', '2026-12-06T10:00:00-05:00'),
  p('a', 'u-mom', '2026-12-02T10:00:00-05:00'),
  p('c', 'u-paw', '2026-12-05T10:00:00-05:00'),
  p('b', 'u-paw', '2026-12-03T10:00:00-05:00'),
  p('mine', ME, '2026-12-04T10:00:00-05:00'),
  p('old', 'u-mom', '2026-11-30T10:00:00-05:00'),
];

describe('CATCHUP-13 one selector, unseenNewPosts', () => {
  it('CATCHUP-13 4 posts, lastSeenBeforeLoad Tuesday, seenThrough null: the 4 ids, oldest first, mine and older left out', () => {
    expect(unseenNewPosts(four, TUE, null, ME).map((x) => x.post_id)).toEqual(['a', 'b', 'c', 'd']);
  });
  it('CATCHUP-13 with nothing seen it extends newForYou: same ids and order', () => {
    expect(unseenNewPosts(four, TUE, null, ME)).toEqual(newForYou(four, TUE, ME));
  });
  it('CATCHUP-13 seenThrough hides everything at or before it (the later of the two wins)', () => {
    expect(unseenNewPosts(four, TUE, '2026-12-03T10:00:00-05:00', ME).map((x) => x.post_id)).toEqual(['c', 'd']);
    expect(unseenNewPosts(four, '2026-12-05T10:00:00-05:00', '2026-12-02T10:00:00-05:00', ME).map((x) => x.post_id)).toEqual(['d']);
  });
  it('CATCHUP-13 first ever open (no last visit) and a damaged one: nothing, even with seenThrough set', () => {
    expect(unseenNewPosts(four, null, null, ME)).toEqual([]);
    expect(unseenNewPosts(four, 'not a time', null, ME)).toEqual([]);
    expect(unseenNewPosts(four, null, '2026-12-03T10:00:00-05:00', ME)).toEqual([]);
  });
  it('CATCHUP-13 only my own posts, or an empty list: zero', () => {
    expect(unseenNewPosts([p('mine', ME, '2026-12-04T10:00:00-05:00')], TUE, null, ME)).toEqual([]);
    expect(unseenNewPosts([], TUE, null, ME)).toEqual([]);
  });
  it('CATCHUP-13 a post at exactly the last-visit time is not new, one a millisecond later is (time zone offsets compare as instants)', () => {
    const edge = [p('x', 'u-mom', '2026-12-01T17:00:00.000Z'), p('y', 'u-mom', '2026-12-01T17:00:00.001Z')];
    expect(unseenNewPosts(edge, TUE, null, ME).map((x) => x.post_id)).toEqual(['y']);
  });
});
