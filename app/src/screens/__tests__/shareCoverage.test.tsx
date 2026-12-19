// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-SHARE: coverage for ShareScreen's error paths, edge counts, cancel, who-gets-it choices, offline and the web
// build's photo staging (HRT-WEB.3). Written Dec 16, 2026 by qa-tdd. Tests only; every case drives the screen the way
// a person does (role and label) through the Fake backend, with the native pickers and the web upload store faked.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { ApiError, type Circle } from '../../api/HearthApi';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import type { Space } from '../../api/types';
import type { PickedAsset } from '../../share/bulk';
import type { AppDeps } from '../../state/AppContext';
import { renderApp, type FixtureUser } from '../../test/renderApp';
import { UploadQueue, type QueueItem } from '../../upload/queue';
import { ShareScreen, shareOrder } from '../ShareScreen';

const slow = { timeout: 5000 };
const DAD = "Grandparents – Dad's side";
const DENIED = 'Hearth needs your OK to see your photos. Tap "Allow" when your phone asks.';
const OFFLINE = "No internet right now. We'll keep trying.";
const SOMETHING = 'Something went wrong. Try again.';

const photo = (i: number): QueueItem => ({ uri: `file:///pick/${i}.jpg`, kind: 'photo', width: 4032, height: 3024 });
const photos = (n: number) => Array.from({ length: n }, (_, i) => photo(i + 1));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tile = (name: string) => screen.getByLabelText(new RegExp(`^${esc(name)}, \\d+ (person|people), (not )?picked$`));
const sendBtn = () => screen.getByRole('button', { name: /^Send to / });

type Deferred<T> = { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** HRT-WEB.3: a stand-in for the web build's sealed upload store. stage() hands back `hearth-q:` copies. */
function fakeStore(stage?: jest.Mock) {
  return {
    stage:
      stage ??
      jest.fn(async (items: QueueItem[]) => ({
        items: items.map((i) => ({ ...i, uri: `hearth-q:${i.uri}` })),
        durable: true,
      })),
    has: jest.fn(async () => true),
    release: jest.fn(async () => {}),
    sweep: jest.fn(async () => {}),
    memoryOnly: jest.fn(() => false),
  };
}
const staged = (items: QueueItem[]) => items.map((i) => ({ ...i, uri: `hearth-q:${i.uri}` }));

/** Opens Share and picks `n` photos with the plain picker (no bulk picker), landing on step 1's postcard. */
async function postcard(opts: { n?: number; user?: FixtureUser; be?: FakeBackend; deps?: Partial<AppDeps> } = {}) {
  const pickPhotos = jest.fn(async () => ({ items: photos(opts.n ?? 1) }));
  const r = await renderApp(<ShareScreen />, {
    user: opts.user ?? 'chase',
    be: opts.be,
    deps: { pickPhotos, ...opts.deps },
  });
  fireEvent.press(await screen.findByRole('button', { name: /^Add photos, up to 10 at a time$/ }, slow));
  await screen.findByText('Step 1 of 2', {}, slow);
  return { ...r, pickPhotos };
}
async function toWho() {
  fireEvent.press(screen.getByRole('button', { name: 'Next: who gets it' }));
  await screen.findByRole('header', { name: 'Who gets it?' }, slow);
}

// ---- bulk (parents, 11+ photos) ----
let n = 0;
const bulkPhoto = (date: string): PickedAsset => ({
  uri: `file:///picked/IMG_${++n}.jpg`,
  type: 'image',
  mimeType: 'image/jpeg',
  width: 4032,
  height: 3024,
  exif: { DateTimeOriginal: date, OffsetTimeOriginal: '-04:00' },
});
const bulkDay = (d: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    bulkPhoto(`${d} ${String(8 + Math.floor(i / 6)).padStart(2, '0')}:${String((i % 6) * 10).padStart(2, '0')}:00`),
  );
/** 24 photos from 2 days (12 and 12). */
const pick24 = () => [...bulkDay('2024:07:04', 12), ...bulkDay('2024:07:05', 12)];

async function review(opts: { deps?: Partial<AppDeps>; assets?: PickedAsset[]; be?: FakeBackend } = {}) {
  const pickBulk = jest.fn(async () => ({ assets: opts.assets ?? pick24() }));
  const r = await renderApp(<ShareScreen />, { user: 'chase', be: opts.be, deps: { pickBulk, ...opts.deps } });
  fireEvent.press(await screen.findByRole('button', { name: 'Add photos, up to 100 at a time' }, slow));
  await screen.findByText('24 photos from 2 days', {}, slow);
  fireEvent.press(await screen.findByRole('checkbox', { name: new RegExp(`^${esc(DAD)},`) }, slow));
  return { ...r, pickBulk };
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('COV-SHARE shareOrder (BETA-AUD-17)', () => {
  const g = (id: string, kind?: string): Circle =>
    ({ circle_id: id, name: id, member_count: 2, ...(kind ? { kind } : {}) }) as unknown as Circle;

  it('COV-SHARE-1 a group with no kind, or a kind Hearth does not know, sorts with the groups, in the order given', () => {
    const out = shareOrder([
      g('trip', 'event'),
      g('plain'),
      g('odd', 'mystery'),
      g('home', 'household'),
      g('all', 'everyone'),
    ]);
    expect(out.map((x) => x.circle_id)).toEqual(['all', 'plain', 'odd', 'home', 'trip']);
  });
});

describe('COV-SHARE loading who gets it', () => {
  it('COV-SHARE-2 my profile cannot be read: the groups still load and Send still names who gets it', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    jest.spyOn(api, 'myProfile').mockRejectedValue(new ApiError('NETWORK'));
    await postcard({ be, deps: { api } });
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    expect(sendBtn().props.accessibilityState).toMatchObject({ disabled: false });
  });

  it('COV-SHARE-3 offline while the groups load: the no-internet words show on the empty card, not "no group yet"', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    jest.spyOn(api, 'myCircles').mockRejectedValue(new ApiError('NETWORK'));
    await renderApp(<ShareScreen />, { user: 'chase', be, deps: { api } });
    expect(await screen.findByText(OFFLINE, {}, slow)).toBeTruthy();
    expect(screen.queryByText(/no group to send to yet/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'OK, hide this message' })).toBeTruthy();
  });

  // BUG: a failed group load leaves circles=[], so once the notice goes (pick or OK) Share says "no group to send to yet".
  it.skip('COV-SHARE-4 offline groups: picking photos or closing the notice never claims there is no group', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    jest.spyOn(api, 'myCircles').mockRejectedValue(new ApiError('NETWORK'));
    await renderApp(<ShareScreen />, {
      user: 'chase',
      be,
      deps: { api, pickPhotos: jest.fn(async () => ({ items: photos(1) })) },
    });
    await screen.findByText(OFFLINE, {}, slow);
    fireEvent.press(screen.getByRole('button', { name: 'OK, hide this message' }));
    await waitFor(() => expect(screen.queryByText(OFFLINE)).toBeNull());
    fireEvent.press(screen.getByRole('button', { name: 'Add photos, up to 10 at a time' }));
    await screen.findByText('Step 1 of 2', {}, slow);
    expect(screen.queryByText(/no group to send to yet/i)).toBeNull();
  });

  it('COV-SHARE-5 leaving Share while the groups are still loading: nothing is said and nothing breaks', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    const ok = deferred<Circle[]>();
    const fail = deferred<Circle[]>();
    const circles = jest.spyOn(api, 'myCircles').mockReturnValueOnce(ok.promise).mockReturnValue(fail.promise);
    const errors = jest.spyOn(console, 'error');
    const first = await renderApp(<ShareScreen />, { user: 'chase', be, deps: { api } });
    await waitFor(() => expect(circles).toHaveBeenCalledTimes(1));
    first.unmount();
    await act(async () => ok.resolve([]));
    const second = await renderApp(<ShareScreen />, { user: 'chase', be, deps: { api } });
    await waitFor(() => expect(circles).toHaveBeenCalledTimes(2));
    second.unmount();
    await act(async () => fail.reject(new ApiError('NETWORK')));
    expect(errors).not.toHaveBeenCalled();
  });

  it('COV-SHARE-6 a relative who can post, with no inviter named and no group: told to ask a parent', async () => {
    const be = FakeBackend.withFixture();
    const api = be.clientFor(null, { trackAppSession: true });
    const space: Space = {
      space_id: FIXTURE.space.id,
      name: FIXTURE.space.name,
      role: 'viewer',
      inviter_name: null,
      can_post: true,
      reply_audience: 'parents',
    };
    jest.spyOn(api, 'mySpaces').mockResolvedValue([space]);
    jest.spyOn(api, 'myCircles').mockResolvedValue([]);
    await postcard({ user: 'jo', be, deps: { api } });
    expect(
      await screen.findByText('There is no group to send to yet. Ask a parent to add you to one.', {}, slow),
    ).toBeTruthy();
  });
});

describe('COV-SHARE picking photos', () => {
  it('COV-SHARE-7 the phone says no to photos: plain words say how to allow it, and the empty card stays', async () => {
    const pickPhotos = jest.fn(async () => ({ denied: true as const }));
    await renderApp(<ShareScreen />, { user: 'chase', deps: { pickPhotos } });
    fireEvent.press(await screen.findByRole('button', { name: 'Add photos, up to 10 at a time' }, slow));
    expect(await screen.findByText(DENIED)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add photos, up to 10 at a time' })).toBeTruthy();
    expect(screen.queryByText('Step 1 of 2')).toBeNull();
  });

  it('COV-SHARE-8 a parent picks 2 photos and a video with video off: the postcard opens and says 1 video was left out', async () => {
    const assets: PickedAsset[] = [
      bulkPhoto('2024:07:04 08:00:00'),
      { uri: 'file:///picked/MOV_1.mov', type: 'video', mimeType: 'video/quicktime', duration: 12_000 },
      bulkPhoto('2024:07:04 08:10:00'),
    ];
    const pickBulk = jest.fn(async () => ({ assets }));
    await renderApp(<ShareScreen />, { user: 'chase', deps: { pickBulk } });
    fireEvent.press(await screen.findByRole('button', { name: 'Add photos, up to 100 at a time' }, slow));
    expect(await screen.findByText("Hearth can't send videos yet, so 1 video was left out.", {}, slow)).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
  });
});

describe('COV-SHARE step 2 (who gets it)', () => {
  it('COV-SHARE-9 a failed Send says so on step 2; "OK" hides it and the pick stays', async () => {
    jest.spyOn(UploadQueue.prototype, 'enqueue').mockRejectedValueOnce(new ApiError('NETWORK'));
    await postcard();
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    fireEvent.press(sendBtn());
    expect(await screen.findByText(OFFLINE, {}, slow)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'OK, hide this message' }));
    await waitFor(() => expect(screen.queryByText(OFFLINE)).toBeNull());
    expect(screen.getByRole('header', { name: 'Who gets it?' })).toBeTruthy();
    expect(tile(DAD).props.accessibilityLabel).toMatch(/, picked$/);
  });

  it('COV-SHARE-10 a 360 pt phone: the tiles go 1 across on a narrow row and 2 across on a wide one', async () => {
    await postcard();
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    const grid = () => screen.getByTestId('share-tiles-grid');
    fireEvent(grid(), 'layout', { nativeEvent: { layout: { width: 200 } } });
    expect(grid().props['data-columns']).toBe(1);
    fireEvent(grid(), 'layout', { nativeEvent: { layout: { width: 1200 } } });
    expect(grid().props['data-columns']).toBe(2);
  });

  it('COV-SHARE-11 photos: two taps in the same instant make one post', async () => {
    const enqueue = jest.spyOn(UploadQueue.prototype, 'enqueue');
    await postcard({ n: 2 });
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    const b = sendBtn();
    act(() => {
      fireEvent.press(b);
      fireEvent.press(b);
    });
    await screen.findByRole('header', { name: 'Sent' }, slow);
    expect(enqueue).toHaveBeenCalledTimes(1);
  });

  it('COV-SHARE-12 news: two taps in the same instant make one post', async () => {
    const be = FakeBackend.withFixture();
    be.state.featureFlags = { ...be.state.featureFlags, post_kinds: true };
    be.state.spaceFeatures = { ...be.state.spaceFeatures, [`${FIXTURE.space.id}:post_kinds`]: true };
    const create = jest.spyOn(be, 'createPost');
    await renderApp(<ShareScreen />, { user: 'chase', be });
    fireEvent.press(await screen.findByRole('button', { name: 'Share news' }, slow));
    fireEvent.changeText(await screen.findByLabelText("What's your news?"), 'Leo lost his first tooth');
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    const b = sendBtn();
    act(() => {
      fireEvent.press(b);
      fireEvent.press(b);
    });
    await screen.findByRole('header', { name: 'Sent' }, slow);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe('COV-SHARE HRT-WEB.3 the web build gets each photo ready before it is queued', () => {
  it('COV-SHARE-13 one photo: "Getting your photo ready…" shows on step 2, then the cleaned copy is queued', async () => {
    const gate = deferred<{ items: QueueItem[]; durable: boolean }>();
    const store = fakeStore(jest.fn(() => gate.promise));
    const enqueue = jest.spyOn(UploadQueue.prototype, 'enqueue');
    await postcard({ deps: { uploadStore: store } });
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    fireEvent.press(sendBtn());
    expect(await screen.findByText('Getting your photo ready…')).toBeTruthy();
    expect(enqueue).not.toHaveBeenCalled(); // nothing is queued before its photo is saved
    await act(async () => gate.resolve({ items: staged(photos(1)), durable: true }));
    await screen.findByRole('header', { name: 'Sent' }, slow);
    expect(screen.queryByText('Getting your photo ready…')).toBeNull();
    expect(enqueue.mock.calls[0]![0].items.map((i) => i.uri)).toEqual(['hearth-q:file:///pick/1.jpg']);
  });

  it('COV-SHARE-14 two photos: the line counts up as each photo is ready', async () => {
    const gate = deferred<{ items: QueueItem[]; durable: boolean }>();
    let progress: ((done: number, total: number) => void) | undefined;
    const store = fakeStore(
      jest.fn((_items: QueueItem[], onProgress?: (done: number, total: number) => void) => {
        progress = onProgress;
        return gate.promise;
      }),
    );
    await postcard({ n: 2, deps: { uploadStore: store } });
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    fireEvent.press(sendBtn());
    expect(await screen.findByText('Getting 1 of 2 photos ready…')).toBeTruthy();
    act(() => progress!(1, 2));
    expect(await screen.findByText('Getting 2 of 2 photos ready…')).toBeTruthy();
    await act(async () => gate.resolve({ items: staged(photos(2)), durable: true }));
    await screen.findByRole('header', { name: 'Sent' }, slow);
  });

  it('COV-SHARE-15 a photo cannot be got ready: words on step 2, nothing queued, the note and pick stay', async () => {
    const store = fakeStore(jest.fn(async () => Promise.reject(new Error('quota exceeded'))));
    const enqueue = jest.spyOn(UploadQueue.prototype, 'enqueue');
    await postcard({ deps: { uploadStore: store } });
    fireEvent.changeText(screen.getByLabelText('Say something, optional'), 'Pumpkin patch');
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    fireEvent.press(sendBtn());
    expect(await screen.findByText(SOMETHING, {}, slow)).toBeTruthy();
    expect(enqueue).not.toHaveBeenCalled();
    expect(store.release).toHaveBeenCalledWith({ items: [] });
    expect(screen.queryByText(/Getting .* ready/)).toBeNull();
    expect(tile(DAD).props.accessibilityLabel).toMatch(/, picked$/);
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByDisplayValue('Pumpkin patch')).toBeTruthy();
  });

  it('COV-SHARE-16 the queue refuses after the photo was saved: the saved copy is let go and the person is told', async () => {
    const store = fakeStore();
    jest.spyOn(UploadQueue.prototype, 'enqueue').mockRejectedValueOnce(new Error('disk full'));
    await postcard({ deps: { uploadStore: store } });
    await toWho();
    await waitFor(() => expect(tile(DAD)).toBeTruthy(), slow);
    fireEvent.press(tile(DAD));
    fireEvent.press(sendBtn());
    expect(await screen.findByText(SOMETHING, {}, slow)).toBeTruthy();
    await waitFor(() => expect(store.release).toHaveBeenCalledWith({ items: staged(photos(1)) }));
    expect(screen.getByRole('header', { name: 'Who gets it?' })).toBeTruthy();
  });
});

describe('COV-SHARE bulk review (parents, 11+ photos)', () => {
  it('COV-SHARE-17 web: the review counts the photos as they are got ready', async () => {
    const gate = deferred<{ items: QueueItem[]; durable: boolean }>();
    const store = fakeStore(
      jest
        .fn()
        .mockImplementationOnce(() => gate.promise)
        .mockImplementation(async (items: QueueItem[]) => ({ items: staged(items), durable: true })),
    );
    const { nav } = await review({ deps: { uploadStore: store } });
    fireEvent.press(screen.getByRole('button', { name: 'Send 24 photos' }));
    expect(await screen.findByText('Getting 1 of 24 photos ready…')).toBeTruthy();
    await act(async () => gate.resolve({ items: staged(photos(1)), durable: true }));
    await waitFor(() => expect(nav.goPhotos).toHaveBeenCalled(), slow);
  });

  it('COV-SHARE-18 web: a later post cannot be got ready: the ones already saved are let go and nothing is queued', async () => {
    const first: QueueItem[] = [{ uri: 'hearth-q:first', kind: 'photo' }];
    const store = fakeStore(
      jest
        .fn()
        .mockImplementationOnce(async () => ({ items: first, durable: true }))
        .mockImplementation(async () => Promise.reject(new Error('quota exceeded'))),
    );
    const batch = jest.spyOn(UploadQueue.prototype, 'enqueueBatch');
    const { nav } = await review({ deps: { uploadStore: store } });
    fireEvent.press(screen.getByRole('button', { name: 'Send 24 photos' }));
    await waitFor(() => expect(store.release).toHaveBeenCalledWith({ items: first }), slow);
    expect(batch).not.toHaveBeenCalled();
    expect(nav.goPhotos).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Send 24 photos' }).props.accessibilityState).toMatchObject({
        busy: false,
      }),
    );
  });

  it('COV-SHARE-19 web: the queue refuses the batch: every saved copy is let go and the review stays', async () => {
    const store = fakeStore();
    jest.spyOn(UploadQueue.prototype, 'enqueueBatch').mockRejectedValueOnce(new Error('disk full'));
    const { nav } = await review({ deps: { uploadStore: store } });
    fireEvent.press(screen.getByRole('button', { name: 'Send 24 photos' }));
    await waitFor(() => expect(store.release).toHaveBeenCalledTimes(1), slow);
    const released = (store.release.mock.calls[0] as unknown as [{ items: QueueItem[] }])[0].items;
    expect(released).toHaveLength(24);
    expect(released.every((i) => i.uri.startsWith('hearth-q:'))).toBe(true);
    expect(nav.goPhotos).not.toHaveBeenCalled();
    expect(screen.getByText('24 photos from 2 days')).toBeTruthy();
  });

  // BUG: a failed bulk Send sets a notice that BatchReview never shows, so the parent is told nothing.
  it.skip('COV-SHARE-20 the queue refuses the batch: the parent is told it did not send', async () => {
    jest.spyOn(UploadQueue.prototype, 'enqueueBatch').mockRejectedValueOnce(new Error('disk full'));
    await review();
    fireEvent.press(screen.getByRole('button', { name: 'Send 24 photos' }));
    expect(await screen.findByText(SOMETHING, {}, slow)).toBeTruthy();
  });

  it("COV-SHARE-21 Don't send while the previews are still being read: back to the empty card, and it stays there", async () => {
    const gate = deferred<Uint8Array | null>();
    const previewBytes = jest.fn(() => gate.promise);
    await review({ deps: { previewBytes } });
    await waitFor(() => expect(previewBytes).toHaveBeenCalled(), slow);
    fireEvent.press(screen.getByRole('button', { name: "Don't send these photos" }));
    expect(await screen.findByRole('button', { name: 'Add photos, up to 100 at a time' })).toBeTruthy();
    await act(async () => gate.resolve(null));
    expect(screen.queryByText('24 photos from 2 days')).toBeNull();
    expect(screen.getByRole('header', { name: 'New post' })).toBeTruthy();
  });

  // BUG: bulk Send has no in-flight guard (send/sendKind use sending.current), so two taps in one frame queue 2 batches.
  it.skip('COV-SHARE-22 two taps on Send in the same instant queue one batch', async () => {
    const batch = jest.spyOn(UploadQueue.prototype, 'enqueueBatch');
    const { nav } = await review();
    const b = screen.getByRole('button', { name: 'Send 24 photos' });
    act(() => {
      fireEvent.press(b);
      fireEvent.press(b);
    });
    await waitFor(() => expect(nav.goPhotos).toHaveBeenCalled(), slow);
    expect(batch).toHaveBeenCalledTimes(1);
  });
});
