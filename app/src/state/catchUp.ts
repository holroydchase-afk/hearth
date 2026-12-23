// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-7/8/9/10 (docs/product/SPEC-CATCHUP.md, DEC-95, A3): what this person has seen of the new posts, kept on
// this phone only: one KV key per person, `hearth.catchUp.v1.<user>` = { seenThrough, lastShownOpen }.
import { createContext, useContext } from 'react';
import type { FeedPost } from '../api/HearthApi';
import type { KV } from '../platform/kv';

export type CatchUpState = { seenThrough: string | null; lastShownOpen: boolean };

const key = (u: string) => `hearth.catchUp.v1.${u}`;
const FRESH: CatchUpState = { seenThrough: null, lastShownOpen: false };

/** Damaged, missing or unreadable reads as "nothing seen yet, not shown last time". */
export async function loadCatchUp(kv: KV, userId: string): Promise<CatchUpState> {
  try {
    const raw = await kv.getItem(key(userId));
    if (!raw) return { ...FRESH };
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ...FRESH };
    const o = v as Record<string, unknown>;
    const st = typeof o.seenThrough === 'string' && !Number.isNaN(Date.parse(o.seenThrough)) ? o.seenThrough : null;
    return { seenThrough: st, lastShownOpen: o.lastShownOpen === true };
  } catch {
    return { ...FRESH };
  }
}

export async function saveCatchUp(kv: KV, userId: string, s: CatchUpState): Promise<void> {
  try {
    await kv.setItem(key(userId), JSON.stringify({ seenThrough: s.seenThrough, lastShownOpen: s.lastShownOpen }));
  } catch {
    /* ignore: the next open just shows a little more */
  }
}

/** What the screens share (the provider is in CatchUpProvider.tsx). */
export interface CatchUpValue {
  /** The phone's seen state has been read. */
  ready: boolean;
  /** Whole unseen new posts for the Feed tab; 0 until the first successful load, and while the sheet is open. */
  count: number;
  /** The cohort the sheet walks, or null when no sheet should show. */
  sheet: { posts: FeedPost[]; since: string } | null;
  /** Gallery, after the first good load: decide once whether the sheet shows (CATCHUP-2, 8, 9). */
  decide: (posts: FeedPost[]) => void;
  /** Not now, Done, or Android back: marks the cohort seen (CATCHUP-7). Safe to call twice. */
  close: () => void;
  /** Feed opened: marks what it shows as seen (CATCHUP-11). */
  markFeedSeen: (posts: FeedPost[]) => void;
}

export const NO_CATCHUP: CatchUpValue = {
  ready: false,
  count: 0,
  sheet: null,
  decide: () => {},
  close: () => {},
  markFeedSeen: () => {},
};

export const CatchUpContext = createContext<CatchUpValue>(NO_CATCHUP);

export function useCatchUp(): CatchUpValue {
  return useContext(CatchUpContext);
}

/** CATCHUP-10: the small count on the Feed tab (whole posts). */
export function useFeedNewCount(): number {
  return useContext(CatchUpContext).count;
}
