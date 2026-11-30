// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// On-device media pipeline (BETA-SHARE-2, -5, -6; SPEC-MEDIA 1.3): the logic lives in Building Blocks (/media).
// This file is the boundary where Hearth's words come back: the wire word is 'photo' (BB says 'image'), sizes are
// encrypted sizes, and BB's MediaError becomes Hearth's ApiError. Nothing about the file or its uri is in a thrown text.
import {
  MediaError,
  buildMediaSpec,
  verifyClean as bbVerifyClean,
  checkVideo as bbCheckVideo,
  processImage,
  processPoster as bbProcessPoster,
  processVideo as bbProcessVideo,
  type PipelineDeps,
  type ProcessedImage,
} from '@holroyd/building-blocks/media';
import { ApiError, type UploadItemSpec } from '../api/HearthApi';
import { encryptedSize } from '../crypto/media';

export {
  DISPLAY_LONG_EDGE,
  DISPLAY_QUALITY,
  THUMB_LONG_EDGE,
  THUMB_MAX_BYTES,
  THUMB_TARGET_BYTES,
  VIDEO_MAX_MS,
  fitLongEdge,
  hasExif,
  type Encoded,
  type LoadedImage,
  type Manipulator,
  type PipelineDeps,
  type ProcessedVideo,
} from '@holroyd/building-blocks/media';

export interface ProcessedPhoto extends Omit<ProcessedImage, 'kind'> {
  kind: 'photo';
}

/** BB's MediaError as Hearth's ApiError: unreadable or unsupported is 'EXIF' (fails closed); META_* and VIDEO_TOO_LONG keep their code. */
export function toApiError(e: unknown): unknown {
  if (!(e instanceof MediaError)) return e;
  return new ApiError(e.code === 'UNREADABLE' || e.code === 'UNSUPPORTED_POLICY' ? 'EXIF' : e.code);
}

/** Runs a BB call and maps its error (sync or async) at this boundary. */
export function mapped<T>(run: () => T): T {
  try {
    const r = run();
    return r instanceof Promise
      ? (r.catch((e: unknown) => {
          throw toApiError(e);
        }) as T)
      : r;
  } catch (e) {
    throw toApiError(e);
  }
}

/** verifyClean with Hearth's error: fails closed with ApiError META_<GROUP> (or EXIF if unreadable). For callers outside the pipeline (the web upload store). */
export const verifyCleanBytes = (bytes: Uint8Array): void => mapped(() => bbVerifyClean(bytes));

export const processPhoto = async (src: { uri: string }, deps: PipelineDeps): Promise<ProcessedPhoto> => ({
  ...(await mapped(() => processImage(src, deps))),
  kind: 'photo',
});
export const processPoster = (frameUri: string, deps: PipelineDeps) => mapped(() => bbProcessPoster(frameUri, deps));
export const checkVideo = (a: { durationMs: number | null | undefined }): void => mapped(() => bbCheckVideo(a));
export const processVideo = (
  src: { uri: string; durationMs: number | null | undefined },
  deps: Pick<PipelineDeps, 'readBytes'>,
) => mapped(() => bbProcessVideo(src, deps));

export function buildUploadSpec(p: ProcessedPhoto): UploadItemSpec {
  return { ...buildMediaSpec({ ...p, kind: 'image' }, { sizeOf: encryptedSize }), kind: 'photo' };
}
