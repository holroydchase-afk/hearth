// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// QueueItem -> bytes + sign-media spec: Building Blocks' prepareItem (/media) with Hearth's words injected.
// Video (SPEC-MEDIA 4.1, VID-14..17): cleaned MP4 is `display`, a JPEG poster is `thumb`; if no frame can be made
// (web, an unsupported codec) the bundled plain placeholder is used and the video still sends (staff-pm call, A1).
// Hearth's wire word is 'photo' (BB says 'image'), sizes are encrypted sizes, errors are ApiError (pipeline.ts).
import { prepareItem as bbPrepareItem, type PrepareDeps as BBPrepareDeps } from '@holroyd/building-blocks/media';
import { encryptedSize } from '../crypto/media';
import { readBytes } from '../platform/bytes';
import type { Prepared, QueueItem } from '../upload/queue';
import { expoManipulator } from './expoManipulator';
import { makePoster } from './expoPoster';
import { mapped } from './pipeline';
import { placeholderPoster } from './videoPosterPlaceholder';

export type PrepareDeps = Omit<BBPrepareDeps, 'sizeOf' | 'policy'>;

// Read when called, not at load, so tests that swap a module still get theirs.
const defaultDeps = (): PrepareDeps => ({ readBytes, manipulator: expoManipulator, makePoster, placeholderPoster });

export async function prepareItem(item: QueueItem, deps: PrepareDeps = defaultDeps()): Promise<Prepared> {
  const kind = item.kind === 'video' ? 'video' : 'image';
  const { spec, display, thumb } = await mapped(() =>
    bbPrepareItem({ ...item, kind, takenAt: item.takenAt ?? undefined }, { ...deps, sizeOf: encryptedSize }),
  );
  return { spec: { ...spec, kind: spec.kind === 'video' ? 'video' : 'photo' }, display, thumb };
}
