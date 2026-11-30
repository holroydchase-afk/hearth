// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Viewing media (SPEC-BB-MEDIA): the cache is Building Blocks' /media-cache; this adapter only fills in Hearth's
// words: a refusal is ApiError P0002 and the keychain entries keep their name (hearth.mediaKeys.v1.<userId>).
import {
  MediaCache as BBMediaCache,
  type DiskOptions as BBDiskOptions,
  type VideoFiles,
} from '@holroyd/building-blocks/media-cache';
import { ApiError, type HearthApi } from '../api/HearthApi';

export type { VideoFiles };
export type DiskOptions = Omit<BBDiskOptions, 'keyPrefix'>;

export class MediaCache extends BBMediaCache {
  constructor(
    api: HearthApi,
    o: { now?: () => number; maxEntries?: number; disk?: DiskOptions | null; videoFiles?: VideoFiles | null } = {},
  ) {
    super(api, {
      ...o,
      disk: o.disk ? { ...o.disk, keyPrefix: 'hearth.mediaKeys.v1' } : null,
      notFound: () => new ApiError('P0002'),
    });
  }
}
