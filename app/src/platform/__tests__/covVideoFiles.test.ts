// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (VID-18, SPEC-MEDIA 4.1): the phone's decrypted-video files. expo-file-system is native, so these tests use
// an in-memory stand-in with the same Directory/File/Paths shape; a real phone's cache folder is covered by manual runs.

jest.mock('expo-file-system', () => {
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>();
  const calls: string[] = [];
  const join = (p: { path?: string } | string, n: string) => `${typeof p === 'string' ? p : p.path}/${n}`;
  class Directory {
    path: string;
    name: string;
    constructor(parent: { path?: string } | string, name: string) {
      this.path = join(parent, name);
      this.name = name;
    }
    get exists() {
      return dirs.has(this.path);
    }
    create() {
      calls.push(`mkdir ${this.path}`);
      dirs.add(this.path);
    }
    delete() {
      calls.push(`rmdir ${this.path}`);
      dirs.delete(this.path);
      for (const k of [...files.keys()]) if (k.startsWith(`${this.path}/`)) files.delete(k);
    }
    list() {
      return [...files.keys()]
        .filter((k) => k.startsWith(`${this.path}/`) && !k.slice(this.path.length + 1).includes('/'))
        .map((k) => ({ name: k.slice(this.path.length + 1) }));
    }
  }
  class File {
    path: string;
    name: string;
    constructor(parent: { path?: string } | string, name: string) {
      this.path = join(parent, name);
      this.name = name;
    }
    get exists() {
      return files.has(this.path);
    }
    get uri() {
      return `file://${this.path}`;
    }
    create() {
      if (files.has(this.path)) throw new Error('exists');
      calls.push(`create ${this.path}`);
      files.set(this.path, new Uint8Array());
    }
    write(b: Uint8Array) {
      calls.push(`write ${this.path}`);
      files.set(this.path, new Uint8Array(b));
    }
    bytes() {
      return files.get(this.path)!;
    }
    delete() {
      calls.push(`delete ${this.path}`);
      files.delete(this.path);
    }
  }
  return { Directory, File, Paths: { cache: { path: '/cache' } }, __fs: { files, dirs, calls } };
});

import { videoFiles } from '../videoFiles';

const fs = () =>
  (require('expo-file-system') as { __fs: { files: Map<string, Uint8Array>; dirs: Set<string>; calls: string[] } })
    .__fs;

beforeEach(() => {
  fs().files.clear();
  fs().dirs.clear();
  fs().calls.length = 0;
});

describe('COV-PLAT videoFiles (phone): decrypted videos for the player', () => {
  it('COV-PLAT-1 write puts the bytes in cache/hearth-video/<media_id>.mp4 and returns its file uri', async () => {
    const uri = await videoFiles.write('m-123.mp4', new Uint8Array([1, 2, 3]));
    expect(uri).toBe('file:///cache/hearth-video/m-123.mp4');
    expect(fs().dirs.has('/cache/hearth-video')).toBe(true);
    expect([...fs().files.get('/cache/hearth-video/m-123.mp4')!]).toEqual([1, 2, 3]);
  });

  it('COV-PLAT-2 writing the same video again replaces the old file and does not recreate the folder', async () => {
    await videoFiles.write('m-1.mp4', new Uint8Array([9, 9]));
    fs().calls.length = 0;
    await videoFiles.write('m-1.mp4', new Uint8Array([4]));
    expect([...fs().files.get('/cache/hearth-video/m-1.mp4')!]).toEqual([4]);
    expect(fs().calls).toEqual([
      'delete /cache/hearth-video/m-1.mp4',
      'create /cache/hearth-video/m-1.mp4',
      'write /cache/hearth-video/m-1.mp4',
    ]);
  });

  it.each(['../m.mp4', 'm.mov', 'm 1.mp4', '.mp4', 'm.mp4/x', 'm.thumb'])(
    'COV-PLAT-3 write refuses the unsafe name %p and writes nothing',
    async (name) => {
      await expect(videoFiles.write(name, new Uint8Array([1]))).rejects.toThrow('bad name');
      expect(fs().files.size).toBe(0);
      expect(fs().calls).toEqual([]);
    },
  );

  it('COV-PLAT-4 remove deletes that one video and leaves the others', async () => {
    await videoFiles.write('a.mp4', new Uint8Array([1]));
    await videoFiles.write('b.mp4', new Uint8Array([2]));
    await videoFiles.remove!('a.mp4');
    expect([...fs().files.keys()]).toEqual(['/cache/hearth-video/b.mp4']);
  });

  it('COV-PLAT-5 remove of a video that is not there, or of an unsafe name, touches nothing', async () => {
    await videoFiles.write('b.mp4', new Uint8Array([2]));
    fs().calls.length = 0;
    await expect(videoFiles.remove!('gone.mp4')).resolves.toBeUndefined();
    await expect(videoFiles.remove!('../b.mp4')).resolves.toBeUndefined();
    expect(fs().calls).toEqual([]);
    expect(fs().files.size).toBe(1);
  });

  it('COV-PLAT-6 clear (sign-out, start-up) deletes the whole folder, and is safe when there is none', async () => {
    await expect(videoFiles.clear!()).resolves.toBeUndefined();
    expect(fs().calls).toEqual([]);
    await videoFiles.write('a.mp4', new Uint8Array([1]));
    await videoFiles.write('b.mp4', new Uint8Array([2]));
    await videoFiles.clear!();
    expect(fs().files.size).toBe(0);
    expect(fs().dirs.has('/cache/hearth-video')).toBe(false);
  });
});
