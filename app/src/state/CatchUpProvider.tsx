// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-2..13, 17 (docs/product/SPEC-CATCHUP.md, DEC-95): the one place that knows what is new and unseen, so the
// Gallery's sheet and the Feed tab's count never disagree. Seen state is phone-only (A3). Nothing here logs names,
// captions or URLs.
import React, { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FeedPost } from '../api/HearthApi';
import { unseenNewPosts } from '../feed/newForYou';
import { NEW_FOR_YOU_PLACEMENT } from '../feed/placement';
import { useApp, useFeed } from './AppContext';
import { CatchUpContext, loadCatchUp, saveCatchUp, type CatchUpValue } from './catchUp';
import { loadLastSeen } from './lastSeen';

interface Inner {
  user: string;
  /** CATCHUP-17: the last visit as read before this open saved its own. */
  lastSeenBeforeLoad: string | null;
  seenThrough: string | null;
  lastShownOpen: boolean;
  decided: boolean;
  sheet: { posts: FeedPost[]; since: string } | null;
}

const later = (a: string | null, b: string): string => (a && Date.parse(a) >= Date.parse(b) ? a : b);
const newestOf = (posts: FeedPost[]): string | null =>
  posts.reduce<string | null>((m, p) => (m === null || Date.parse(p.published_at) > Date.parse(m) ? p.published_at : m), null);

export function CatchUpProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const feed = useFeed();
  const me = app.session?.userId ?? null;
  const kv = app.deps.kv;
  const [st, setSt] = useState<Inner | null>(null);
  const ref = useRef<Inner | null>(null);
  const update = useCallback((next: Inner | null) => {
    ref.current = next;
    setSt(next);
  }, []);

  useEffect(() => {
    if (!me) return; // a stale value for someone else is ignored (user check below)
    let live = true;
    void Promise.all([loadLastSeen(kv, me), loadCatchUp(kv, me)]).then(([seen, c]) => {
      if (live)
        update({
          user: me,
          lastSeenBeforeLoad: seen,
          seenThrough: c.seenThrough,
          lastShownOpen: c.lastShownOpen,
          decided: false,
          sheet: null,
        });
    });
    return () => {
      live = false;
    };
  }, [kv, me, update]);

  const decide = useCallback(
    (posts: FeedPost[]) => {
      const cur = ref.current;
      if (!me || !cur || cur.user !== me || cur.decided) return;
      const fresh = unseenNewPosts(posts, cur.lastSeenBeforeLoad, cur.seenThrough, me);
      if (!fresh.length || !cur.lastSeenBeforeLoad) {
        update({ ...cur, decided: true }); // CATCHUP-8: nothing new, nothing saved
        return;
      }
      if (cur.lastShownOpen) {
        // CATCHUP-9: shown last open, so skipped now; those posts count on the Feed tab instead.
        void saveCatchUp(kv, me, { seenThrough: cur.seenThrough, lastShownOpen: false });
        update({ ...cur, decided: true, lastShownOpen: false });
        return;
      }
      update({ ...cur, decided: true, sheet: { posts: fresh, since: cur.lastSeenBeforeLoad } });
    },
    [kv, me, update],
  );

  const close = useCallback(() => {
    const cur = ref.current;
    if (!me || !cur || cur.user !== me || !cur.sheet) return;
    const newest = newestOf(cur.sheet.posts);
    const seenThrough = newest ? later(cur.seenThrough, newest) : cur.seenThrough;
    void saveCatchUp(kv, me, { seenThrough, lastShownOpen: true });
    update({ ...cur, sheet: null, seenThrough, lastShownOpen: true });
  }, [kv, me, update]);

  const markFeedSeen = useCallback(
    (posts: FeedPost[]) => {
      const cur = ref.current;
      if (!me || !cur || cur.user !== me || NEW_FOR_YOU_PLACEMENT !== 'catch-up-sheet') return;
      const fresh = unseenNewPosts(posts, cur.lastSeenBeforeLoad, cur.seenThrough, me);
      const newest = newestOf(fresh);
      if (!newest) return; // CATCHUP-11: the second time changes nothing
      const seenThrough = later(cur.seenThrough, newest);
      void saveCatchUp(kv, me, { seenThrough, lastShownOpen: cur.lastShownOpen });
      update({ ...cur, seenThrough, sheet: null });
    },
    [kv, me, update],
  );

  const on = NEW_FOR_YOU_PLACEMENT === 'catch-up-sheet';
  const count = useMemo(
    () =>
      on && me && st && st.user === me && st.decided && !st.sheet
        ? unseenNewPosts(feed.posts, st.lastSeenBeforeLoad, st.seenThrough, me).length
        : 0,
    [on, me, st, feed.posts],
  );
  const value = useMemo<CatchUpValue>(
    () => ({
      ready: on && !!st && st.user === me,
      count,
      sheet: on && st && st.user === me ? st.sheet : null,
      decide,
      close,
      markFeedSeen,
    }),
    [on, st, me, count, decide, close, markFeedSeen],
  );
  return <CatchUpContext.Provider value={value}>{children}</CatchUpContext.Provider>;
}
