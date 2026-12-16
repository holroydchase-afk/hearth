// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-QUEUE (postcard): the words that name who a post goes to (To: line, Send button, "Shared with ...", face tiles)
// and how many face tiles fit across, including Easy view and large text (GUX-R1, DEC-91).
import type { Circle } from '../../api/types';
import {
  namesLine,
  othersIn,
  recipientsLine,
  shareTileColumns,
  TILE_INSET,
  tileColumns,
  tileName,
  wordEm,
} from '../postcard';

function g(id: string, name: string, members: string[], kind?: Circle['kind']): Circle {
  return { circle_id: id, name, member_count: members.length, member_names: members, ...(kind ? { kind } : {}) };
}

const EVERYONE = g('all', 'Everyone', ['Chase', 'Gammy', 'Pawpaw', 'Mom'], 'everyone');
const DAD = g('dad', "Dad's side", ['Chase', 'Gammy', 'Pawpaw']);
const MOM = g('mom', "Mom's side", ['Chase', 'Nana', 'Gammy']);
const SOLO = g('solo', 'Just me', ['Chase']);

describe('postcard: names', () => {
  it('COV-QUEUE-P1 namesLine: none, one, two, three and many', () => {
    expect(namesLine([])).toBe('');
    expect(namesLine(['Gammy'])).toBe('Gammy');
    expect(namesLine(['Gammy', 'Pawpaw'])).toBe('Gammy and Pawpaw');
    expect(namesLine(['Gammy', 'Pawpaw', 'Mom'])).toBe('Gammy, Pawpaw and 1 more');
    expect(namesLine(['A', 'B', 'C', 'D', 'E', 'F'])).toBe('A, B and 4 more');
  });

  it('COV-QUEUE-P2 othersIn leaves me out; signed out (me unknown) lists everyone', () => {
    expect(othersIn(DAD, 'Chase')).toEqual(['Gammy', 'Pawpaw']);
    expect(othersIn(DAD, null)).toEqual(['Chase', 'Gammy', 'Pawpaw']);
    expect(othersIn(DAD, 'Someone else')).toEqual(['Chase', 'Gammy', 'Pawpaw']);
  });

  it('COV-QUEUE-P3 othersIn on a group of only me still names me, never an empty tile', () => {
    expect(othersIn(SOLO, 'Chase')).toEqual(['Chase']);
  });

  it('COV-QUEUE-P4 tileName: a parent sees the group\'s name, "Everyone" for the everyone group', () => {
    expect(tileName(DAD, 'Chase', true)).toBe("Dad's side");
    expect(tileName(EVERYONE, 'Chase', true)).toBe('Everyone');
    expect(tileName({ ...EVERYONE, name: 'The Holroyds' }, 'Chase', true)).toBe('Everyone');
  });

  it("COV-QUEUE-P5 tileName: anyone else sees the people, never a group's name", () => {
    expect(tileName(DAD, 'Chase', false)).toBe('Gammy and Pawpaw');
    expect(tileName(DAD, 'Chase', false)).not.toContain("Dad's side");
    expect(tileName(EVERYONE, 'Chase', false)).toBe('Gammy, Pawpaw and 1 more');
  });
});

describe('postcard: recipientsLine', () => {
  const all = [EVERYONE, DAD, MOM];

  it('COV-QUEUE-P6 nothing picked: empty, so the To: line and Send say nothing', () => {
    expect(recipientsLine(all, [], 'Chase')).toBe('');
  });

  it('COV-QUEUE-P7 the everyone group picked (with others): "Everyone in the family"', () => {
    expect(recipientsLine(all, ['dad', 'all'], 'Chase')).toBe('Everyone in the family');
  });

  it('COV-QUEUE-P8 two groups: each person once, not me, in the order the groups are listed', () => {
    // Picked mom first, but DAD is listed first: Gammy, Pawpaw, then Nana (Gammy not twice).
    expect(recipientsLine(all, ['mom', 'dad'], 'Chase')).toBe('Gammy, Pawpaw and 1 more');
    expect(recipientsLine(all, ['mom'], 'Chase')).toBe('Nana and Gammy');
  });

  it('COV-QUEUE-P9 an id that is not a listed group is ignored', () => {
    expect(recipientsLine(all, ['gone'], 'Chase')).toBe('');
  });
});

describe('postcard: word width (GUX-R1)', () => {
  it('COV-QUEUE-P10 narrow, middling, wide, capital and plain letters each have their width', () => {
    expect(wordEm('i')).toBeCloseTo(0.3);
    expect(wordEm("'")).toBeCloseTo(0.3);
    expect(wordEm('’')).toBeCloseTo(0.3);
    expect(wordEm('I')).toBeCloseTo(0.3);
    expect(wordEm('f')).toBeCloseTo(0.42);
    expect(wordEm('–')).toBeCloseTo(0.42);
    expect(wordEm('(')).toBeCloseTo(0.42);
    expect(wordEm('m')).toBeCloseTo(0.9);
    expect(wordEm('W')).toBeCloseTo(0.9);
    expect(wordEm('G')).toBeCloseTo(0.7);
    expect(wordEm('a')).toBeCloseTo(0.6);
    expect(wordEm('')).toBe(0);
  });

  it('COV-QUEUE-P11 a word adds up its letters ("Gammy" = G .7 + a .6 + m .9 + m .9 + y .6)', () => {
    expect(wordEm('Gammy')).toBeCloseTo(3.7);
  });
});

describe('postcard: face tiles across (step 1, tileColumns)', () => {
  const base = { names: ['Gammy', 'Pawpaw'], rowWidth: 360, fontSize: 17, fontScale: 1, easyView: false };

  it('COV-QUEUE-P12 short names on a 360 px phone: 3 across', () => {
    expect(tileColumns(base)).toBe(3);
  });

  it('COV-QUEUE-P13 Easy view: 2 across, even with short names', () => {
    expect(tileColumns({ ...base, easyView: true })).toBe(2);
  });

  it('COV-QUEUE-P14 large text: 130% or more is 2 across; 129% with short names stays 3', () => {
    expect(tileColumns({ ...base, fontScale: 1.3 })).toBe(2);
    expect(tileColumns({ ...base, fontScale: 2 })).toBe(2);
    expect(tileColumns({ ...base, fontScale: 1.29 })).toBe(3);
  });

  it('COV-QUEUE-P15 one long word in any name (never cut): 2 across', () => {
    expect(tileColumns({ ...base, names: ['Gammy', 'Great-Grandmother Wilhelmina'] })).toBe(2);
  });

  it('COV-QUEUE-P16 a name is measured by its widest word, not the whole name', () => {
    expect(tileColumns({ ...base, names: ['Aunt Kim and Uncle Bob from Ohio'] })).toBe(3);
  });

  it("COV-QUEUE-P17 the edge: a word exactly the tile's room fits; a hair wider does not", () => {
    // "mm" = 1.8 em; at 10 pt that is 18 px. A 3-across tile has rowWidth / 3 - TILE_INSET of room.
    const at = (rowWidth: number) => tileColumns({ ...base, names: ['mm'], fontSize: 10, rowWidth });
    expect(at(3 * (18 + TILE_INSET))).toBe(3);
    expect(at(3 * (18 + TILE_INSET) - 1)).toBe(2);
  });

  it('COV-QUEUE-P18 smaller-than-normal text never makes a long word fit (measured at 100% at least)', () => {
    const at = (fontScale: number) =>
      tileColumns({ ...base, names: ['mm'], fontSize: 10, rowWidth: 3 * (18 + TILE_INSET) - 1, fontScale });
    expect(at(0.8)).toBe(2);
  });

  it('COV-QUEUE-P19 no names yet: 3 across', () => {
    expect(tileColumns({ ...base, names: [] })).toBe(3);
  });
});

describe('postcard: who-gets-it tiles across (step 2, shareTileColumns, DEC-91)', () => {
  const base = { names: ['Gammy', 'Pawpaw'], rowWidth: 360, fontSize: 17, fontScale: 1, easyView: false };

  it('COV-QUEUE-P20 short names: 2 across', () => {
    expect(shareTileColumns(base)).toBe(2);
  });

  it('COV-QUEUE-P21 Easy view: 1 across', () => {
    expect(shareTileColumns({ ...base, easyView: true })).toBe(1);
  });

  it('COV-QUEUE-P22 a word wider than a 2-across tile: 1 across; large text can push it there', () => {
    expect(shareTileColumns({ ...base, names: ['Wwwwwwwwwwwwwwwwwwww'] })).toBe(1);
    // "Gammy" 3.7 em × 17 = 62.9 px fits 172 px of room at 100%, but not at 300%.
    expect(shareTileColumns({ ...base, fontScale: 3 })).toBe(1);
  });

  it('COV-QUEUE-P23 the edge: exactly the room fits 2 across; a hair less room is 1', () => {
    const at = (rowWidth: number) =>
      shareTileColumns({ ...base, names: ['mm'], fontSize: 10, rowWidth, fontScale: 0.5 });
    expect(at(2 * (18 + TILE_INSET))).toBe(2);
    expect(at(2 * (18 + TILE_INSET) - 1)).toBe(1);
  });

  it('COV-QUEUE-P24 no names yet: 2 across', () => {
    expect(shareTileColumns({ ...base, names: [] })).toBe(2);
  });
});
