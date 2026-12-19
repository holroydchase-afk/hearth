// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBMED-11..21: the media pipeline family is a thin set of adapters over Building Blocks' /media, /media/expo and
// /media/testing (docs/product/SPEC-BB-MEDIA.md, PR5). Red until the adapters exist. The existing media tests stay as the
// regression guard; these pin what is new: identity with BB, the photo/image word, ApiError at the boundary.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import * as BB from '@holroyd/building-blocks/media';
import * as BBExpo from '@holroyd/building-blocks/media/expo';
import * as BBTesting from '@holroyd/building-blocks/media/testing';
import { ApiError } from '../../api/HearthApi';
import { encryptedSize } from '../../crypto/media';
import * as jpegFx from '../../test/jpeg';
import * as mp4Fx from '../../test/mp4';
import * as captureDate from '../captureDate';
import * as clean from '../clean';
import * as cleanVideoMod from '../cleanVideo';
import * as expoManipulatorMod from '../expoManipulator';
import * as expoPosterMod from '../expoPoster';
import * as pickMod from '../pick';
import {
  buildUploadSpec,
  checkVideo,
  fitLongEdge,
  hasExif,
  processPhoto,
  processPoster,
  processVideo,
  type Manipulator,
} from '../pipeline';
import * as pixels from '../pixels';
import { MEDIA_POLICY } from '../policy';
import { prepareItem } from '../prepare';
import * as preview from '../preview';

const dir = join(__dirname, '..');
const src = (f: string) => readFileSync(join(dir, f), 'utf8');
const lines = (f: string) => src(f).trimEnd().split('\n').length;

function fakeManipulator(bytes: Uint8Array): { m: Manipulator; readBytes: (u: string) => Promise<Uint8Array> } {
  const m: Manipulator = {
    load: async (uri: string) => ({ width: 4000, height: 3000, handle: uri }),
    render: async (_img, size) => ({ uri: 'file:///cache/out.jpg', width: size.width, height: size.height }),
  };
  return { m, readBytes: async () => bytes };
}

describe('BBMED PR5: media pipeline switch', () => {
  it("BBMED-11 the pure pieces ARE Building Blocks' (identity), no second copy of clean, cleanVideo, pixels, captureDate, preview", () => {
    expect(clean.cleanImage).toBe(BB.cleanImage);
    expect(clean.verifyClean).toBe(BB.verifyClean);
    expect(cleanVideoMod.cleanVideo).toBe(BB.cleanVideo);
    expect(cleanVideoMod.verifyVideoClean).toBe(BB.verifyVideoClean);
    expect(cleanVideoMod.videoMimeType).toBe(BB.videoMimeType);
    expect(pixels.grayFromJpeg).toBe(BB.grayFromJpeg);
    expect(pixels.dHash64).toBe(BB.dHash64);
    expect(pixels.hamming).toBe(BB.hamming);
    expect(pixels.sharpness).toBe(BB.sharpness);
    expect(pixels.nearDuplicateGroups).toBe(BB.nearDuplicateGroups);
    expect(captureDate.captureInfo).toBe(BB.captureInfo);
    expect(captureDate.takenAtFromAsset).toBe(BB.takenAtFromAsset);
    expect(captureDate.phoneTimeZone).toBe(BB.phoneTimeZone);
    expect(preview.makePreviewBytes).toBe(BB.makePreviewBytes);
    expect(preview.PREVIEW_LONG_EDGE).toBe(BB.PREVIEW_LONG_EDGE);
    expect(fitLongEdge).toBe(BB.fitLongEdge);
    expect(hasExif).toBe(BB.hasExif);
    for (const f of ['clean.ts', 'cleanVideo.ts', 'pixels.ts', 'captureDate.ts', 'preview.ts']) {
      expect(src(f)).toContain('@holroyd/building-blocks/media');
      expect(lines(f)).toBeLessThan(25);
    }
  });

  it("BBMED-12 Hearth's MEDIA_POLICY is deep-equal to Building Blocks' default and is that same frozen object (MEDIA-5 pin test stays in policy.test.ts)", () => {
    expect(MEDIA_POLICY).toEqual(BB.MEDIA_POLICY);
    expect(MEDIA_POLICY).toBe(BB.MEDIA_POLICY);
    expect(Object.isFrozen(MEDIA_POLICY)).toBe(true);
    expect(Object.isFrozen(MEDIA_POLICY.fields)).toBe(true);
    expect(Object.isFrozen(MEDIA_POLICY.compression)).toBe(true);
    expect(MEDIA_POLICY.version).toBe(1);
    expect(lines('policy.ts')).toBeLessThan(15);
  });

  it("BBMED-13 the test builders are Building Blocks' /media/testing, re-exported at the old src/test paths", () => {
    expect(jpegFx.jpeg).toBe(BBTesting.jpeg);
    expect(jpegFx.iosReencode).toBe(BBTesting.iosReencode);
    expect(jpegFx.everything).toBe(BBTesting.everything);
    expect(jpegFx.SECRETS).toBe(BBTesting.SECRETS);
    expect(mp4Fx.movie).toBe(BBTesting.movie);
    expect(mp4Fx.box).toBe(BBTesting.box);
    expect(mp4Fx.VIDEO_SECRETS).toBe(BBTesting.VIDEO_SECRETS);
    const root = join(dir, '..', 'test');
    for (const f of ['jpeg.ts', 'mp4.ts']) {
      const s = readFileSync(join(root, f), 'utf8');
      expect(s).toContain('@holroyd/building-blocks/media/testing');
      expect(s.trimEnd().split('\n').length).toBeLessThan(30);
    }
  });

  it("BBMED-14 an image goes through prepareItem with the wire word 'photo' (BB says 'image'), sizes are encrypted sizes", async () => {
    const out = BBTesting.iosReencode(2048, 1536);
    const { m, readBytes } = fakeManipulator(out);
    const p = await prepareItem({ id: 'q1', uri: 'file:///pick/a.jpg', kind: 'photo' } as never, {
      readBytes,
      manipulator: m,
      makePoster: async () => null,
      placeholderPoster: async () => BBTesting.iosReencode(16, 9),
    });
    expect(p.spec).toMatchObject({ kind: 'photo', mime_type: 'image/jpeg', exif_stripped: true, duration_ms: null });
    expect((p.spec as { byte_size: number }).byte_size).toBe(encryptedSize(p.display.length));
    expect((p.spec as { thumb_byte_size: number }).thumb_byte_size).toBe(encryptedSize(p.thumb.length));
    expect(JSON.stringify(p.spec)).not.toContain('"image"');
  });

  it('BBMED-15 a video keeps kind video, encrypted sizes, and a placeholder poster injected from Hearth when no frame can be made', async () => {
    const mov = BBTesting.movie();
    const { m } = fakeManipulator(BBTesting.iosReencode(16, 9));
    const p = await prepareItem(
      { id: 'q2', uri: 'file:///pick/v.mp4', kind: 'video', durationMs: 5000, width: 1280, height: 720 } as never,
      {
        readBytes: async () => mov,
        manipulator: m,
        makePoster: async () => null,
        placeholderPoster: async () => BBTesting.iosReencode(16, 9),
      },
    );
    expect(p.spec).toMatchObject({ kind: 'video', exif_stripped: true, duration_ms: 5000, width: 1280, height: 720 });
    expect((p.spec as { byte_size: number }).byte_size).toBe(encryptedSize(p.display.length));
    expect((p.spec as { thumb_byte_size: number }).thumb_byte_size).toBe(encryptedSize(p.thumb.length));
    expect(src('prepare.ts')).toContain('videoPosterPlaceholder');
  });

  it("BBMED-16 prepareItem with no deps still builds Hearth's defaults (signature prepareItem(item, deps?) unchanged)", () => {
    expect(prepareItem.length).toBeLessThanOrEqual(2);
    const s = src('prepare.ts');
    expect(s).toContain('@holroyd/building-blocks/media');
    expect(s).toContain('encryptedSize');
    expect(s).not.toMatch(/function (poster|processPhoto)\b/);
    expect(lines('prepare.ts')).toBeLessThan(60);
  });

  it("BBMED-17 processPhoto / buildUploadSpec keep Hearth's words: kind 'photo', exif_stripped true, encrypted sizes", async () => {
    const out = BBTesting.iosReencode(2048, 1536);
    const { m, readBytes } = fakeManipulator(out);
    const p = await processPhoto({ uri: 'file:///pick/a.jpg' }, { manipulator: m, readBytes });
    expect(p.kind).toBe('photo');
    expect(p.mime_type).toBe('image/jpeg');
    const spec = buildUploadSpec(p);
    expect(spec).toMatchObject({ kind: 'photo', exif_stripped: true, duration_ms: null });
    expect(spec.byte_size).toBe(encryptedSize(p.display.bytes.length));
    const poster = await processPoster('file:///frame.jpg', { manipulator: m, readBytes });
    expect(poster.bytes.length).toBeGreaterThan(0);
  });

  it("BBMED-18 errors stay Hearth's ApiError at the boundary: unreadable output is 'EXIF', too long is VIDEO_TOO_LONG, no uri in the text", async () => {
    const { m, readBytes } = fakeManipulator(new Uint8Array([1, 2, 3]));
    const e1 = await processPhoto({ uri: 'file:///secret/name.jpg' }, { manipulator: m, readBytes }).catch((e) => e);
    expect(e1).toBeInstanceOf(ApiError);
    expect(e1.code).toBe('EXIF');
    expect(String(e1.message)).not.toContain('secret');
    const e2 = await processVideo({ uri: 'file:///secret/v.mov', durationMs: 5000 }, { readBytes }).catch((e) => e);
    expect(e2).toBeInstanceOf(ApiError);
    expect(e2.code).toBe('EXIF');
    expect(() => checkVideo({ durationMs: 61_000 })).toThrow(ApiError);
    expect(() => checkVideo({ durationMs: null })).toThrow(expect.objectContaining({ code: 'VIDEO_TOO_LONG' }));
    const e3 = await prepareItem({ id: 'q3', uri: 'file:///x.mov', kind: 'video', durationMs: 61_000 } as never, {
      readBytes,
      manipulator: m,
      makePoster: async () => null,
      placeholderPoster: async () => new Uint8Array(),
    }).catch((e) => e);
    expect(e3).toBeInstanceOf(ApiError);
    expect(e3.code).toBe('VIDEO_TOO_LONG');
    const e4 = await prepareItem({ id: 'q4', uri: 'file:///x.jpg', kind: 'photo' } as never, {
      readBytes,
      manipulator: m,
      makePoster: async () => null,
      placeholderPoster: async () => new Uint8Array(),
    }).catch((e) => e);
    expect(e4).toBeInstanceOf(ApiError);
    expect(e4.code).toBe('EXIF');
  });

  it("BBMED-19 the Expo adapters are Building Blocks' /media/expo: manipulator, poster, duration units", () => {
    expect(expoManipulatorMod.expoManipulator).toBe(BBExpo.expoManipulator);
    expect(expoPosterMod.makePoster).toBe(BBExpo.makePoster);
    expect(pickMod.pickedDurationMs).toBe(BBExpo.pickedDurationMs);
    for (const f of ['expoManipulator.ts', 'expoPoster.ts']) {
      expect(src(f)).toContain('@holroyd/building-blocks/media/expo');
      expect(lines(f)).toBeLessThan(15);
    }
  });

  it("BBMED-20 pick.ts is a thin wrapper: Hearth's names and limits (10, BULK_PICK_LIMIT), items say 'photo', no expo import of its own", () => {
    const s = src('pick.ts');
    expect(s).toContain('@holroyd/building-blocks/media/expo');
    expect(s).not.toMatch(/from 'expo-/);
    expect(s).toContain('BULK_PICK_LIMIT');
    expect(typeof pickMod.pickPhotos).toBe('function');
    expect(typeof pickMod.pickBulk).toBe('function');
    expect(lines('pick.ts')).toBeLessThan(50);
  });

  it('BBMED-21 no expo-* import in src/media outside the three adapters, and no leftover copies of the seeded logic', () => {
    const adapters = new Set(['expoManipulator.ts', 'expoPoster.ts', 'pick.ts']);
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      if (adapters.has(f)) continue;
      expect(`${f}: ${/from 'expo-/.test(src(f))}`).toBe(`${f}: false`);
    }
    // the logic moved out: none of these Hearth files may still hold the JPEG or MP4 walkers
    expect(src('clean.ts')).not.toContain('0xff');
    expect(src('cleanVideo.ts')).not.toContain('moov');
    expect(src('pixels.ts')).not.toContain('jpeg-js');
    expect(src('pipeline.ts')).not.toContain('THUMB_GUESS_MARGIN');
  });

  it("BBMED-22 the upload queue and API contract keep the word 'photo' (QueueItem.kind, UploadItemSpec.kind): no change there", () => {
    const q = readFileSync(join(dir, '..', 'upload', 'queue.ts'), 'utf8');
    expect(q).toContain("kind: 'photo' | 'video'");
    expect(readFileSync(join(dir, '..', 'api', 'types.ts'), 'utf8')).toMatch(/MediaKind = 'photo' \| 'video'/);
  });
});
