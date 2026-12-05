// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// HIG-1..12 (Chase, Nov 6 2026: "handle all the p1s"): the gaps from the Apple design guidelines sweep,
// doc "Hearth vs Apple's design guidelines". Each test names its HIG ID.
import { sagePal } from '../../test/sagePal';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { AccessibilityInfo, Modal, Platform, Text } from 'react-native';
import appJson from '../../../app.json';
import { FakeBackend } from '../../api/fake/FakeBackend';
import { pushStatus, registerForPush } from '../../notify/push';
import { haptic } from '../../platform/haptics';
import { gallery } from '../../test/mockZoomGallery';
import { seedPost } from '../../test/seed';
import { renderApp } from '../../test/renderApp';
import {
  BottomSheet,
  contrast,
  iconSize,
  LABEL_SCALE_CAP,
  paletteFor,
  pinchZoom,
  THEME_NAMES,
} from '@holroyd/building-blocks/native';
import { renderWithTheme } from '../../test/renderWithTheme';

// qa-tdd, Nov 18: HIG-7 loops every theme (RD-96, DEC-68) instead of every family color; the splash is the default Paper.
const pfTheme = paletteFor as unknown as (
  o: string,
  d: boolean,
  n?: string,
  h?: boolean,
) => ReturnType<typeof paletteFor>;
import { HearthTabBar, type TabName } from '../TabBar';
import { PhotosScreen } from '../PhotosScreen';
import { ViewerScreen } from '../ViewerScreen';
import { ThemeOverride } from '../../ui/hearthTheme';
import { SAGE_PALETTE } from '../../ui/sageTheme';

jest.mock('../../platform/haptics', () => ({ haptic: jest.fn() }));
jest.mock('react-native-zoom-toolkit', () => require('../../test/mockZoomGallery').zoomToolkitMock, { virtual: true });

const push = { status: jest.mocked(pushStatus), register: jest.mocked(registerForPush) };

beforeEach(() => {
  gallery.reset();
  jest.mocked(haptic).mockClear();
  push.register.mockClear();
  push.status.mockReset();
  push.status.mockResolvedValue('undetermined');
  // The phone's settings start off in every test (the RN mock keeps a value set by an earlier test).
  for (const k of ['isReduceMotionEnabled', 'isDarkerSystemColorsEnabled', 'isHighTextContrastEnabled'] as const) {
    jest.spyOn(AccessibilityInfo, k).mockResolvedValue(false);
  }
});

afterEach(() => jest.restoreAllMocks());

describe('HIG-1 notifications are asked for after the first photo, with a Hearth card first', () => {
  it('HIG-1 opening the app never pops up the phone\'s "Allow notifications?" on its own', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    await waitFor(() => expect(push.register).toHaveBeenCalled());
    for (const call of push.register.mock.calls) expect(call[0]).toEqual({ ask: false });
  });

  it('HIG-1 the card explains, its one button asks the phone, and it goes away after', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    const card = await screen.findByTestId('push-ask');
    expect(within(card).getByText('Get a notice when the family shares photos?')).toBeTruthy();
    expect(within(card).getByText(/Your phone will ask next/)).toBeTruthy();
    push.register.mockResolvedValueOnce(null);
    fireEvent.press(within(card).getByRole('button', { name: 'Turn on notices' }));
    await waitFor(() => expect(push.register).toHaveBeenLastCalledWith({ ask: true }));
    await waitFor(() => expect(screen.queryByTestId('push-ask')).toBeNull());
  });

  it('HIG-1 Not now hides it for good, and it never shows with no photos yet or once decided', async () => {
    const be = FakeBackend.withFixture();
    const { kv } = await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText(/No photos yet/);
    expect(screen.queryByTestId('push-ask')).toBeNull(); // nothing to be told about yet
    screen.unmount();

    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo', kv });
    fireEvent.press(
      within(await screen.findByTestId('push-ask')).getByRole('button', { name: 'Not now, maybe later' }),
    );
    await waitFor(() => expect(screen.queryByTestId('push-ask')).toBeNull());
    screen.unmount();

    await renderApp(<PhotosScreen />, { be, user: 'jo', kv });
    await screen.findByText('At the lake');
    expect(screen.queryByTestId('push-ask')).toBeNull();
    screen.unmount();

    push.status.mockResolvedValue('denied');
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    expect(screen.queryByTestId('push-ask')).toBeNull();
  });
});

describe('HIG-2 / BETA-SEE-4 photos zoom', () => {
  // qa-tdd, Nov 24 (SPEC-VIEWER): retargeted to the Gallery viewer. The Zoom pill stays in Easy view On only (VIEWER-11);
  // double tap and pinch belong to the Gallery (maxScale 3, VIEWER-4/5). Jest drives its callbacks (mockZoomGallery).
  async function viewer() {
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: 'Two at the lake', photos: 2 });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: 'jo' });
    await screen.findByText(/Photo 1 of 2$/);
  }

  it('HIG-2 VIEWER-11 a Zoom pill zooms in and back out in Easy view On (never gesture-only, DS-4)', async () => {
    await viewer();
    fireEvent.press(screen.getByRole('button', { name: 'Zoom in' }));
    await waitFor(() => expect(gallery.scale).toBeGreaterThan(1));
    fireEvent.press(await screen.findByRole('button', { name: 'Zoom out' }));
    await waitFor(() => expect(gallery.scale).toBe(1));
    expect(await screen.findByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it('HIG-2 VIEWER-4 VIEWER-5 a double tap zooms, and the next photo starts unzoomed', async () => {
    await viewer();
    act(() => gallery.doubleTap());
    expect(await screen.findByRole('button', { name: 'Zoom out' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Next photo' }));
    expect(await screen.findByText(/Photo 2 of 2$/)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });

  it('HIG-2 VIEWER-5 the photo pinches up to 3x', async () => {
    await viewer();
    expect(gallery.props?.maxScale).toBe(3);
  });
});

describe('HIG-3 / HIG-11 the biggest text sizes', () => {
  it('HIG-3 tab words stop growing at 2x (BB bump 85e42c9: cap raised from 1.5x for WCAG 1.4.4, 200% text) and the tab shows the large pop-up label', async () => {
    // RD-9: the first tab is Gallery now. engineer, flagged for qa-tdd: the words show only with Easy view On (RD-77).
    await renderApp(
      <ThemeOverride easyView>
        <HearthTabBar role="owner" current={'gallery' as string as TabName} onNavigate={() => {}} />
      </ThemeOverride>,
      { user: 'chase' },
    );
    const word = screen.getByText('Gallery');
    expect(word.props.maxFontSizeMultiplier).toBe(LABEL_SCALE_CAP);
    expect(LABEL_SCALE_CAP).toBe(2);
    const tab = screen.getByRole('tab', { name: 'Gallery' });
    expect(tab.props.accessibilityShowsLargeContentViewer).toBe(true);
    expect(tab.props.accessibilityLargeContentTitle).toBe('Gallery');
  });

  // Retired Nov 17 (RD-47, DEC-65): "HIG-3 RD-13 top bar words (IconButton) stop growing at 1.5x too". Gallery's top
  // bar has no IconButtons any more; the "Search photos" field is body text, which has no cap (HIG-3).

  it("HIG-11 icons grow with the phone's text size, up to the same cap", () => {
    expect(iconSize(28, 1)).toBe(28);
    expect(iconSize(28, 1.2)).toBe(34);
    expect(iconSize(28, 3.1)).toBe(56); // BB bump: cap 2x (was 1.5x, 42)
    expect(iconSize(22, 0.8)).toBe(22); // smaller text never shrinks an icon
  });
});

describe('HIG-4 / HIG-5 app.json', () => {
  const expo = appJson.expo as typeof appJson.expo & { ios: { infoPlist: Record<string, unknown> } };
  const splash = expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [
    string,
    { backgroundColor: string; dark?: { backgroundColor: string } },
  ];

  // SAGE-THEME-9 (Dec 5): the default theme is Sage, so the launch screen and icon background are Sage's page.
  it("HIG-4 the launch screen is the default theme's own background, light and dark", () => {
    expect(splash[1].backgroundColor).toBe(SAGE_PALETTE.light.bg);
    expect(splash[1].dark?.backgroundColor).toBe(SAGE_PALETTE.dark.bg);
    expect(expo.android.adaptiveIcon.backgroundColor).toBe(SAGE_PALETTE.light.bg);
  });

  it('HIG-5 iPad turns every way; iPhone stays upright', () => {
    expect(expo.orientation).toBe('portrait');
    expect(expo.ios.infoPlist['UISupportedInterfaceOrientations~ipad']).toEqual([
      'UIInterfaceOrientationPortrait',
      'UIInterfaceOrientationPortraitUpsideDown',
      'UIInterfaceOrientationLandscapeLeft',
      'UIInterfaceOrientationLandscapeRight',
    ]);
  });
});

describe('HIG-7 Increase Contrast', () => {
  it('HIG-7 every color has a high-contrast set: secondary words 7:1 and edges 4.5:1', () => {
    expect(THEME_NAMES).toEqual([
      'paper',
      'avocado',
      'pomegranate',
      'blood-orange',
      'kiwi',
      'fig',
      'dragon-fruit',
      'watermelon',
      'beet',
      'red-cabbage',
    ]); // qa-tdd, Nov 23: FRUIT-1 (DEC-80), was the three DEC-68 themes
    for (const color of THEME_NAMES) {
      for (const dark of [false, true]) {
        const c = pfTheme('ios', dark, color, true);
        const normal = pfTheme('ios', dark, color);
        expect({ color, dark, muted: contrast(c.muted, c.bg) >= 7 }).toEqual({ color, dark, muted: true });
        expect({ color, dark, line: contrast(c.line, c.surface) >= 4.5 }).toEqual({ color, dark, line: true });
        expect({ color, dark, accent: contrast(c.accent, c.bg) > contrast(normal.accent, normal.bg) }).toEqual({
          color,
          dark,
          accent: true,
        });
        expect({ color, dark, onAccent: contrast(c.accentInk, c.accent) >= 7 }).toEqual({
          color,
          dark,
          onAccent: true,
        });
      }
    }
  });

  it("HIG-7 the screen switches when the phone's Increase Contrast is on", async () => {
    jest.spyOn(AccessibilityInfo, 'isDarkerSystemColorsEnabled').mockResolvedValue(true);
    jest.spyOn(AccessibilityInfo, 'isHighTextContrastEnabled').mockResolvedValue(true);
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    const high = sagePal(false, true);
    const normal = sagePal(false);
    expect(high.muted).not.toBe(normal.muted);
    const colors = () =>
      screen.UNSAFE_getAllByType(Text).map(
        (t) =>
          (
            [t.props.style]
              .flat(5)
              .filter(Boolean)
              .reduce((a: object, b: object) => ({ ...a, ...b }), {}) as { color?: string }
          ).color,
      );
    await waitFor(() => expect(colors()).toContain(high.muted));
    expect(colors()).not.toContain(normal.muted);
  });
});

describe('HIG-8 Reduce Motion', () => {
  it('HIG-8 sheets fade instead of sliding when Reduce Motion is on', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.press(screen.getByRole('button', { name: 'Post options' }));
    await screen.findByText('Who can see this');
    const modals = screen.UNSAFE_getAllByType(Modal);
    expect(modals.map((m) => m.props.animationType)).toEqual(['fade']);
  });

  it('HIG-8 and slide when it is off', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    fireEvent.press(screen.getByRole('button', { name: 'Post options' }));
    await screen.findByText('Who can see this');
    expect(screen.UNSAFE_getAllByType(Modal).map((m) => m.props.animationType)).toEqual(['slide']);
  });
});

describe('HIG-9 VoiceOver says who sent a photo and when', () => {
  it('HIG-9 a photo reads its place, the sender and the day', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake', photos: 2 });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    expect(
      await screen.findByRole('button', { name: /^Open photo 1 of 2 full screen, from Chase, \w{3}, \w{3} \d{1,2}$/ }),
    ).toBeTruthy();
  });
});

describe('HIG-10 bottom sheets have a grabber and close with a swipe down', () => {
  it('HIG-10 More and Who can see this show a grabber, and keep their Close button', async () => {
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    fireEvent.press(screen.getByRole('button', { name: 'Post options' }));
    // SPEC-BB-THEME: Building Blocks' sheet; the swipe lives on the grabber strip and the sheet is named by its words.
    expect(
      within(await screen.findByTestId(`more-${p.id}`)).getByTestId(`more-${p.id}-grab`, {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Who can see this')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    fireEvent.press(await screen.findByTestId(`who-${p.id}`));
    expect(
      within(await screen.findByTestId(`who-sheet-${p.id}`)).getByTestId(`who-sheet-${p.id}-grab`, {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  // The thresholds (80 pt, or a quick flick) live in Building Blocks' sheet; QA-R2 below drives the sheet itself.
});

describe('HIG-12 haptics', () => {
  it('HIG-12 a reaction gives a light tap', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    fireEvent.press(screen.getByRole('button', { name: 'Love it' }));
    expect(haptic).toHaveBeenCalledWith('tap');
  });

  it('HIG-12 Save to my phone gives a success feel once saved', async () => {
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: 'At the lake' });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: 'jo' });
    fireEvent.press(await screen.findByRole('button', { name: 'Save to my phone' }));
    await screen.findByText('Saved to your phone.');
    expect(haptic).toHaveBeenCalledWith('success');
  });
});

// QA-R1..R4 (qa-tdd, Nov 6): gaps the first round's tests left open.
describe('QA-R1 HIG-2 pinch works on Android and the web too', () => {
  it('QA-R1 spreading two fingers zooms in, pinching them together zooms out, a small move changes nothing', () => {
    expect(pinchZoom(1.4, false)).toBe(true);
    expect(pinchZoom(0.7, true)).toBe(false);
    expect(pinchZoom(1.1, false)).toBe(false);
    expect(pinchZoom(0.9, true)).toBe(true);
  });

  it("QA-R1 VIEWER-5 the viewer pinches off iPhone too (the Gallery's zoom is never turned off on Android)", async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const be = FakeBackend.withFixture();
    const p = await seedPost(be, { caption: 'At the lake' });
    await renderApp(<ViewerScreen postId={p.id} index={0} />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    expect(gallery.props).not.toBeNull();
    expect(gallery.props?.zoomEnabled).not.toBe(false);
  });
});

describe('QA-R2 HIG-10 dragging a sheet down closes it', () => {
  const at = (y: number, active: boolean, ms: number) => ({
    touchHistory: {
      indexOfSingleActiveTouch: 0,
      numberActiveTouches: active ? 1 : 0,
      mostRecentTimeStamp: ms,
      touchBank: [
        {
          touchActive: active,
          startPageX: 0,
          startPageY: 0,
          startTimeStamp: 0,
          currentPageX: 0,
          currentPageY: y,
          currentTimeStamp: ms,
          previousPageX: 0,
          previousPageY: 0,
          previousTimeStamp: 0,
        },
      ],
    },
    nativeEvent: { touches: [] },
  });
  const drag = (dy: number, ms: number) => {
    const grab = screen.getByTestId('sheet-grab');
    act(() => {
      grab.props.onResponderGrant(at(0, true, 1));
    });
    act(() => {
      grab.props.onResponderMove(at(dy, true, ms));
    });
    act(() => {
      grab.props.onResponderRelease(at(dy, false, ms));
    });
  };
  it('QA-R2 a release 100 pt down calls close; a slow 20 pt nudge does not', () => {
    const close = jest.fn();
    renderWithTheme(
      <BottomSheet testID="sheet" label="Sheet" onClose={close}>
        <Text>hi</Text>
      </BottomSheet>,
    );
    drag(20, 1000);
    expect(close).not.toHaveBeenCalled();
    drag(100, 100);
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('QA-R3 HIG-1 a yes on the phone sends the token to the server', () => {
  it('QA-R3 Turn on notices then Allow registers the push token', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    const { api } = await renderApp(<PhotosScreen />, { be, user: 'jo' });
    const sent = jest.spyOn(api, 'registerPushToken');
    push.register.mockResolvedValueOnce('ExponentPushToken[qa-r3]');
    fireEvent.press(within(await screen.findByTestId('push-ask')).getByRole('button', { name: 'Turn on notices' }));
    await waitFor(() => expect(sent).toHaveBeenCalledWith('ExponentPushToken[qa-r3]', expect.any(String)));
  });
});

describe('QA-R4 HIG-8 turning Reduce Motion on while the app is open', () => {
  it('QA-R4 the next sheet fades', async () => {
    const handlers: Record<string, (on: boolean) => void> = {};
    jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation(((name: string, fn: (on: boolean) => void) => {
      handlers[name] = fn;
      return { remove: () => {} };
    }) as never);
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'At the lake' });
    await renderApp(<PhotosScreen />, { be, user: 'jo' });
    await screen.findByText('At the lake');
    expect(handlers.reduceMotionChanged).toBeDefined();
    await act(async () => {
      handlers.reduceMotionChanged!(true);
    });
    fireEvent.press(screen.getByRole('button', { name: 'Post options' }));
    await screen.findByText('Who can see this');
    expect(screen.UNSAFE_getAllByType(Modal).map((m) => m.props.animationType)).toEqual(['fade']);
  });
});
