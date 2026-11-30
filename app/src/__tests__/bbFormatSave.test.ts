// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBI-10, BBI-11 (docs/product/SPEC-BB-SMALL.md, R129): saveToPhone and the format helpers are Building Blocks' code.
// Hearth keeps its import paths and its words ("person", "photo"); behaviour is unchanged.

describe('BBI-10 format helpers come from Building Blocks /app-kit', () => {
  const bb = () => require('@holroyd/building-blocks/app-kit');
  const mine = () => require('../ui/format');

  it('BBI-10 shortDate, andList, initialOf, relativeTime, longDay and the month lists are BB', () => {
    for (const k of ['shortDate', 'andList', 'initialOf', 'relativeTime', 'longDay', 'LONG_MONTHS', 'SHORT_MONTHS']) {
      expect(mine()[k]).toBe(bb()[k]);
    }
  });
  it('BBI-10 people() keeps the no-break space and the words person/people', () => {
    expect(mine().people(1)).toBe('1 person');
    expect(mine().people(0)).toBe('0 people');
    expect(mine().people(3)).toBe('3 people');
  });
  it('BBI-10 photos() keeps its plain space (no look change)', () => {
    expect(mine().photos(1)).toBe('1 photo');
    expect(mine().photos(2)).toBe('2 photos');
  });
});

describe('BBI-11 saveToPhone is built by Building Blocks createSaveToPhone', () => {
  it('BBI-11 the phone build saves through expo-media-library/legacy and Hearth keeps the jpg name', async () => {
    jest.resetModules();
    const requestPermissionsAsync = jest.fn(async () => ({ granted: true }));
    const saveToLibraryAsync = jest.fn(async () => undefined);
    jest.doMock('expo-media-library/legacy', () => ({ requestPermissionsAsync, saveToLibraryAsync }));
    const created: string[] = [];
    jest.doMock('expo-file-system', () => ({
      Paths: { cache: 'cache' },
      File: class {
        exists = false;
        uri: string;
        constructor(_dir: string, name: string) {
          created.push(name);
          this.uri = `file:///cache/${name}`;
        }
        delete() {}
        create() {}
        write() {}
      },
    }));
    const { saveToPhone } = require('../platform/saveToPhone');
    await expect(saveToPhone(new Uint8Array([1]), 'hearth-abc12345')).resolves.toBe('saved');
    expect(requestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(created).toEqual(['hearth-abc12345.jpg']);
    expect(saveToLibraryAsync).toHaveBeenCalledWith('file:///cache/hearth-abc12345.jpg');
  });
  it('BBI-11 permission refused gives denied and writes nothing', async () => {
    jest.resetModules();
    jest.doMock('expo-media-library/legacy', () => ({
      requestPermissionsAsync: async () => ({ granted: false }),
      saveToLibraryAsync: jest.fn(),
    }));
    const { saveToPhone } = require('../platform/saveToPhone');
    await expect(saveToPhone(new Uint8Array([1]), 'hearth-abc12345')).resolves.toBe('denied');
  });
  it("BBI-11 the web file builds BB's saver with the jpg extension (Metro picks BB's .web twin)", () => {
    jest.resetModules();
    const made = jest.fn(() => async () => 'saved' as const);
    jest.doMock('@holroyd/building-blocks/platform', () => ({ createSaveToPhone: made }));
    const { saveToPhone } = require('../platform/saveToPhone.web');
    expect(made).toHaveBeenCalledWith(expect.objectContaining({ extension: 'jpg' }));
    expect(typeof saveToPhone).toBe('function');
  });
});
