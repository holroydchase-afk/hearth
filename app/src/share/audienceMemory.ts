// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BETA-AUD-2 / B8: the share sheet preselects THIS user's last audience, never anyone else's.
// The key includes the user id so two people on one phone never inherit each other's choice.
import { createLastPicks } from '@holroyd/building-blocks/app-kit';
import type { KV } from '../platform/kv';

const picks = (kv: KV) => createLastPicks({ kv, keyPrefix: 'hearth.lastAudience.v1' });

export const loadLastAudience = (kv: KV, userId: string, available: string[]): Promise<string[]> =>
  picks(kv).load(userId, available);

export const saveLastAudience = (kv: KV, userId: string, ids: string[]): Promise<void> => picks(kv).save(userId, ids);
