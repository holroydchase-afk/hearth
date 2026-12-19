// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-TAB (coverage lane): Hearth's own tab bar (TabBar.tsx) beyond tabs / glassTabBar / redesignNav. Easy view On
// (words under icons) vs Off (icons only, spoken names kept), 48 pt targets, the picked tab, hiding while typing,
// the web's floating bar following scrolling (RD-110 on the web), and dark mode.
import { act, cleanupAsync, fireEvent, render, screen, within } from '@testing-library/react-native';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { LABEL_SCALE_CAP } from '@holroyd/building-blocks/native';
import {
  HearthTabBar,
  nativeLabelMode,
  nativeTabLabelStyle,
  TAB_ICONS,
  tabSpoken,
  tabsFor,
  type TabName,
} from '../TabBar';
import { SHOW_AGAIN_MS, useTypingField } from '../../ui/typing';
import { expectGrandparentSafe } from '../../test/renderApp';
import { renderWithTheme } from '../../test/renderWithTheme';

const flat = (s: unknown) => StyleSheet.flatten(s as never) as Record<string, unknown>;
const tablist = () =>
  screen.UNSAFE_root.findAll((n) => typeof n.type === 'string' && n.props.accessibilityRole === 'tablist')[0]!;
const at = (t: string) => t as TabName;
const noop = () => {};

describe('COV-TAB Easy view words and spoken names', () => {
  it('COV-TAB-1 Easy view Off: icons only, no words on screen, each tab keeps its spoken name, role and 48 pt', () => {
    renderWithTheme(<HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} />, { easyView: false });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.props.accessibilityLabel)).toEqual(['Gallery', 'Share', 'Feed', 'More']);
    for (const t of tabs) {
      expect(within(t).queryAllByText(/\S/)).toHaveLength(0);
      expect(within(t).UNSAFE_getAllByType(SymbolView)).toHaveLength(1);
    }
    expect(screen.queryByText('Gallery')).toBeNull();
    expectGrandparentSafe();
  });

  it('COV-TAB-2 Easy view On: each word sits under its icon, capped for the largest text sizes', () => {
    renderWithTheme(<HearthTabBar role="viewer" current={at('feed')} onNavigate={noop} />, { easyView: true });
    for (const word of ['Gallery', 'Feed', 'More']) {
      const tab = screen.getByRole('tab', { name: word });
      const label = within(tab).getByText(word);
      expect(label.props.maxFontSizeMultiplier).toBe(LABEL_SCALE_CAP);
      expect(Number(flat(label.props.style).fontSize)).toBeGreaterThanOrEqual(17);
    }
    expectGrandparentSafe();
  });

  it('COV-TAB-3 every tab offers the large-content viewer with its own word (HIG-3)', () => {
    render(<HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} newMessages={3} />);
    for (const t of tabsFor('owner')) {
      const tab = screen.getByRole('tab', { name: tabSpoken(t, 3) });
      expect(tab.props.accessibilityShowsLargeContentViewer).toBe(true);
      expect(tab.props.accessibilityLargeContentTitle).toBe(t.label);
    }
  });

  it("COV-TAB-4 More's spoken name says a new message only when there is one; the other tabs never do", () => {
    const more = tabsFor('viewer').find((t) => t.name === 'more')!;
    const feed = tabsFor('viewer').find((t) => t.name === 'feed')!;
    expect(tabSpoken(more, 1)).toBe('More, new message');
    expect(tabSpoken(more, 0)).toBe('More');
    expect(tabSpoken(feed, 5)).toBe('Feed');
    const { unmount } = render(<HearthTabBar role="viewer" current={at('feed')} onNavigate={noop} newMessages={1} />);
    expect(screen.getByRole('tab', { name: 'More, new message' })).toBeTruthy();
    expect(screen.getByTestId('more-dot')).toBeTruthy();
    unmount();
    render(<HearthTabBar role="viewer" current={at('feed')} onNavigate={noop} />);
    expect(screen.getByRole('tab', { name: 'More' })).toBeTruthy();
    expect(screen.queryByTestId('more-dot')).toBeNull();
  });

  it("COV-TAB-5 the phone's own bar: words and 17 pt only with Easy view On (RD-76, TYPE-6)", () => {
    expect(nativeLabelMode(true)).toBe('labeled');
    expect(nativeLabelMode(false)).toBe('unlabeled');
    expect(nativeTabLabelStyle(true).fontSize).toBeGreaterThanOrEqual(17);
    expect(nativeTabLabelStyle(false).fontSize).toBeGreaterThanOrEqual(12);
    expect(nativeTabLabelStyle(false).fontSize).toBeLessThan(nativeTabLabelStyle(true).fontSize as number);
  });
});

describe('COV-TAB the picked tab', () => {
  it('COV-TAB-6 only the picked tab is selected, its icon and word in the accent color, the others not', () => {
    renderWithTheme(<HearthTabBar role="owner" current={at('share')} onNavigate={noop} />, { easyView: true });
    const picked = screen.getByRole('tab', { name: 'Share' });
    const others = ['Gallery', 'Feed', 'More'].map((name) => screen.getByRole('tab', { name }));
    expect(picked.props.accessibilityState).toMatchObject({ selected: true });
    const pickedTint = within(picked).UNSAFE_getByType(SymbolView).props.tintColor;
    const pickedWord = flat(within(picked).getByText('Share').props.style);
    for (const o of others) {
      expect(o.props.accessibilityState).toMatchObject({ selected: false });
      expect(within(o).UNSAFE_getByType(SymbolView).props.tintColor).not.toBe(pickedTint);
      const word = flat(within(o).getAllByText(/\S/)[0]!.props.style);
      expect(word.color).not.toBe(pickedWord.color);
    }
    expect(pickedWord.color).toBe(pickedTint);
  });

  it('COV-TAB-7 tapping the picked tab or another one tells the app which tab, once each', () => {
    const go = jest.fn();
    render(<HearthTabBar role="viewer" current={at('gallery')} onNavigate={go} />);
    fireEvent.press(screen.getByRole('tab', { name: 'Gallery' }));
    fireEvent.press(screen.getByRole('tab', { name: 'More' }));
    expect(go.mock.calls).toEqual([['gallery'], ['more']]);
  });

  it('COV-TAB-8 a pressed tab dims to 70% and springs back', () => {
    render(<HearthTabBar role="viewer" current={at('gallery')} onNavigate={noop} />);
    // Jest has no real touch; read the tab's own pressed-state style (the Pressable's style function).
    const pressable = screen.UNSAFE_root.findAll(
      (n) => typeof n.type !== 'string' && typeof n.props.style === 'function' && n.props.accessibilityRole === 'tab',
    )[0]!;
    const style = pressable.props.style as (s: { pressed: boolean }) => unknown;
    expect(flat(style({ pressed: true })).opacity).toBe(0.7);
    expect(flat(style({ pressed: false })).opacity).toBe(1);
  });
});

describe('COV-TAB icons on each platform', () => {
  it('COV-TAB-9 each tab draws an SF Symbol on iPhone and a Material Symbol on Android and the web, 28 pt at standard text', () => {
    render(<HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} />);
    for (const t of tabsFor('owner')) {
      const icon = within(screen.getByRole('tab', { name: t.label })).UNSAFE_getByType(SymbolView);
      expect(icon.props.name).toEqual({
        ios: TAB_ICONS[t.name].sf,
        android: TAB_ICONS[t.name].md,
        web: TAB_ICONS[t.name].md,
      });
      expect(icon.props.size).toBeGreaterThanOrEqual(28);
    }
  });
});

describe('COV-TAB hides while typing (UX-R1 / RD-35)', () => {
  function Field() {
    const { onFocus, onBlur } = useTypingField();
    return <TextInput accessibilityLabel="Comment" onFocus={onFocus} onBlur={onBlur} />;
  }

  afterEach(() => jest.useRealTimers());

  it('COV-TAB-10 the bar steps aside while a field is focused and comes back shortly after it is left', () => {
    jest.useFakeTimers();
    render(
      <>
        <Field />
        <HearthTabBar role="owner" current={at('feed')} onNavigate={noop} />
      </>,
    );
    expect(screen.getAllByRole('tab')).toHaveLength(4);
    fireEvent(screen.getByLabelText('Comment'), 'focus');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    fireEvent(screen.getByLabelText('Comment'), 'blur');
    expect(screen.queryAllByRole('tab')).toHaveLength(0); // not yet: the keyboard is still closing
    act(() => {
      jest.advanceTimersByTime(SHOW_AGAIN_MS);
    });
    expect(screen.getAllByRole('tab')).toHaveLength(4);
  });

  it('COV-TAB-11 a field that goes away while focused never keeps the bar hidden', () => {
    const { rerender } = render(
      <>
        <Field />
        <HearthTabBar role="viewer" current={at('feed')} onNavigate={noop} />
      </>,
    );
    fireEvent(screen.getByLabelText('Comment'), 'focus');
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    rerender(<HearthTabBar role="viewer" current={at('feed')} onNavigate={noop} />);
    expect(screen.getAllByRole('tab')).toHaveLength(3);
  });
});

describe('COV-TAB light and dark', () => {
  it('COV-TAB-12 dark: the floating glass lifts with a faint light border and no shadow; light has a white rim and a soft shadow', () => {
    const { unmount } = renderWithTheme(
      <HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} floating />,
      {
        dark: true,
      },
    );
    const dark = flat(tablist().props.style);
    expect(dark.borderColor).toBe('rgba(255, 255, 255, 0.14)');
    expect(dark.boxShadow).toBeUndefined();
    expect(String(dark.backgroundColor)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.62\)$/);
    unmount();
    renderWithTheme(<HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} floating />, { dark: false });
    const light = flat(tablist().props.style);
    expect(light.borderColor).toBe('rgba(255, 255, 255, 0.7)');
    expect(String(light.boxShadow)).toMatch(/rgba\(0, 0, 0/);
    expect(String(light.backgroundColor)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.6\)$/);
  });

  it('COV-TAB-13 the fixed bar takes the page surface and tab line of the current look, light or dark', () => {
    const look = (dark: boolean) => {
      const r = renderWithTheme(<HearthTabBar role="owner" current={at('gallery')} onNavigate={noop} />, { dark });
      const s = flat(tablist().props.style);
      r.unmount();
      return s;
    };
    const light = look(false);
    const dark = look(true);
    expect(light.backgroundColor).toBeTruthy();
    expect(dark.backgroundColor).toBeTruthy();
    expect(dark.backgroundColor).not.toBe(light.backgroundColor);
    expect(light.borderTopWidth).toBe(1);
    expect(light.paddingBottom as number).toBeGreaterThanOrEqual(6);
  });
});

// RD-110 on the web: with no `minimized` prop the floating bar follows the app's own scrolling. Jest's native
// environment has no DOM, so each test gives the bar a small stand-in for the page (document, Element), and the bar's
// own node (in Jest, the mocked View) its place on that page: a parent (the app area) and contains().
describe('COV-TAB the web floating bar follows scrolling (RD-110, -R2, -R3)', () => {
  class FakeElement {
    scrollTop = 0;
    kids = new Set<FakeElement>();
    parentElement: FakeElement | null = null;
    contains(o: unknown): boolean {
      if (o === this) return true;
      for (const k of this.kids) if (k.contains(o)) return true;
      return false;
    }
    add(k: FakeElement) {
      this.kids.add(k);
      k.parentElement = this;
      return k;
    }
  }
  const g = globalThis as Record<string, unknown>;
  let page: FakeElement;
  let area: FakeElement;
  let bar: FakeElement;
  let list: FakeElement;
  let listeners: ((e: { target: unknown }) => void)[];
  let removed: number;
  let doc: { activeElement: unknown; addEventListener: jest.Mock; removeEventListener: jest.Mock };

  beforeEach(() => {
    page = new FakeElement();
    area = page.add(new FakeElement());
    bar = area.add(new FakeElement());
    list = area.add(new FakeElement());
    listeners = [];
    removed = 0;
    doc = {
      activeElement: null,
      addEventListener: jest.fn((t: string, f: (e: { target: unknown }) => void) => {
        if (t === 'scroll') listeners.push(f);
      }),
      removeEventListener: jest.fn((t: string, f: unknown) => {
        if (t === 'scroll') {
          listeners = listeners.filter((l) => l !== f);
          removed += 1;
        }
      }),
    };
    g.document = doc;
    g.Element = FakeElement;
  });
  afterEach(async () => {
    // Unmount (and run the bar's clean-up) while the stand-in document is still there.
    await cleanupAsync();
    delete g.document;
    delete g.Element;
  });

  /** Place the rendered bar on the stand-in page: its node's parent is the app area, and it holds `bar`'s children. */
  const place = () => {
    const node = screen.UNSAFE_root.findAll(
      (n) => typeof n.type !== 'string' && n.props.accessibilityRole === 'tablist' && n.instance != null,
    )[0]!.instance as Record<string, unknown>;
    node.parentElement = area;
    node.contains = (o: unknown) => bar.contains(o);
  };
  const show = (
    current: TabName,
    extra: { minimized?: boolean; onExpand?: () => void; onNavigate?: jest.Mock } = {},
  ) => {
    const r = render(
      <HearthTabBar
        role="owner"
        current={current}
        onNavigate={extra.onNavigate ?? jest.fn()}
        floating
        minimized={extra.minimized}
        onExpand={extra.onExpand}
      />,
    );
    place();
    return r;
  };
  const scroll = (target: unknown, y?: number) => {
    if (target instanceof FakeElement && y !== undefined) target.scrollTop = y;
    act(() => {
      for (const l of [...listeners]) l({ target });
    });
  };
  const tabCount = () => screen.getAllByRole('tab').length;

  it('COV-TAB-14 a scroll down past the top shrinks the bar to the picked tab; a scroll up brings every tab back', () => {
    show(at('feed'));
    expect(listeners).toHaveLength(1);
    expect(tabCount()).toBe(4);
    scroll(list, 100); // first reading of this list: nothing to compare yet
    expect(tabCount()).toBe(4);
    scroll(list, 200);
    expect(screen.getAllByRole('tab').map((t) => t.props.accessibilityLabel)).toEqual(['Feed, show all tabs']);
    expect(flat(tablist().props.style).maxWidth).toBe(64);
    scroll(list, 150);
    expect(tabCount()).toBe(4);
    scroll(list, 300);
    expect(tabCount()).toBe(1);
    scroll(list, 10); // back at the top
    expect(tabCount()).toBe(4);
  });

  it('COV-TAB-15 tapping the shrunk oval brings the bar back without changing tab (RD-110-R1)', () => {
    const go = jest.fn();
    show(at('more'), { onNavigate: go });
    scroll(list, 100);
    scroll(list, 220);
    expect(tabCount()).toBe(1);
    fireEvent.press(screen.getByRole('tab', { name: 'More, show all tabs' }));
    expect(tabCount()).toBe(4);
    expect(go).not.toHaveBeenCalled();
  });

  it('COV-TAB-16 sideways strips, the bar itself, scrolling outside the app area and non-elements change nothing (RD-110-R2)', () => {
    show(at('gallery'));
    const outside = page.add(new FakeElement());
    const inBar = bar.add(new FakeElement());
    scroll(outside, 100);
    scroll(outside, 400);
    scroll(inBar, 100);
    scroll(inBar, 400);
    scroll({ scrollTop: 900 });
    scroll(null);
    scroll(list, 100);
    scroll(list, 100); // same height: a sideways scroll
    expect(tabCount()).toBe(4);
  });

  it('COV-TAB-17 while a tab has keyboard focus the bar never shrinks, so focus is never lost', () => {
    show(at('gallery'));
    doc.activeElement = bar.add(new FakeElement());
    scroll(list, 100);
    scroll(list, 400);
    expect(tabCount()).toBe(4);
    doc.activeElement = null;
    scroll(list, 600);
    expect(tabCount()).toBe(1);
  });

  it('COV-TAB-18 changing tabs brings the whole bar back (RD-110-R3)', () => {
    const r = show(at('gallery'));
    scroll(list, 100);
    scroll(list, 300);
    expect(tabCount()).toBe(1);
    r.rerender(<HearthTabBar role="owner" current={at('share')} onNavigate={jest.fn()} floating />);
    place();
    expect(tabCount()).toBe(4);
    expect(screen.getByRole('tab', { name: 'Share' }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('COV-TAB-19 when the app says whether the bar is shrunk, the bar does not follow scrolling itself', () => {
    const expand = jest.fn();
    show(at('feed'), { minimized: false, onExpand: expand });
    expect(listeners).toHaveLength(0);
    expect(tabCount()).toBe(4);
  });

  it('COV-TAB-20 the fixed bar (Easy view On, iPhone) never listens for scrolling, and leaving stops listening', () => {
    const r = render(<HearthTabBar role="owner" current={at('feed')} onNavigate={noop} />);
    expect(listeners).toHaveLength(0);
    r.unmount();
    const f = show(at('feed'));
    expect(listeners).toHaveLength(1);
    f.unmount();
    expect(listeners).toHaveLength(0);
    expect(removed).toBe(1);
  });
});
