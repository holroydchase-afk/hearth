// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (BBI-11): on the web, "Save to my phone" downloads the file; a browser has no photo library, so the library
// Hearth hands Building Blocks must never ask for a permission or save anywhere. Jest resolves BB's phone build, so BB's
// createSaveToPhone is replaced with a recorder to see exactly what the web file passes in.

type Lib = {
  requestPermissionsAsync(w?: boolean): Promise<{ granted: boolean }>;
  saveToLibraryAsync(u: string): Promise<unknown>;
};

function load() {
  let got: { library: Lib; extension?: string } | undefined;
  let mod: { saveToPhone: (b: Uint8Array, n: string) => Promise<string> } | undefined;
  const saver = jest.fn(async (_b: Uint8Array, _n: string) => 'saved' as const);
  jest.isolateModules(() => {
    jest.doMock('@holroyd/building-blocks/platform', () => ({
      createSaveToPhone: (o: { library: Lib; extension?: string }) => {
        got = o;
        return saver;
      },
    }));
    mod = require('../saveToPhone.web');
  });
  return { got: got!, saver, mod: mod! };
}

afterEach(() => jest.dontMock('@holroyd/building-blocks/platform'));

describe('COV-PLAT saveToPhone.web: no photo library in a browser', () => {
  it('COV-PLAT-24 the library always says yes without asking (a browser download needs no permission)', async () => {
    const { got } = load();
    await expect(got.library.requestPermissionsAsync(true)).resolves.toEqual({ granted: true });
    await expect(got.library.requestPermissionsAsync()).resolves.toEqual({ granted: true });
  });

  it('COV-PLAT-25 saving to the library is a no-op that keeps nothing', async () => {
    const { got } = load();
    await expect(got.library.saveToLibraryAsync('blob:x')).resolves.toBeUndefined();
  });

  it('COV-PLAT-26 saveToPhone is the saver BB built, with the jpg extension', async () => {
    const { got, saver, mod } = load();
    expect(got.extension).toBe('jpg');
    await expect(mod.saveToPhone(new Uint8Array([1]), 'hearth-abc')).resolves.toBe('saved');
    expect(saver).toHaveBeenCalledWith(new Uint8Array([1]), 'hearth-abc');
  });
});
