// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// The pickers: Building Blocks' pickSome / pickMany (/media/expo) with Hearth's limits and word ('photo' on the queue).
// Videos are offered only when the server has video_posting on for this person (FLAG-5). Bulk keeps EXIF in memory
// for the capture date only (BETA-BULK-1/2); the pipeline re-encodes and refuses any output with EXIF.
import { pickMany, pickSome } from '@holroyd/building-blocks/media/expo';
import { BULK_PICK_LIMIT, type PickedAsset } from '../share/bulk';
import type { QueueItem } from '../upload/queue';

export { pickedDurationMs } from '@holroyd/building-blocks/media/expo';

export type PickResult = { items: QueueItem[] } | { denied: true };

/** Up to 10 photos in one go (BETA-SHARE-1). No editing step, no extra taps. */
export async function pickPhotos(limit = 10, opts: { videos: boolean } = { videos: false }): Promise<PickResult> {
  const r = await pickSome({ limit, videos: opts.videos });
  return 'denied' in r
    ? r
    : { items: r.items.map((i) => ({ ...i, kind: i.kind === 'video' ? ('video' as const) : ('photo' as const) })) };
}

/** BETA-BULK-1/2: up to BULK_PICK_LIMIT photos (and videos, so we can say they were skipped). WEB-APP-34: `imagesOnly` on the real-backend web build. */
export async function pickBulk(
  opts: { videos: boolean; imagesOnly?: boolean } = { videos: false },
): Promise<{ assets: PickedAsset[] } | { denied: true }> {
  const r = await pickMany({ limit: BULK_PICK_LIMIT, ...opts });
  // Same fields; Hearth's `type` is the picker's own word narrowed to its four kinds.
  return 'denied' in r ? r : { assets: r.assets as PickedAsset[] };
}
