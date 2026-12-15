// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (VID-18 on the web): a decrypted video lives only in the tab's memory as a blob: URL, never a file, and is
// revoked when the player closes or at sign-out. URL.createObjectURL/revokeObjectURL are watched with spies.
import { mediaKeyStore, fileMediaStore } from '../mediaStore.web';
import { videoFiles } from '../videoFiles.web';

let made: { url: string; blob: Blob }[];
let revoked: string[];

beforeEach(async () => {
  made = [];
  revoked = [];
  jest.spyOn(URL, 'createObjectURL').mockImplementation((b: Blob | MediaSource) => {
    const url = `blob:hearth/${made.length + 1}`;
    made.push({ url, blob: b as Blob });
    return url;
  });
  jest.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => {
    revoked.push(u);
  });
  await videoFiles.clear!(); // the module keeps its urls across tests
  revoked.length = 0;
});

afterEach(() => jest.restoreAllMocks());

describe('COV-PLAT videoFiles (web): blob URLs only', () => {
  it('COV-PLAT-15 write returns a blob: URL of an mp4 holding the bytes', async () => {
    const url = await videoFiles.write('m-1.mp4', new Uint8Array([1, 2, 3]));
    expect(url).toBe('blob:hearth/1');
    expect(made[0]!.blob.type).toBe('video/mp4');
    expect(made[0]!.blob.size).toBe(3);
    expect(revoked).toEqual([]);
  });

  it('COV-PLAT-16 writing the same video again revokes the old URL first', async () => {
    const a = await videoFiles.write('m-1.mp4', new Uint8Array([1]));
    const b = await videoFiles.write('m-1.mp4', new Uint8Array([2]));
    expect(b).not.toBe(a);
    expect(revoked).toEqual([a]);
  });

  it('COV-PLAT-17 remove revokes that one URL and forgets it; removing again does nothing', async () => {
    const a = await videoFiles.write('a.mp4', new Uint8Array([1]));
    await videoFiles.write('b.mp4', new Uint8Array([2]));
    await videoFiles.remove!('a.mp4');
    await videoFiles.remove!('a.mp4');
    await videoFiles.remove!('never.mp4');
    expect(revoked).toEqual([a]);
  });

  it('COV-PLAT-18 clear (sign-out) revokes every URL still held, then holds none', async () => {
    const a = await videoFiles.write('a.mp4', new Uint8Array([1]));
    const b = await videoFiles.write('b.mp4', new Uint8Array([2]));
    await videoFiles.clear!();
    expect(revoked.sort()).toEqual([a, b].sort());
    revoked.length = 0;
    await videoFiles.clear!();
    expect(revoked).toEqual([]);
  });
});

describe('COV-PLAT mediaStore (web): viewed photos are never kept (A3)', () => {
  it('COV-PLAT-19 the web build has no kept-photo store and no key store', () => {
    expect(fileMediaStore).toBeNull();
    expect(mediaKeyStore).toBeNull();
  });
});
