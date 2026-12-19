// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (A3): the phone's kept photo files (ciphertext only) in cache/hearth-media, named `<media_id>.<thumb|display>`.
// expo-file-system is native, so these tests use an in-memory stand-in with the same Directory/File/Paths shape.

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
      calls.push(`read ${this.path}`);
      return files.get(this.path)!;
    }
    delete() {
      calls.push(`delete ${this.path}`);
      files.delete(this.path);
    }
  }
  return { Directory, File, Paths: { cache: { path: '/cache' } }, __fs: { files, dirs, calls } };
});

import { fileMediaStore, mediaKeyStore } from '../mediaStore';
import { secureSessionStorage } from '../secureSession';

const fs = () =>
  (require('expo-file-system') as { __fs: { files: Map<string, Uint8Array>; dirs: Set<string>; calls: string[] } })
    .__fs;
const DIR = '/cache/hearth-media';

beforeEach(() => {
  fs().files.clear();
  fs().dirs.clear();
  fs().calls.length = 0;
});

describe('COV-PLAT fileMediaStore (phone): kept photo files', () => {
  it('COV-PLAT-7 a written thumb and display read back byte for byte from cache/hearth-media', async () => {
    await fileMediaStore.write('m-1.thumb', new Uint8Array([1, 2]));
    await fileMediaStore.write('m-1.display', new Uint8Array([3, 4, 5]));
    expect(fs().dirs.has(DIR)).toBe(true);
    expect([...(await fileMediaStore.read('m-1.thumb'))!]).toEqual([1, 2]);
    expect([...(await fileMediaStore.read('m-1.display'))!]).toEqual([3, 4, 5]);
  });

  it('COV-PLAT-8 writing again overwrites the same file without creating it twice or remaking the folder', async () => {
    await fileMediaStore.write('m-1.thumb', new Uint8Array([1]));
    fs().calls.length = 0;
    await fileMediaStore.write('m-1.thumb', new Uint8Array([7, 7]));
    expect(fs().calls).toEqual([`write ${DIR}/m-1.thumb`]);
    expect([...(await fileMediaStore.read('m-1.thumb'))!]).toEqual([7, 7]);
  });

  it('COV-PLAT-9 read of a photo that is not kept gives null (it is fetched again)', async () => {
    await expect(fileMediaStore.read('m-404.thumb')).resolves.toBeNull();
  });

  it.each(['../m-1.thumb', 'm-1.jpg', 'm 1.thumb', 'm-1.thumb/x', '.thumb', 'm-1.mp4'])(
    'COV-PLAT-10 the unsafe name %p is never read, written or deleted',
    async (name) => {
      await fileMediaStore.write('m-1.thumb', new Uint8Array([1]));
      fs().calls.length = 0;
      await expect(fileMediaStore.read(name)).resolves.toBeNull();
      await expect(fileMediaStore.write(name, new Uint8Array([2]))).resolves.toBeUndefined();
      await expect(fileMediaStore.remove(name)).resolves.toBeUndefined();
      expect(fs().calls).toEqual([]);
      expect([...fs().files.keys()]).toEqual([`${DIR}/m-1.thumb`]);
    },
  );

  it('COV-PLAT-11 remove deletes one kept file, and a missing one is a no-op', async () => {
    await fileMediaStore.write('a.thumb', new Uint8Array([1]));
    await fileMediaStore.write('a.display', new Uint8Array([2]));
    await fileMediaStore.remove('a.thumb');
    await expect(fileMediaStore.remove('zzz.thumb')).resolves.toBeUndefined();
    expect([...fs().files.keys()]).toEqual([`${DIR}/a.display`]);
  });

  it('COV-PLAT-12 list names only kept photo files, and is empty when there is no folder yet', async () => {
    await expect(fileMediaStore.list()).resolves.toEqual([]);
    await fileMediaStore.write('a.thumb', new Uint8Array([1]));
    await fileMediaStore.write('b.display', new Uint8Array([2]));
    fs().files.set(`${DIR}/stray.tmp`, new Uint8Array([0])); // something else in the folder
    expect((await fileMediaStore.list()).sort()).toEqual(['a.thumb', 'b.display']);
  });

  it('COV-PLAT-13 clear (sign-out) deletes the whole folder, and is safe when there is none', async () => {
    await expect(fileMediaStore.clear()).resolves.toBeUndefined();
    expect(fs().calls).toEqual([]);
    await fileMediaStore.write('a.thumb', new Uint8Array([1]));
    await fileMediaStore.clear();
    expect(fs().files.size).toBe(0);
    await expect(fileMediaStore.list()).resolves.toEqual([]);
  });

  it('COV-PLAT-14 the keys that open kept files live in the keychain-backed session store', () => {
    expect(mediaKeyStore).toBe(secureSessionStorage);
  });
});
