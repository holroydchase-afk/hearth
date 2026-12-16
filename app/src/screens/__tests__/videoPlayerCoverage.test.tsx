// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-VIDEO (qa-tdd, Dec 16): the full-screen VideoPlayer, state by state. What a grandparent meets after tapping Play:
// the "getting ready" line, Play / Pause, sound on / off, the plain can't-play words with Try again (the file won't
// fetch or decrypt, the player errors, or the app has no media cache yet), Close and the phone's back gesture, the
// decrypted file let go on close (unless the Feed card still owns it, DEC-87), and Easy view on a light phone (GUX-R2).
// The app's context is stood in by a small mock so each state can be set exactly (as queueStatusCoverage does);
// expo-video is the stand-in in jest.setup.js. The player has no web-only path: the same code runs on web and phone.
import { ThemeProvider, useTheme } from '@holroyd/building-blocks/native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { ActivityIndicator, Modal } from 'react-native';
import { expectGrandparentSafe } from '../../test/renderApp';
import { renderWithTheme } from '../../test/renderWithTheme';
import { BB_FONTS, hearthPreset } from '../../ui/hearthTheme';
import { SAGE_PALETTE } from '../../ui/sageTheme';
import { VideoPlayer } from '../VideoPlayer';

type Media = { videoUri: jest.Mock<Promise<string>, [string, string]>; releaseVideo: jest.Mock<void, [string]> };
const mockState: { media: Media | null; helper: string | null } = { media: null, helper: null };

jest.mock('../../state/AppContext', () => ({
  useApp: () => ({ media: mockState.media, helper: mockState.helper }),
}));

type Player = {
  source: unknown;
  muted: boolean;
  playing: boolean;
  play: jest.Mock;
  pause: jest.Mock;
  __emit(e: string, p: unknown): void;
};
const players = (): Player[] => (jest.requireMock('expo-video') as { __players: Player[] }).__players;
const lastPlayer = (): Player => players()[players().length - 1]!;

const LOCAL = 'file:///cache/video/clip.mp4';
const READY = 'Getting the video ready…';
const cantPlay = (who?: string) =>
  `This video won't play right now. It may be the signal. Tap Try again${who ? `, or call ${who}` : ''}.`;

/** WCAG relative luminance of a #rrggbb color (0 black, 1 white). */
function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = ch.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mediaMock(): Media {
  return {
    videoUri: jest.fn<Promise<string>, [string, string]>(async () => LOCAL),
    releaseVideo: jest.fn<void, [string]>(),
  };
}

beforeEach(() => {
  players().length = 0;
  mockState.media = mediaMock();
  mockState.helper = 'Chase';
});

function show(props: Partial<{ postId: string; mediaId: string; keepFile: boolean }> = {}) {
  const onClose = jest.fn();
  // Inside the app the player always sits in AppProvider's theme (Sage, Hearth's type); renderWithTheme stands in for it.
  const utils = renderWithTheme(<VideoPlayer postId="p1" mediaId="m1" onClose={onClose} {...props} />);
  return { ...utils, onClose };
}

describe('VideoPlayer: getting ready', () => {
  it('COV-VIDEO-1 while the file is being fetched and decrypted: "Getting the video ready…", Close, no player, no spinner', async () => {
    const d = deferred<string>();
    mockState.media!.videoUri.mockReturnValueOnce(d.promise);
    show();
    expect(screen.getByText(READY)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close the video' })).toBeTruthy();
    expect(screen.queryByTestId('expo-video-view')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
    expect(mockState.media!.videoUri).toHaveBeenCalledWith('p1', 'm1');
    await act(async () => d.resolve(LOCAL));
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
  });
});

describe('VideoPlayer: playing', () => {
  it('COV-VIDEO-2 once ready it plays the decrypted file with sound and offers Pause and "Turn sound off"', async () => {
    show();
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    const p = lastPlayer();
    expect(p.source).toEqual({ uri: LOCAL });
    expect(p.play).toHaveBeenCalledTimes(1);
    expect(p.muted).toBe(false);
    expect(screen.getByRole('button', { name: 'Pause the video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn sound off' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play the video' })).toBeNull();
    expectGrandparentSafe();
  });

  it('COV-VIDEO-3 Pause pauses; when it stops the button says Play, and Play plays again', async () => {
    show();
    await screen.findByTestId('expo-video-view');
    const p = lastPlayer();
    fireEvent.press(screen.getByRole('button', { name: 'Pause the video' }));
    expect(p.pause).toHaveBeenCalledTimes(1);
    act(() => p.__emit('playingChange', { isPlaying: false }));
    const play = screen.getByRole('button', { name: 'Play the video' });
    expect(screen.queryByRole('button', { name: 'Pause the video' })).toBeNull();
    fireEvent.press(play);
    expect(p.play).toHaveBeenCalledTimes(2);
    act(() => p.__emit('playingChange', { isPlaying: true }));
    expect(screen.getByRole('button', { name: 'Pause the video' })).toBeTruthy();
  });

  it('COV-VIDEO-4 "Turn sound off" mutes and becomes "Turn sound on", which unmutes', async () => {
    show();
    await screen.findByTestId('expo-video-view');
    const p = lastPlayer();
    fireEvent.press(screen.getByRole('button', { name: 'Turn sound off' }));
    expect(p.muted).toBe(true);
    expect(screen.queryByRole('button', { name: 'Turn sound off' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Turn sound on' }));
    expect(p.muted).toBe(false);
    expect(screen.getByRole('button', { name: 'Turn sound off' })).toBeTruthy();
  });

  it("COV-VIDEO-5 a status that is not an error (buffering) leaves it playing, with no can't-play words", async () => {
    show();
    await screen.findByTestId('expo-video-view');
    act(() => lastPlayer().__emit('statusChange', { status: 'loading' }));
    expect(screen.getByTestId('expo-video-view')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('VideoPlayer: a video that will not play', () => {
  it('COV-VIDEO-6 the file fails to decrypt: plain words naming who to call, as an alert, with Try again; no player or spinner', async () => {
    mockState.media!.videoUri.mockRejectedValueOnce(new Error('decrypt failed'));
    show();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(cantPlay('Chase'));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close the video' })).toBeTruthy();
    expect(screen.queryByTestId('expo-video-view')).toBeNull();
    expect(screen.queryByText(READY)).toBeNull();
    expect(screen.UNSAFE_queryAllByType(ActivityIndicator)).toHaveLength(0);
    expectGrandparentSafe();
  });

  it('COV-VIDEO-7 Try again lets go of any half-decrypted file, shows "getting ready", fetches again and plays', async () => {
    const media = mockState.media!;
    media.videoUri.mockRejectedValueOnce(new Error('network'));
    const again = deferred<string>();
    media.videoUri.mockReturnValueOnce(again.promise);
    show();
    fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(media.releaseVideo).toHaveBeenCalledWith('m1');
    expect(screen.getByText(READY)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await act(async () => again.resolve(LOCAL));
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    expect(media.videoUri).toHaveBeenCalledTimes(2);
    expect(lastPlayer().play).toHaveBeenCalledTimes(1);
  });

  it('COV-VIDEO-8 the player errors mid-play: the same words and Try again; Try again starts a fresh player on the same file', async () => {
    show();
    await screen.findByTestId('expo-video-view');
    const first = lastPlayer();
    act(() => first.__emit('statusChange', { status: 'error', error: { message: 'codec' } }));
    expect(await screen.findByRole('alert')).toHaveTextContent(cantPlay('Chase'));
    expect(screen.queryByTestId('expo-video-view')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    const second = lastPlayer();
    expect(second).not.toBe(first);
    expect(second.source).toEqual({ uri: LOCAL });
    expect(second.play).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('COV-VIDEO-9 the owner (no inviter to call): the words still say Try again, without "or call"', async () => {
    mockState.helper = null;
    mockState.media!.videoUri.mockRejectedValueOnce(new Error('decrypt failed'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent(cantPlay());
  });

  it('COV-VIDEO-10 no media cache yet (still starting or signed out): the can\'t-play words at once, never a stuck "getting ready"; Try again and Close still work', () => {
    mockState.media = null;
    const { onClose, unmount } = show();
    expect(screen.getByRole('alert')).toHaveTextContent(cantPlay('Chase'));
    expect(screen.queryByText(READY)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByRole('alert')).toHaveTextContent(cantPlay('Chase'));
    fireEvent.press(screen.getByRole('button', { name: 'Close the video' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(() => unmount()).not.toThrow();
  });
});

describe('VideoPlayer: closing lets go of the decrypted file', () => {
  it('COV-VIDEO-11 Close calls onClose; when the player goes, its decrypted file is released', async () => {
    const { onClose, unmount } = show();
    await screen.findByTestId('expo-video-view');
    fireEvent.press(screen.getByRole('button', { name: 'Close the video' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockState.media!.releaseVideo).not.toHaveBeenCalled();
    unmount();
    expect(mockState.media!.releaseVideo).toHaveBeenCalledTimes(1);
    expect(mockState.media!.releaseVideo).toHaveBeenCalledWith('m1');
  });

  it("COV-VIDEO-12 the phone's back gesture (Android back) closes the same way as Close", async () => {
    const { onClose } = show();
    await screen.findByTestId('expo-video-view');
    act(() => screen.UNSAFE_getByType(Modal).props.onRequestClose());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('COV-VIDEO-13 keepFile (opened from a Feed video playing quietly, DEC-87): closing does not delete the file the card still owns', async () => {
    const { unmount } = show({ keepFile: true });
    await screen.findByTestId('expo-video-view');
    unmount();
    expect(mockState.media!.releaseVideo).not.toHaveBeenCalled();
  });

  it('COV-VIDEO-14 switched to another video: the old decrypted file is released and the new one fetched', async () => {
    const { rerender } = show();
    await screen.findByTestId('expo-video-view');
    rerender(<VideoPlayer postId="p2" mediaId="m2" onClose={jest.fn()} />);
    expect(mockState.media!.releaseVideo).toHaveBeenCalledWith('m1');
    await waitFor(() => expect(mockState.media!.videoUri).toHaveBeenLastCalledWith('p2', 'm2'));
    expect(mockState.media!.releaseVideo).not.toHaveBeenCalledWith('m2');
  });

  it('COV-VIDEO-15 closed before the file is ready: a late file or a late failure changes nothing and logs no error', async () => {
    const err = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const ok = deferred<string>();
      mockState.media!.videoUri.mockReturnValueOnce(ok.promise);
      const first = show();
      first.unmount();
      expect(mockState.media!.releaseVideo).toHaveBeenCalledWith('m1');
      await act(async () => ok.resolve(LOCAL));

      const bad = deferred<string>();
      mockState.media!.videoUri.mockReturnValueOnce(bad.promise);
      const second = show();
      second.unmount();
      await act(async () => bad.reject(new Error('decrypt failed')));

      expect(players()).toHaveLength(0); // no player was ever made for a closed screen
      expect(err).not.toHaveBeenCalled();
    } finally {
      err.mockRestore();
    }
  });
});

describe('VideoPlayer: Easy view and a light phone (GUX-R2)', () => {
  it('COV-VIDEO-16 Easy view, light mode, large text: still a dark background (never pure black, never the light one), same words and buttons, all grandparent-safe', async () => {
    const bg: Record<string, string> = {};
    function Bg({ name }: { name: string }) {
      bg[name] = useTheme().c.bg;
      return null;
    }
    const look = { palette: SAGE_PALETTE, fonts: BB_FONTS, followSystem: false } as const;
    render(
      <ThemeProvider {...look} preset={hearthPreset(true)} dark={false}>
        <Bg name="light" />
      </ThemeProvider>,
    );
    screen.unmount();

    render(
      <ThemeProvider {...look} preset={hearthPreset(true)} dark={false} fontScale={1.5}>
        <VideoPlayer postId="p1" mediaId="m1" onClose={jest.fn()} />
      </ThemeProvider>,
    );
    expect(await screen.findByTestId('expo-video-view')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close the video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pause the video' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Turn sound off' })).toBeTruthy();
    const styled = screen.UNSAFE_root.findAll(
      (n: { type: unknown; props: { style?: unknown } }) => typeof n.type === 'string' && Array.isArray(n.props.style),
    );
    const colors = styled
      .flatMap((n) =>
        (n.props.style as Array<{ backgroundColor?: string } | null | false>).map((x) =>
          x ? x.backgroundColor : undefined,
        ),
      )
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.toLowerCase());
    // Outside AppProvider there is no Sage scope, so the override draws the theme's own dark set; what matters here is
    // that the phone's light mode and Easy view never turn the player light (the exact palette is videoGux's GUX-R2).
    expect(colors.length).toBeGreaterThan(0);
    for (const x of colors) expect({ x, dark: luminance(x) < 0.05 }).toEqual({ x, dark: true });
    expect(luminance(bg.light!)).toBeGreaterThan(0.5); // the light set really is light, so the check above means something
    expect(colors).not.toContain(bg.light!.toLowerCase());
    expect(colors).not.toContain('#000000');
    expectGrandparentSafe();
  });
});
