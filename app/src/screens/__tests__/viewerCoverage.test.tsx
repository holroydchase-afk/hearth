// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-VIEW-1..: coverage for the full-screen viewer (ViewerScreen.tsx) on phones, written by qa-tdd (Dec 15) on top of
// viewer.test.tsx (VIEWER-*). It covers what that file leaves out: posts that are missing, removed or not shared with
// you (all read "This was removed."), the app not ready yet, videos (Play, a tap on the poster, the screen reader's
// activate, closing the player), Save while busy and when it fails, the swipe-down close firing once, a part swipe,
// a screen reader turned on mid-view, Reduce Motion, the strip far from the current photo, and large text.
// The web's keyboard, double-click and mouse drag are in viewerWeb.test.tsx.
let mockOnRN = true;
const mockSchedule = jest.fn((fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args));
jest.mock('react-native-worklets', () => ({
  isRNRuntime: () => mockOnRN,
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => mockSchedule(fn, ...args),
  runOnJS: (fn: unknown) => fn,
}));
jest.mock('react-native-zoom-toolkit', () => require('../../test/mockZoomGallery').zoomToolkitMock, { virtual: true });
jest.mock('../../platform/haptics', () => ({ haptic: jest.fn() }));

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import React, { useEffect } from 'react';
import { AccessibilityInfo, ActivityIndicator, ScrollView, StyleSheet, Text } from 'react-native';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { messageFor } from '../../errors/messages';
import { FeedStore } from '../../feed/store';
import { gallery } from '../../test/mockZoomGallery';
import { renderApp } from '../../test/renderApp';
import { seedPost, seedVideoPost } from '../../test/seed';
import { useApp } from '../../state/AppContext';
import { MediaImage } from '../MediaImage';
import { ViewerScreen } from '../ViewerScreen';

const flat = (style: unknown) =>
  (StyleSheet.flatten(typeof style === 'function' ? style({ pressed: false, hovered: false }) : style) ?? {}) as Record<
    string,
    unknown
  >;
const backdropColor = () => String(flat(screen.getByTestId('viewer-backdrop').props.style).backgroundColor);
const counter = (n: number, m: number) => new RegExp(`Photo ${n} of ${m}$`);

beforeEach(() => {
  gallery.reset();
  mockOnRN = true;
  mockSchedule.mockClear();
  for (const k of ['isReduceMotionEnabled', 'isScreenReaderEnabled'] as const)
    jest.spyOn(AccessibilityInfo, k).mockResolvedValue(false);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Three photos: "Two at the lake" (2, newest) then "Older one" (1). */
async function setup() {
  const be = FakeBackend.withFixture();
  const older = await seedPost(be, { caption: 'Older one', photos: 1 });
  const newer = await seedPost(be, { caption: 'Two at the lake', photos: 2 });
  return { be, older, newer };
}
async function openViewer(easy: boolean, index = 0, extra: Parameters<typeof renderApp>[1] = {}) {
  const s = await setup();
  const r = await renderApp(<ViewerScreen postId={s.newer.id} index={index} />, {
    be: s.be,
    user: easy ? 'jo' : 'chase',
    ...extra,
  });
  await screen.findByText('Two at the lake');
  return { ...s, ...r };
}
/** A photo post then a video post; the viewer opens on the video. */
async function openVideo(easy: boolean) {
  const be = FakeBackend.withFixture();
  await seedPost(be, { caption: 'A photo first', photos: 1 });
  const v = await seedVideoPost(be, { caption: 'Leo on the slide' });
  const r = await renderApp(<ViewerScreen postId={v.id} index={0} />, { be, user: easy ? 'jo' : 'chase' });
  await screen.findByText('Leo on the slide');
  return { ...r, v };
}
/** The photo stage reports its size, as the phone does once it is laid out. */
const layOut = (w = 390, h = 844) =>
  act(() => {
    const stage = screen.UNSAFE_root.findAll(
      (n) => n.props.accessibilityRole === 'adjustable' && typeof n.props.onLayout === 'function',
    ).at(0)!;
    stage.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: w, height: h } } });
  });

// ---------------------------------------------------------------------------------------------------------------
describe('COV-VIEW not found: missing, removed and not-shared posts all read "This was removed."', () => {
  it('COV-VIEW-1 a post id that never existed asks the server once, then says "This was removed." with no spinner', async () => {
    const s = await setup();
    const refresh = jest.spyOn(FeedStore.prototype, 'refresh');
    const { nav } = await renderApp(<ViewerScreen postId="00000000-0000-4000-8000-00000000dead" index={0} />, {
      be: s.be,
      user: 'jo',
    });
    expect(await screen.findByText('This was removed.')).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
    expect(screen.queryByText('Loading the photo…')).toBeNull();
    const asked = refresh.mock.calls.length;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(refresh.mock.calls.length).toBe(asked); // never asks again in a loop
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('COV-VIEW-2 a photo number past the end of a real post is not found either (never a spinner forever)', async () => {
    const s = await setup();
    await renderApp(<ViewerScreen postId={s.older.id} index={5} />, { be: s.be, user: 'jo' });
    expect(await screen.findByText('This was removed.')).toBeTruthy();
    expect(screen.queryByText('Older one')).toBeNull();
  });

  it.each([
    ['Nana Ruth (in the group) sees the photo', 'ruth', true],
    ['Grandma Jo (not in the group) gets "This was removed." and never the caption', 'jo', false],
  ] as const)('COV-VIEW-3 privacy both ways for a link to a group post: %s', async (_l, user, sees) => {
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: "Mom's side only", photos: 1, circles: [FIXTURE.circles.momSide.id] });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user });
    if (sees) {
      expect(await screen.findByText("Mom's side only")).toBeTruthy();
      expect(screen.queryByText('This was removed.')).toBeNull();
    } else {
      expect(await screen.findByText('This was removed.')).toBeTruthy();
      expect(screen.queryByText("Mom's side only")).toBeNull();
      expect(screen.queryByTestId('viewer-gallery')).toBeNull();
    }
  });

  it('COV-VIEW-4 a post deleted while it is open turns into "This was removed." with Close still there', async () => {
    let app: ReturnType<typeof useApp> | null = null;
    const Grab = () => {
      const a = useApp();
      useEffect(() => {
        app = a;
      });
      return null;
    };
    const s = await setup();
    await renderApp(
      <>
        <Grab />
        <ViewerScreen postId={s.newer.id} index={1} />
      </>,
      { be: s.be, user: 'jo' },
    );
    await screen.findByText('Two at the lake');
    fireEvent.press(screen.getByRole('button', { name: 'Back to the previous photo' })); // remembers this photo (HARD-8)
    await screen.findByText(counter(1, 3));
    await s.be.clientFor(FIXTURE.users.chase.id).deletePost(s.newer.id);
    // The feed's refresh learns of the delete; any later lookup never answers, so the words must come from what the
    // viewer already knows (the photo it was showing is gone), not from asking again.
    const real = FeedStore.prototype.refresh;
    jest
      .spyOn(FeedStore.prototype, 'refresh')
      .mockImplementationOnce(function (this: FeedStore) {
        return real.call(this);
      })
      .mockImplementation(() => new Promise<void>(() => {}));
    await act(async () => {
      await app!.feed!.refresh();
    });
    expect(await screen.findByText('This was removed.')).toBeTruthy();
    expect(screen.queryByText('Loading the photo…')).toBeNull();
    expect(screen.queryByText('Two at the lake')).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('COV-VIEW-5 not signed in: the viewer shows the app gate (Sign in), never a photo or the black viewer', async () => {
    const s = await setup();
    await renderApp(<ViewerScreen postId={s.newer.id} index={0} />, { be: s.be, user: null });
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.queryByTestId('viewer-backdrop')).toBeNull();
    expect(screen.queryByText('Two at the lake')).toBeNull();
  });
});

describe('COV-VIEW videos in the viewer', () => {
  it.each([
    ['Off', false],
    ['On', true],
  ] as const)(
    'COV-VIEW-6 Easy view %s: Play opens the player, Close the video goes back to the poster, and there is no Save or Zoom',
    async (_l, easy) => {
      await openVideo(easy);
      expect(screen.queryByRole('button', { name: 'Save to my phone' })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Zoom (in|out)$/ })).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Play video' }));
      expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Close the video' }));
      await waitFor(() => expect(screen.queryByTestId('expo-video-view')).toBeNull());
      expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy();
    },
  );

  it('COV-VIEW-7 a tap anywhere on the poster plays the video (and never hides the controls)', async () => {
    await openVideo(false);
    act(() => gallery.tap());
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    expect(screen.getAllByLabelText('Close', { exact: true }).length).toBeGreaterThan(0); // the viewer's own Close
  });

  it('COV-VIEW-8 a screen reader names it "Video from Chase, <date>" and its Play video action starts it', async () => {
    await openVideo(false);
    const el = screen.getByLabelText(/^Video from Chase, /);
    const acts = (el.props.accessibilityActions as { name: string; label: string }[]).map((a) => a.label);
    expect(acts).toContain('Play video');
    act(() => {
      fireEvent(el, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    });
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
  });

  it('COV-VIEW-9 on a photo, the activate action does nothing (no player), and unknown actions are ignored', async () => {
    await openViewer(false, 0);
    const el = screen.getByLabelText(/^Photo from Chase, /);
    expect((el.props.accessibilityActions as { name: string }[]).map((a) => a.name)).not.toContain('activate');
    act(() => {
      fireEvent(el, 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
      fireEvent(el, 'accessibilityAction', { nativeEvent: { actionName: 'magicTap' } });
    });
    expect(screen.queryByTestId('expo-video-view')).toBeNull();
    expect(gallery.index).toBe(0);
  });
});

describe('COV-VIEW Save while busy and when it fails', () => {
  it.each([
    ['Off', false],
    ['On', true],
  ] as const)(
    'COV-VIEW-10 Easy view %s: while saving, Save is busy with a spinner and a second tap does nothing',
    async (_l, easy) => {
      let finish: (v: 'saved') => void = () => {};
      const saveToPhone = jest.fn(() => new Promise<'saved'>((r) => (finish = r)));
      await openViewer(easy, 0, { deps: { saveToPhone } });
      fireEvent.press(screen.getByRole('button', { name: 'Save to my phone' }));
      await waitFor(() => expect(saveToPhone).toHaveBeenCalledTimes(1));
      const busy = screen.getByRole('button', { name: 'Save to my phone' });
      expect(busy.props.accessibilityState).toEqual(expect.objectContaining({ busy: true }));
      expect(within(busy).UNSAFE_queryAllByType(ActivityIndicator).length).toBeGreaterThan(0);
      fireEvent.press(busy);
      expect(saveToPhone).toHaveBeenCalledTimes(1);
      await act(async () => {
        finish('saved');
        await Promise.resolve();
      });
      expect(await screen.findByText('Saved to your phone.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Save to my phone' }).props.accessibilityState).toEqual(
        expect.objectContaining({ busy: false }),
      );
    },
  );

  it('COV-VIEW-11 when saving fails, the plain-words error shows, Save works again, and moving on clears it', async () => {
    const boom = new TypeError('Network request failed');
    const saveToPhone = jest.fn(async () => {
      throw boom;
    });
    await openViewer(true, 0, { deps: { saveToPhone } });
    fireEvent.press(screen.getByRole('button', { name: 'Save to my phone' }));
    // Grandma Jo's helper is Chase, who invited her; either way it is the app's plain-words message for this error.
    const options = new Set([messageFor(boom, { inviter: 'Chase' }), messageFor(boom, {})]);
    const texts = () => screen.UNSAFE_queryAllByType(Text).map((t) => t.props.children as unknown);
    await waitFor(() => expect(texts().some((t) => typeof t === 'string' && options.has(t))).toBe(true));
    const shown = screen.getByText(String(texts().find((t) => typeof t === 'string' && options.has(t))));
    expect(screen.queryByText('Saved to your phone.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save to my phone' }).props.accessibilityState).toEqual(
      expect.objectContaining({ busy: false }),
    );
    const text = String(shown.props.children);
    fireEvent.press(screen.getByRole('button', { name: 'Next photo' }));
    await screen.findByText(counter(2, 3));
    expect(screen.queryByText(text)).toBeNull();
  });
});

describe('COV-VIEW swipe down to close and part swipes (phones)', () => {
  it('COV-VIEW-12 Easy view Off: dragging down fades the backdrop and hides the controls; a short let-go springs back', async () => {
    const { nav } = await openViewer(false, 0);
    act(() => gallery.pull(150, false));
    expect(backdropColor()).toBe('rgba(0, 0, 0, 0.500)');
    expect(screen.queryByRole('button', { name: 'Save to my phone' })).toBeNull();
    act(() => gallery.pull(60, true, 0));
    expect(backdropColor().toUpperCase()).toBe('#000000');
    expect(screen.getByRole('button', { name: 'Save to my phone' })).toBeTruthy();
    expect(nav.close).not.toHaveBeenCalled();
  });

  it('COV-VIEW-13 a long drag closes once, even though the Gallery reports its spring back as released too', async () => {
    const { nav } = await openViewer(false, 0);
    act(() => gallery.pull(200, false));
    act(() => gallery.pull(200, true, 0));
    act(() => gallery.pull(0, true, 0));
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it('COV-VIEW-14 a fast flick down closes from a short distance', async () => {
    const { nav } = await openViewer(true, 0);
    act(() => gallery.pull(30, false));
    act(() => gallery.pull(30, true, 1500));
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it("COV-VIEW-15 a drag reported on the UI thread is handed to the app's thread and still closes", async () => {
    const { nav } = await openViewer(false, 0);
    mockOnRN = false;
    act(() => gallery.pull(200, false));
    act(() => gallery.pull(200, true, 0));
    expect(mockSchedule).toHaveBeenCalled();
    expect(nav.close).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a third of the width to the left goes to the next photo', -140, 1],
    ['a third of the width to the right from the second photo goes back', 140, 0],
    ['under a third stays put', -100, null],
    ["half the width or more is left to the Gallery's own snap", -200, null],
  ] as const)('COV-VIEW-16 a part swipe: %s', async (_l, dx, to) => {
    const startAt = dx > 0 ? 1 : 0;
    await openViewer(true, startAt);
    layOut(390, 844);
    act(() => gallery.props!.onPanEnd({ translationX: dx, velocityX: 0 }));
    if (to === null) {
      expect(gallery.calls.setIndex).toEqual([]);
      expect(screen.getByText(counter(startAt + 1, 3))).toBeTruthy();
    } else {
      expect(gallery.calls.setIndex).toEqual([to]);
      expect(await screen.findByText(counter(to + 1, 3))).toBeTruthy();
    }
  });

  it('COV-VIEW-17 before the stage is laid out, or while zoomed, a part swipe moves nothing', async () => {
    await openViewer(true, 0);
    act(() => gallery.props!.onPanEnd({ translationX: -140, velocityX: 0 }));
    expect(gallery.calls.setIndex).toEqual([]);
    layOut(390, 844);
    layOut(390, 844); // the same size again changes nothing
    act(() => gallery.pinchTo(2));
    act(() => gallery.props!.onPanEnd({ translationX: -140, velocityX: 0 }));
    expect(gallery.calls.setIndex).toEqual([]);
    // Zoomed, a drag down pans: no fade, no close.
    act(() => gallery.pull(300, false));
    expect(backdropColor().toUpperCase()).toBe('#000000');
  });

  it('COV-VIEW-18 at the last photo a swipe further left goes nowhere and the Next pill is gone', async () => {
    await openViewer(true, 0);
    act(() => gallery.swipeTo(2));
    await screen.findByText(counter(3, 3));
    expect(screen.queryByRole('button', { name: 'Next photo' })).toBeNull();
    layOut();
    act(() => gallery.props!.onPanEnd({ translationX: -140, velocityX: 0 }));
    expect(gallery.calls.setIndex).toEqual([]);
    expect(screen.getByText(counter(3, 3))).toBeTruthy();
  });
});

describe('COV-VIEW screen reader turned on or off while viewing', () => {
  it('COV-VIEW-19 turning a screen reader on mid-view stops a tap from hiding the controls; off again, a tap hides them', async () => {
    const handlers: ((on: boolean) => void)[] = [];
    const remove = jest.fn();
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((ev: string, h: (on: boolean) => void) => {
      if (ev === 'screenReaderChanged') handlers.push(h);
      return { remove };
    }) as never);
    const changed = (on: boolean) => handlers.forEach((h) => h(on));
    const { unmount } = await openViewer(false, 0);
    expect(handlers.length).toBeGreaterThan(0);
    act(() => changed(true));
    jest.useFakeTimers();
    act(() => gallery.tap());
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    act(() => changed(false));
    act(() => gallery.tap());
    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    jest.useRealTimers();
    unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('COV-VIEW-20 if the phone cannot say whether a screen reader is on, the viewer acts as if it is off', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockRejectedValue(new Error('no answer'));
    await openViewer(false, 0);
    await act(async () => {
      await Promise.resolve();
    });
    act(() => gallery.tap());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close' })).toBeNull());
  });
});

describe('COV-VIEW Reduce Motion', () => {
  it('COV-VIEW-21 with Reduce Motion on, photos change with no slide and the Zoom pill zooms with no animation', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await openViewer(true, 0);
    await waitFor(() => expect(gallery.props?.snapTimingConfig).toEqual({ duration: 0 }));
    fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Zoom out' }));
    expect(gallery.calls.reset).toEqual([false]);
  });

  it('COV-VIEW-22 with Reduce Motion off, the Gallery keeps its own slide and Zoom out animates', async () => {
    await openViewer(true, 0);
    expect(gallery.props?.snapTimingConfig).toBeUndefined();
    fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Zoom out' }));
    expect(gallery.calls.reset).toEqual([true]);
  });
});

describe('COV-VIEW the strip', () => {
  it.each([
    ['Off', false],
    ['On', true],
  ] as const)(
    'COV-VIEW-23 Easy view %s: once laid out, the strip scrolls to keep the current photo in view',
    async (_l, easy) => {
      await openViewer(easy, 0);
      const strip = screen.UNSAFE_getAllByType(ScrollView).find((s) => s.props.testID === 'viewer-strip')!;
      const scrollTo = jest.fn();
      // The strip's ScrollView ref: give it a scrollTo the test can read.
      expect(strip.instance).toBeTruthy();
      Object.assign(strip.instance as object, { scrollTo });
      act(() => {
        fireEvent(screen.getByTestId('viewer-strip'), 'layout', {
          nativeEvent: { layout: { width: 360, height: 60 } },
        });
      });
      act(() => gallery.swipeTo(2));
      await waitFor(() => expect(scrollTo).toHaveBeenCalled());
      const last = scrollTo.mock.calls.at(-1)![0] as { x: number; y: number; animated: boolean };
      expect(last.y).toBe(0);
      expect(last.x).toBeGreaterThanOrEqual(0);
      expect(last.animated).toBe(true);
    },
  );

  it('COV-VIEW-24 with many photos, the strip lists every one by name but loads pictures only near the current one', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Twelve more', photos: 12 }); // one upload takes at most 20
    const p = await seedPost(be, { caption: 'Lots of photos', photos: 12 });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: 'chase' });
    await screen.findByText('Lots of photos');
    const strip = screen.getByTestId('viewer-strip');
    const thumbs = within(strip).getAllByRole('button', { name: /^Photo \d+ of \d+, from .+$/ });
    expect(thumbs.length).toBeGreaterThanOrEqual(24);
    const loaded = within(strip).UNSAFE_queryAllByType(MediaImage).length;
    expect(loaded).toBeLessThan(thumbs.length); // the far ones are blank boxes
    expect(loaded).toBeGreaterThanOrEqual(21); // the current one and 20 after it
  }, 30000);
});

describe('COV-VIEW captions and large text', () => {
  it.each([
    ['Off', false],
    ['On', true],
  ] as const)('COV-VIEW-25 Easy view %s: a post with no caption draws no empty caption line', async (_l, easy) => {
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: '', photos: 2 });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: easy ? 'jo' : 'chase' });
    await screen.findByRole('button', { name: 'Close' });
    await waitFor(() => expect(screen.queryByText('Loading the photo…')).toBeNull());
    const empty = screen.UNSAFE_queryAllByType(Text).filter((t) => t.props.children === '');
    expect(empty).toEqual([]);
  });

  it.each([
    ['Off', false],
    ['On', true],
  ] as const)(
    'COV-VIEW-26 Easy view %s, large text: a long caption wraps (never cut short) and the buttons grow with their words',
    async (_l, easy) => {
      const long =
        'Grandma Jo reading the long story to Mia and Leo on the porch swing while the dog sleeps under the chair';
      const be = FakeBackend.withFixture();
      const p = await seedPost(be, { caption: long, photos: 2 });
      await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: easy ? 'jo' : 'chase' });
      const cap = await screen.findByText(long);
      expect(cap.props.numberOfLines).toBeUndefined();
      expect(cap.props.allowFontScaling).not.toBe(false);
      for (const name of ['Close', 'Save to my phone']) {
        const s = flat(screen.getByRole('button', { name }).props.style);
        expect({ name, min: Number(s.minHeight ?? s.height) >= 48 }).toEqual({ name, min: true });
        if (easy) expect({ name, fixed: s.height }).toEqual({ name, fixed: undefined });
      }
      for (const t of screen.UNSAFE_queryAllByType(Text)) expect(t.props.allowFontScaling).not.toBe(false);
    },
  );
});
