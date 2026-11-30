// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// UI-27 / FIRSTMIN-1: the letters in a person's round face on a post (moved from initial.test.ts when SPEC-BB-THEME
// deleted `initial` and kept no app-kit initials helper in app/src; Share's tiles draw their own letter in Building Blocks).
import { faceLetters } from '../format';

describe('UI-27 FIRSTMIN-1 face letters', () => {
  it.each([
    ['The Millers', 'M'],
    ['the smiths', 'S'],
    ['Sam', 'S'],
    ['Theo', 'T'],
    ['  grandma Jo', 'GJ'],
    ['The', 'T'],
    ['', '?'],
    ['   ', '?'],
    ['Grandma Jo', 'GJ'],
    ['Grandpa Earl', 'GE'],
    ['Nana Ruth', 'NR'],
    ['The Smith Family', 'SF'],
    ['  grandma   jo  ', 'GJ'],
    ['Mary Ann Lee', 'MA'],
  ])('UI-27 %p gives %p', (name, want) => {
    expect(faceLetters(name)).toBe(want);
  });

  it('FIRSTMIN-1 Grandma Jo and Grandpa Earl no longer share a face', () => {
    expect(faceLetters('Grandma Jo')).not.toBe(faceLetters('Grandpa Earl'));
  });
});
