// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-PLAT (HIG-1, AE-10, BETA-NOTIFY-2/3): Hearth's push wiring. jest.setup.js swaps notify/push for a stub in every
// other test; here the real file runs on Building Blocks' real createPush, with expo-notifications and expo-constants
// replaced by recorders. A real push to a real phone needs EAS credentials and a device: manual case, not here.
import React from 'react';
import { renderHook } from '@testing-library/react-native';

jest.unmock('../push');

type Listener = (x: unknown) => void;
type PushMod = typeof import('../push');

function fakeNotifications(
  o: {
    granted?: boolean;
    canAskAgain?: boolean;
    status?: string;
    grantOnAsk?: boolean;
    presented?: unknown[];
    last?: unknown;
  } = {},
) {
  const received: Listener[] = [];
  const responses: Listener[] = [];
  const removed: string[] = [];
  const n = {
    received,
    responses,
    removed,
    getPermissionsAsync: jest.fn(async () => ({ granted: !!o.granted, canAskAgain: o.canAskAgain, status: o.status })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: !!o.grantOnAsk })),
    getExpoPushTokenAsync: jest.fn(async ({ projectId }: { projectId: string }) => ({
      data: `ExponentPushToken[${projectId}]`,
    })),
    addNotificationReceivedListener: jest.fn((cb: Listener) => {
      received.push(cb);
      return { remove: () => removed.push('received') };
    }),
    addNotificationResponseReceivedListener: jest.fn((cb: Listener) => {
      responses.push(cb);
      return { remove: () => removed.push('response') };
    }),
    getPresentedNotificationsAsync: jest.fn(async () => o.presented ?? []),
    getLastNotificationResponseAsync: jest.fn(async () => o.last ?? null),
  };
  return n;
}

function load(o: { projectId?: string | null; os?: string; n?: ReturnType<typeof fakeNotifications> } = {}): {
  push: PushMod;
  n: ReturnType<typeof fakeNotifications>;
} {
  const n = o.n ?? fakeNotifications();
  let push: PushMod | undefined;
  jest.isolateModules(() => {
    jest.doMock('expo-notifications', () => n);
    jest.doMock('expo-constants', () => ({
      __esModule: true,
      default:
        o.projectId === undefined
          ? { expoConfig: { extra: {} } }
          : { expoConfig: { extra: { eas: { projectId: o.projectId } } } },
    }));
    // jest's preset is a phone (ios); `os` swaps only Platform.OS.
    // A Proxy keeps react-native's lazy exports lazy (spreading it would load every native module).
    const os = o.os;
    if (os) {
      jest.doMock('react-native', () => {
        const rn = jest.requireActual('react-native');
        const platform = new Proxy(rn.Platform, { get: (t, k) => (k === 'OS' ? os : t[k]) });
        return new Proxy(rn, { get: (t, k) => (k === 'Platform' ? platform : t[k]) });
      });
    }
    // one React for the hook and for renderHook (isolateModules would otherwise load a second copy)
    jest.doMock('react', () => React);
    push = require('../push');
  });
  return { push: push!, n };
}

const notice = (data: Record<string, unknown> | null, date: unknown = 1700) => ({
  date,
  request: { content: { data } },
});
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  jest.dontMock('expo-notifications');
  jest.dontMock('expo-constants');
  jest.dontMock('react-native');
  jest.dontMock('react');
});

describe('COV-PLAT push: off without an EAS project id or on the web', () => {
  it('COV-PLAT-27 no project id: status off, no token, and the phone is never asked', async () => {
    const { push, n } = load({ projectId: undefined, n: fakeNotifications({ granted: true }) });
    await expect(push.pushStatus()).resolves.toBe('off');
    await expect(push.registerForPush({ ask: true })).resolves.toBeNull();
    expect(n.getPermissionsAsync).not.toHaveBeenCalled();
    expect(n.requestPermissionsAsync).not.toHaveBeenCalled();
    const stop = push.listenForArrivals(jest.fn());
    expect(n.addNotificationReceivedListener).not.toHaveBeenCalled();
    stop();
  });

  it('COV-PLAT-28 the web build is off even with a project id', async () => {
    const { push, n } = load({ projectId: 'proj-1', os: 'web', n: fakeNotifications({ granted: true }) });
    await expect(push.pushStatus()).resolves.toBe('off');
    await expect(push.registerForPush()).resolves.toBeNull();
    expect(n.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });
});

describe('COV-PLAT push: permission and token on a phone (HIG-1)', () => {
  it("COV-PLAT-29 allowed: status granted and the token is for Hearth's EAS project", async () => {
    const { push, n } = load({ projectId: 'proj-1', n: fakeNotifications({ granted: true }) });
    await expect(push.pushStatus()).resolves.toBe('granted');
    await expect(push.registerForPush()).resolves.toBe('ExponentPushToken[proj-1]');
    expect(n.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'proj-1' });
    expect(n.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('COV-PLAT-30 not yet asked: no prompt at launch (no ask), status undetermined, no token', async () => {
    const { push, n } = load({
      projectId: 'proj-1',
      n: fakeNotifications({ granted: false, status: 'undetermined', grantOnAsk: true }),
    });
    await expect(push.pushStatus()).resolves.toBe('undetermined');
    await expect(push.registerForPush()).resolves.toBeNull();
    expect(n.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(n.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('COV-PLAT-31 the Photos card button (ask: true) shows the prompt; a yes gives a token', async () => {
    const { push, n } = load({ projectId: 'proj-1', n: fakeNotifications({ granted: false, grantOnAsk: true }) });
    await expect(push.registerForPush({ ask: true })).resolves.toBe('ExponentPushToken[proj-1]');
    expect(n.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  });

  it('COV-PLAT-32 a no at the prompt gives no token', async () => {
    const { push, n } = load({ projectId: 'proj-1', n: fakeNotifications({ granted: false, grantOnAsk: false }) });
    await expect(push.registerForPush({ ask: true })).resolves.toBeNull();
    expect(n.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it.each([[{ canAskAgain: false }], [{ status: 'denied' }]])(
    'COV-PLAT-33 turned off in Settings (%p): status denied',
    async (p) => {
      const { push } = load({ projectId: 'proj-1', n: fakeNotifications({ granted: false, ...p }) });
      await expect(push.pushStatus()).resolves.toBe('denied');
    },
  );

  it('COV-PLAT-34 a failing phone call never throws: status off, token null', async () => {
    const n = fakeNotifications({ granted: true });
    n.getPermissionsAsync.mockRejectedValue(new Error('native'));
    const { push } = load({ projectId: 'proj-1', n });
    await expect(push.pushStatus()).resolves.toBe('off');
    await expect(push.registerForPush({ ask: true })).resolves.toBeNull();
  });
});

describe('COV-PLAT push: notices carry only post_id (BETA-NOTIFY-2, AE-10)', () => {
  it('COV-PLAT-35 arrivals report (post_id, time) for received, tapped and still-in-the-tray notices', async () => {
    const n = fakeNotifications({ presented: [notice({ post_id: 'tray-1' }, 900)] });
    const { push } = load({ projectId: 'proj-1', n });
    const got: [string, number][] = [];
    const stop = push.listenForArrivals((id, at) => got.push([id, at]));
    await flush();
    n.received[0]!(notice({ post_id: 'p-1' }, 1000));
    n.responses[0]!({ notification: notice({ post_id: 'p-2' }, 1100) });
    expect(got).toEqual([
      ['tray-1', 900],
      ['p-1', 1000],
      ['p-2', 1100],
    ]);
    stop();
    expect(n.removed.sort()).toEqual(['received', 'response']);
  });

  it('COV-PLAT-36 a notice without a string post_id, or without a time, is ignored (no other field is read)', async () => {
    const n = fakeNotifications();
    const { push } = load({ projectId: 'proj-1', n });
    const onArrival = jest.fn();
    push.listenForArrivals(onArrival);
    await flush();
    n.received[0]!(notice({ id: 'p-1', caption: 'Ava at the beach', url: 'https://x' }));
    n.received[0]!(notice({ post_id: 42 }));
    n.received[0]!(notice(null));
    n.received[0]!(notice({ post_id: 'p-1' }, 'yesterday'));
    n.responses[0]!(null);
    expect(onArrival).not.toHaveBeenCalled();
  });

  it('COV-PLAT-37 tapping a notice opens its post, including the tap that launched the app (BETA-NOTIFY-3)', async () => {
    const n = fakeNotifications({ last: { notification: notice({ post_id: 'launch-1' }) } });
    const { push } = load({ projectId: 'proj-1', n });
    const open = jest.fn();
    const { unmount } = renderHook(() => push.useNotificationTaps(open));
    await flush();
    expect(open).toHaveBeenCalledWith('launch-1');
    n.responses[0]!({ notification: notice({ post_id: 'p-9' }) });
    n.responses[0]!({ notification: notice({ caption: 'no id' }) });
    expect(open.mock.calls).toEqual([['launch-1'], ['p-9']]);
    unmount();
    expect(n.removed).toEqual(['response']);
  });

  it('COV-PLAT-38 with push off, the tap hook listens to nothing', async () => {
    const n = fakeNotifications({ last: { notification: notice({ post_id: 'launch-1' }) } });
    const { push } = load({ projectId: null, n });
    const open = jest.fn();
    renderHook(() => push.useNotificationTaps(open));
    await flush();
    expect(n.getLastNotificationResponseAsync).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});
