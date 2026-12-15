// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-VIEW-W1..: the full-screen viewer on the web (ViewerScreen.tsx, VIEWER-4 / VIEWER-6 / VIEWER-18 on the web), by
// qa-tdd (Dec 15). The page listens on `document` for arrow keys and Escape, a mouse double-click to zoom, and a mouse
// drag down to fade and close. The jest-expo native environment has no DOM, so each test gets a small stand-in
// document (listeners only), and the photo area's ref gets the two DOM methods the page uses (contains,
// getBoundingClientRect). The real browser is covered by the web e2e (e2e-web).
jest.mock('react-native-zoom-toolkit', () => require('../../test/mockZoomGallery').zoomToolkitMock, { virtual: true });
jest.mock('../../platform/haptics', () => ({ haptic: jest.fn() }));
import { act, screen } from '@testing-library/react-native';
import React from 'react';
import { AccessibilityInfo, Platform, StyleSheet } from 'react-native';
import { FakeBackend } from '../../api/fake/FakeBackend';
import { gallery } from '../../test/mockZoomGallery';
import { renderApp } from '../../test/renderApp';
import { seedPost, seedVideoPost } from '../../test/seed';
import { ViewerScreen } from '../ViewerScreen';

/** A DOM node: inside the photo area or not. */
class FakeNode {
  constructor(public inside: boolean) {}
}
const photoBox = {
  contains: (t: unknown) => t instanceof FakeNode && t.inside,
  getBoundingClientRect: () => ({ left: 10, top: 20, width: 390, height: 600 }),
};

type Listener = (e: Record<string, unknown>) => void;
const listeners = new Map<string, Set<Listener>>();
const os = Platform.OS;
const g = globalThis as unknown as Record<string, unknown>;
const saved = { document: g.document, Node: g.Node };
function installDom() {
  listeners.clear();
  g.Node = FakeNode;
  g.document = {
    addEventListener: (t: string, fn: Listener) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(fn);
    },
    removeEventListener: (t: string, fn: Listener) => listeners.get(t)?.delete(fn),
  };
}
/** Fire a page event; returns it so a test can see whether the page called preventDefault. */
function fire(type: string, init: Record<string, unknown> = {}) {
  const e = { preventDefault: jest.fn(), timeStamp: 0, ...init };
  act(() => {
    for (const fn of [...(listeners.get(type) ?? [])]) fn(e);
  });
  return e;
}
const key = (k: string, mods: Record<string, boolean> = {}) => fire('keydown', { key: k, ...mods });
const inPhoto = new FakeNode(true);
const outside = new FakeNode(false);
const pointer = (type: string, x: number, y: number, t: number, target: FakeNode = inPhoto) =>
  fire(type, { clientX: x, clientY: y, timeStamp: t, target });

const flat = (style: unknown) => (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
const backdropColor = () => String(flat(screen.getByTestId('viewer-backdrop').props.style).backgroundColor);
const counter = (n: number, m: number) => new RegExp(`Photo ${n} of ${m}$`);

beforeEach(() => {
  installDom();
  Object.defineProperty(Platform, 'OS', { get: () => 'web', configurable: true });
  gallery.reset();
  for (const k of ['isReduceMotionEnabled', 'isScreenReaderEnabled'] as const)
    jest.spyOn(AccessibilityInfo, k).mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true, writable: true });
  g.document = saved.document;
  g.Node = saved.Node;
});

/** Three photos: "Two at the lake" (2, newest) then "Older one" (1). Easy view On (Grandma Jo) or Off (Chase). */
async function openViewer(easy: boolean, index = 0) {
  const be = FakeBackend.withFixture();
  await seedPost(be, { caption: 'Older one', photos: 1 });
  const newer = await seedPost(be, { caption: 'Two at the lake', photos: 2 });
  const r = await renderApp(<ViewerScreen postId={newer.id} index={index} />, { be, user: easy ? 'jo' : 'chase' });
  await screen.findByText('Two at the lake');
  // In jest, View is a component whose instance is what the screen's ref holds: give it the DOM methods the page uses.
  const photo = screen.UNSAFE_root.findAll(
    (n) => n.props.accessibilityRole === 'adjustable' && typeof n.type !== 'string' && n.instance !== null,
  )[0]!;
  Object.assign(photo.instance as object, photoBox);
  return r;
}

// ---------------------------------------------------------------------------------------------------------------
describe('COV-VIEW-W keyboard (VIEWER-18 on the web)', () => {
  it('COV-VIEW-W1 Right and Left arrows move to the next and the previous photo and stop the page scrolling', async () => {
    await openViewer(true, 0);
    const right = key('ArrowRight');
    expect(await screen.findByText(counter(2, 3))).toBeTruthy();
    expect(right.preventDefault).toHaveBeenCalled();
    expect(gallery.index).toBe(1);
    const left = key('ArrowLeft');
    expect(await screen.findByText(counter(1, 3))).toBeTruthy();
    expect(left.preventDefault).toHaveBeenCalled();
    // At the first photo, Left goes nowhere.
    key('ArrowLeft');
    expect(screen.getByText(counter(1, 3))).toBeTruthy();
  });

  it('COV-VIEW-W2 Escape closes the viewer', async () => {
    const { nav } = await openViewer(false, 0);
    const e = key('Escape');
    expect(nav.close).toHaveBeenCalledTimes(1);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it.each([['altKey'], ['ctrlKey'], ['metaKey']])(
    'COV-VIEW-W3 with %s held, the arrows are left to the browser (no move, no preventDefault)',
    async (mod) => {
      await openViewer(true, 0);
      const e = key('ArrowRight', { [mod]: true });
      expect(e.preventDefault).not.toHaveBeenCalled();
      expect(screen.getByText(counter(1, 3))).toBeTruthy();
    },
  );

  it('COV-VIEW-W4 other keys (Tab, Space) are left to the browser', async () => {
    const { nav } = await openViewer(false, 0);
    for (const k of ['Tab', ' ', 'Enter']) expect(key(k).preventDefault).not.toHaveBeenCalled();
    expect(nav.close).not.toHaveBeenCalled();
    expect(gallery.calls.setIndex).toEqual([]);
  });

  it('COV-VIEW-W5 while a video plays, the arrows and Escape belong to the player, not the viewer', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'A photo first', photos: 1 });
    const v = await seedVideoPost(be, { caption: 'Leo on the slide' });
    const { nav } = await renderApp(<ViewerScreen postId={v.id} index={0} />, { be, user: 'jo' });
    await screen.findByText('Leo on the slide');
    act(() => gallery.tap()); // a tap on the poster plays it
    await screen.findByTestId('expo-video-view');
    for (const k of ['ArrowRight', 'ArrowLeft', 'Escape']) expect(key(k).preventDefault).not.toHaveBeenCalled();
    expect(nav.close).not.toHaveBeenCalled();
    expect(gallery.calls.setIndex).toEqual([]);
  });

  it('COV-VIEW-W6 the page stops listening once the viewer closes', async () => {
    const { unmount } = await openViewer(false, 0);
    expect(listeners.get('keydown')?.size).toBe(1);
    unmount();
    for (const t of ['keydown', 'dblclick', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
      expect({ t, n: listeners.get(t)?.size ?? 0 }).toEqual({ t, n: 0 });
  });
});

describe('COV-VIEW-W double-click zoom (VIEWER-4 on the web)', () => {
  it('COV-VIEW-W7 a double-click on the photo zooms to 3x at that point, and another returns to fit', async () => {
    await openViewer(true, 0);
    jest.useFakeTimers();
    fire('dblclick', { clientX: 110, clientY: 220, target: inPhoto });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(gallery.calls.zoom).toEqual([[3, { x: 100, y: 200 }]]);
    expect(screen.getByRole('button', { name: 'Zoom out' })).toBeTruthy();
    fire('dblclick', { clientX: 110, clientY: 220, target: inPhoto });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(gallery.calls.reset).toEqual([true]);
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it("COV-VIEW-W8 when the Gallery's own double tap already zoomed, the page does not zoom a second time", async () => {
    await openViewer(true, 0);
    jest.useFakeTimers();
    fire('dblclick', { clientX: 110, clientY: 220, target: inPhoto });
    act(() => gallery.doubleTap());
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(gallery.calls.zoom).toEqual([]);
    expect(gallery.scale).toBe(3);
  });

  it('COV-VIEW-W9 a double-click outside the photo (on a button or the strip) zooms nothing', async () => {
    await openViewer(true, 0);
    jest.useFakeTimers();
    fire('dblclick', { clientX: 5, clientY: 5, target: outside });
    fire('dblclick', { clientX: 5, clientY: 5, target: 'not a node' });
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(gallery.calls.zoom).toEqual([]);
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it('COV-VIEW-W10 the web never hands the Gallery a native pull handler (the page follows the mouse itself)', async () => {
    await openViewer(false, 0);
    expect(gallery.props?.onVerticalPull).toBeUndefined();
  });
});

describe('COV-VIEW-W mouse drag down to close (VIEWER-6 on the web)', () => {
  it('COV-VIEW-W11 dragging down fades the backdrop; letting go past 120 pt closes', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 200, 250, 200);
    expect(backdropColor()).toBe('rgba(0, 0, 0, 0.500)');
    pointer('pointerup', 200, 250, 400);
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('COV-VIEW-W12 a short slow drag springs back: the backdrop is black again and nothing closes', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 200, 160, 200);
    expect(backdropColor()).not.toBe('#000000');
    pointer('pointerup', 200, 160, 800);
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(nav.close).not.toHaveBeenCalled();
  });

  it('COV-VIEW-W13 a quick flick down closes from a short distance', async () => {
    const { nav } = await openViewer(true, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 200, 115, 10);
    pointer('pointermove', 200, 150, 20);
    pointer('pointerup', 200, 170, 30);
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('COV-VIEW-W14 a sideways drag is a swipe, never a pull: no fade and no close', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 320, 120, 50);
    pointer('pointermove', 320, 400, 100);
    pointer('pointerup', 320, 400, 150);
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(nav.close).not.toHaveBeenCalled();
  });

  it('COV-VIEW-W15 a small wobble (under 10 pt) neither pulls nor cancels the drag', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 203, 105, 20);
    expect(backdropColor().toUpperCase()).toBe('#000000');
    pointer('pointermove', 203, 300, 40);
    pointer('pointerup', 203, 300, 400);
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('COV-VIEW-W16 when the browser takes the pointer mid-drag, it springs back and never closes', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 200, 400, 50);
    fire('pointercancel');
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(nav.close).not.toHaveBeenCalled();
    // A pointercancel or pointerup with no drag going does nothing.
    fire('pointercancel');
    pointer('pointerup', 200, 400, 60);
    expect(nav.close).not.toHaveBeenCalled();
  });

  it('COV-VIEW-W17 a drag that starts outside the photo (on the controls) is ignored', async () => {
    const { nav } = await openViewer(false, 0);
    pointer('pointerdown', 200, 100, 0, outside);
    pointer('pointermove', 200, 400, 50, outside);
    pointer('pointerup', 200, 400, 60, outside);
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(nav.close).not.toHaveBeenCalled();
  });

  it('COV-VIEW-W18 zoomed in, a drag down pans the photo: no fade, no close', async () => {
    const { nav } = await openViewer(false, 0);
    act(() => gallery.pinchTo(2));
    pointer('pointerdown', 200, 100, 0);
    pointer('pointermove', 200, 400, 50);
    pointer('pointerup', 200, 400, 60);
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(nav.close).not.toHaveBeenCalled();
  });
});
