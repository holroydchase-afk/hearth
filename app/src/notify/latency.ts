// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// AE-10 / BETA-NOTIFY-1: when did each notice reach this phone? Kept on the phone only (never sent anywhere).
// The report Chase copies has delays in seconds, no post ids. Logic lives in Building Blocks.
import {
  createArrivalLog,
  timingReport as bbTimingReport,
  type Arrival,
  type TimingReport,
} from '@holroyd/building-blocks/app-kit';
import type { KV } from '../platform/kv';

export type { Arrival, TimingReport };

const log = (kv: KV) => createArrivalLog({ kv, keyPrefix: 'hearth.latency.v1', max: 200 });

export const loadArrivals = (kv: KV, userId: string): Promise<Arrival[]> => log(kv).load(userId);

/** Sign-out: nothing about notices stays on a shared phone (privacy-security review). */
export const clearArrivals = (kv: KV, userId: string): Promise<void> => log(kv).clear(userId);

/** Keeps the first arrival per post (a later tap on the same notice doesn't count). */
export const recordArrival = (kv: KV, userId: string, postId: string, arrivedAt: number): Promise<void> =>
  log(kv).record(userId, postId, arrivedAt);

export function timingReport(arrivals: Arrival[], posts: { post_id: string; published_at: string }[]): TimingReport {
  return bbTimingReport(
    arrivals,
    posts.map((p) => ({ id: p.post_id, published_at: p.published_at })),
    { title: 'Hearth notice timing' },
  );
}
