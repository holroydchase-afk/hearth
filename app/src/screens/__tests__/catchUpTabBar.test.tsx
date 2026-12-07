// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-10 (docs/product/SPEC-CATCHUP.md, DEC-95): the small count on the Feed tab. Written first (red), Dec 7.
// Contract: HearthTabBar takes `feedNew?: number` (whole unseen posts); the badge is a Text "2" / "9+" with testID
// `feed-new-badge`; the tab's spoken name is "Feed, 2 new" ("Feed, 12 new" at 12), plain "Feed" at 0; tabSpoken takes
// the count as a third argument. Module paths: see feed/__tests__/unseenNewPosts.test.ts.
import { render, screen, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import { renderWithTheme } from '../../test/renderWithTheme';
import { HearthTabBar, tabSpoken, tabsFor } from '../TabBar';

const bar = (feedNew?: number, role: 'owner' | 'viewer' = 'owner') =>
  render(<HearthTabBar role={role} current="gallery" onNavigate={() => {}} feedNew={feedNew} />);
const feedDef = () => tabsFor('owner').find((t) => t.name === 'feed')!;

describe('CATCHUP-10 Feed tab count', () => {
  it('CATCHUP-10 2 unseen: badge "2" and spoken "Feed, 2 new"', () => {
    bar(2);
    const tab = screen.getByRole('tab', { name: 'Feed, 2 new' });
    expect(within(tab).getByTestId('feed-new-badge')).toHaveTextContent('2');
  });
  it('CATCHUP-10 12 unseen: the badge caps at "9+", the spoken name keeps the exact number', () => {
    bar(12);
    const tab = screen.getByRole('tab', { name: 'Feed, 12 new' });
    expect(within(tab).getByTestId('feed-new-badge')).toHaveTextContent('9+');
  });
  it('CATCHUP-10 boundaries: 9 reads "9", 10 reads "9+"; 1 reads "Feed, 1 new"', () => {
    const a = bar(9);
    expect(within(screen.getByRole('tab', { name: 'Feed, 9 new' })).getByTestId('feed-new-badge')).toHaveTextContent('9');
    a.unmount();
    const b = bar(10);
    expect(within(screen.getByRole('tab', { name: 'Feed, 10 new' })).getByTestId('feed-new-badge')).toHaveTextContent('9+');
    b.unmount();
    bar(1);
    expect(screen.getByRole('tab', { name: 'Feed, 1 new' })).toBeTruthy();
  });
  it('CATCHUP-10 zero, missing, negative or not a number: no count and the name is "Feed"', () => {
    for (const n of [0, undefined, -3, Number.NaN]) {
      const r = bar(n);
      expect(screen.getByRole('tab', { name: 'Feed' })).toBeTruthy();
      expect(screen.queryByTestId('feed-new-badge')).toBeNull();
      r.unmount();
    }
  });
  it('CATCHUP-10 viewers (grandparents) see it too, and the other tabs keep their names', () => {
    bar(3, 'viewer');
    expect(screen.getByRole('tab', { name: 'Feed, 3 new' })).toBeTruthy();
    for (const name of ['Gallery', 'More']) expect(screen.getByRole('tab', { name })).toBeTruthy();
  });
  it('CATCHUP-10 tabSpoken (used by the phone\'s own tab bars too) says the same words', () => {
    expect(tabSpoken(feedDef(), 0, 2)).toBe('Feed, 2 new');
    expect(tabSpoken(feedDef(), 0, 12)).toBe('Feed, 12 new');
    expect(tabSpoken(feedDef(), 0, 0)).toBe('Feed');
    expect(tabSpoken(feedDef(), 0)).toBe('Feed');
  });
});

describe('CATCHUP-15 badge text size (GUX-R3)', () => {
  it.each([[2], [12]])('CATCHUP-15 Easy view on, %s unseen: the count is 17 or more and its pill fits "9+"', (n) => {
    renderWithTheme(<HearthTabBar role="owner" current="gallery" onNavigate={() => {}} feedNew={n} />, { easyView: true });
    const badge = screen.getByTestId('feed-new-badge');
    expect(Number(StyleSheet.flatten(badge.props.style).fontSize)).toBeGreaterThanOrEqual(17);
    let node = badge.parent;
    while (node && StyleSheet.flatten(node.props.style)?.minWidth === undefined) node = node.parent;
    expect(Number(StyleSheet.flatten(node!.props.style).minWidth)).toBeGreaterThanOrEqual(28);
  });
});
