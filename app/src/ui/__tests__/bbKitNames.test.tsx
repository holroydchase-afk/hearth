// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// SPEC-BB-THEME H3 (BBT-12), written first (red) by qa-tdd, Nov 30. Chase: adopt BB's names and props, no aliases.
// FaceTile -> AvatarTile (faces -> avatars, unit), AddPhotoCard -> AddCard (icon required), PostcardStamp -> DateStamp,
// AddTile gains text. initial() goes; tile letters are AvatarTile's own (BB QA-R6: NOT app-kit initialOf).
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AddCard, AddTile, AvatarTile, DateStamp, ThemeProvider } from '@holroyd/building-blocks/native';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { FONT } from '../fonts';

const SRC = path.join(__dirname, '..', '..');
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') out.push(...walk(p));
    } else if (/\.tsx?$/.test(e.name) && p !== __filename) out.push(p);
  }
  return out;
}
function hits(re: RegExp): string[] {
  const out: string[] = [];
  for (const f of walk(SRC)) {
    const text = fs.readFileSync(f, 'utf8');
    for (const m of text.matchAll(new RegExp(re.source, 'g')))
      out.push(`${path.relative(SRC, f)}:${text.slice(0, m.index).split('\n').length}  ${m[0]}`);
  }
  return out;
}
const wrap = (ui: React.ReactElement) => render(<ThemeProvider fonts={FONT}>{ui}</ThemeProvider>);

describe('BBT-12 no Hearth names left', () => {
  it('BBT-12 FaceTile, AddPhotoCard, PostcardStamp and the faces= prop are not used or defined anywhere in app/src', () => {
    expect(hits(/\b(FaceTile|AddPhotoCard|PostcardStamp)\b|\bfaces=\{/)).toEqual([]);
  });

  it('BBT-12 the old initial() helper is gone (ui/initial.test.ts moves to the BB tile letters), and nothing imports initialOf from app-kit for a tile', () => {
    expect(hits(/\binitial\(|export\s+(?:function|const)\s+initial\b/)).toEqual([]);
    expect(fs.existsSync(path.join(SRC, 'ui', '__tests__', 'initial.test.ts'))).toBe(false);
    expect(hits(/initialOf/)).toEqual([]);
  });

  it('BBT-12 ShareScreen uses AvatarTile, AddCard and DateStamp from Building Blocks', () => {
    const text = fs.readFileSync(path.join(SRC, 'screens', 'ShareScreen.tsx'), 'utf8');
    expect(text).toMatch(/<AvatarTile\b[\s\S]*?avatars=\{/);
    expect(text).toMatch(/<AddCard\b[\s\S]*?\bicon=/);
    expect(text).toMatch(/<DateStamp\b/);
    expect(text).toMatch(/from '@holroyd\/building-blocks\/native'/);
  });
});

describe("BBT-12 the words on screen stay the same under BB's parts", () => {
  const tile = (o: Partial<React.ComponentProps<typeof AvatarTile>> = {}) => (
    <AvatarTile
      name="Grandparents"
      count={3}
      avatars={['Gammy Jo', 'Pawpaw Al', 'Mom']}
      picked={false}
      onPress={() => {}}
      across={2}
      {...o}
    />
  );

  it('BBT-12 AvatarTile says "N people", "1 person", and "picked" or "not picked" in its spoken name', () => {
    wrap(tile());
    expect(screen.getByLabelText('Grandparents, 3 people, not picked')).toBeTruthy();
    expect(screen.getByTestId('tile-count').props.children).toBe('3 people');
  });

  it('BBT-12 AvatarTile: 1 person, picked, and a tap calls onPress', () => {
    const onPress = jest.fn();
    wrap(tile({ count: 1, picked: true, onPress }));
    fireEvent.press(screen.getByLabelText('Grandparents, 1 person, picked'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('tile-tick')).toBeTruthy();
  });

  it("BBT-12 AvatarTile keeps the tile letters: the last word's first letter, at most 3 dots (QA-R6: no app-kit initialOf)", () => {
    wrap(tile({ avatars: ['Gammy Jo', 'Pawpaw Al', 'Mom', 'Extra'] }));
    expect(screen.getAllByTestId('tile-dot')).toHaveLength(3);
    const letters = screen
      .getAllByTestId('tile-dot')
      .map((d) => (d.findAllByType(Text)[0]?.props as { children: string }).children);
    expect(letters).toEqual(['J', 'A', 'M']);
  });

  it('BBT-12 AvatarTile unit words come from the call site', () => {
    wrap(tile({ count: 2, unit: ['person', 'people'] }));
    expect(screen.getByTestId('tile-count').props.children).toBe('2 people');
  });

  it("BBT-12 AddCard shows its title, is one button with the given words, and carries the call site's testIDs", () => {
    const onPress = jest.fn();
    wrap(
      <AddCard
        testID="share-card"
        spotTestID="share-spot"
        label="Add photos, up to 10 at a time"
        title="Add photos"
        icon={{ sf: 'photo', md: 'photo' }}
        onPress={onPress}
        inSpot={<DateStamp testID="share-stamp" date={new Date(2026, 10, 30)} />}
      />,
    );
    expect(screen.getByText('Add photos')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Add photos, up to 10 at a time'));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('share-card')).toBeTruthy();
    expect(screen.getByTestId('share-spot')).toBeTruthy();
  });

  it('BBT-12 DateStamp shows the month then the day, hidden from screen readers, and its marks are the only unscaled text', () => {
    wrap(<DateStamp testID="share-stamp" date={new Date(2026, 10, 30)} />);
    const stamp = screen.getByTestId('share-stamp', { hidden: true });
    expect(stamp.props.pointerEvents).toBe('none');
    expect(stamp.props.accessibilityElementsHidden).toBe(true);
    const marks = stamp.findAllByType(Text).map((t) => (t.props as { children: string }).children);
    expect(marks).toEqual(['Nov', '30']);
  });

  it('BBT-12 AddTile takes its word as text and says it in the button name', () => {
    wrap(<AddTile label="Add a group" text="Add" onPress={() => {}} />);
    expect(screen.getByLabelText('Add a group')).toBeTruthy();
    expect(screen.getByText('Add')).toBeTruthy();
  });
});
