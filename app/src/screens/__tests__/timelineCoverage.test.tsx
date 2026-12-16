// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-TIME (coverage for TimelineScreen, "Photos by date"): loading words, opening a post and coming back (the
// on-screen button and the phone's Back), "Show older photos" paging (busy, end of list, a failed page said in a
// notice that hides), the newest-first button when opened at a month, the year list's loading / empty / Go back,
// a card's "Show all", title and "Shared" date, privacy both ways (a member sees it, a non-member doesn't), and
// Easy view on (dark) and off. Found by role and accessible label.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { BackHandler, FlatList, Image, ScrollView } from 'react-native';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import type { TimelineYear } from '../../api/HearthApi';
import { memoryKV } from '../../platform/kv';
import { useApp } from '../../state/AppContext';
import { ByDate } from '../../test/galleryEntry';
import { expectGrandparentSafe, renderApp, screenWords } from '../../test/renderApp';
import { seedPost } from '../../test/seed';
import { apiFor, offline } from '../../test/states';
import { TimelineScreen } from '../TimelineScreen';

const slow = { timeout: 5000 };

function AtMonth({ startAt }: { startAt: string }) {
  return useApp().status === 'ready' ? <TimelineScreen startAt={startAt} onClose={() => {}} /> : null;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Twenty-one posts taken a day apart (the screen asks for 20 at a time), newest "Day 21", oldest "Day 1". */
async function twentyOne() {
  const be = FakeBackend.withFixture();
  for (let i = 1; i <= 21; i++) {
    const day = String(i).padStart(2, '0');
    await seedPost(be, { caption: `Day ${i}`, takenAt: `2024-03-${day}T16:00:00.000Z`, photos: 1 });
  }
  return be;
}

/** Scrolls the photos to the bottom the way a phone does (a tall screen, then a scroll), so the list draws its last rows. */
function scrollToBottom() {
  const list = screen.UNSAFE_getByType(FlatList).findByType(ScrollView);
  fireEvent(list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 20000 } } });
  fireEvent(list, 'contentSizeChange', 360, 20000);
  fireEvent.scroll(list, {
    nativeEvent: {
      contentOffset: { x: 0, y: 0 },
      contentSize: { height: 20000, width: 360 },
      layoutMeasurement: { height: 20000, width: 360 },
    },
  });
}

/** Collects the phone's Back handlers so a test can press Back. */
function phoneBack() {
  const handlers: (() => boolean)[] = [];
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => {
    handlers.push(h as () => boolean);
    return {
      remove: () => {
        handlers.splice(handlers.indexOf(h as () => boolean), 1);
      },
    };
  });
  const press = () => {
    let used = false;
    act(() => {
      used = [...handlers].reverse().some((h) => h());
    });
    return used;
  };
  return { press, restore: () => spy.mockRestore() };
}

describe('COV-TIME loading and opening a post', () => {
  it('COV-TIME-1 while the first page loads, "Loading the photos…" shows (not the empty words); then the photos', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Fourth of July', takenAt: '2024-07-04T16:00:00.000Z' });
    const api = apiFor(be, 'jo');
    const real = api.getTimeline.bind(api);
    const gate = deferred<void>();
    jest.spyOn(api, 'getTimeline').mockImplementationOnce(async (a) => {
      await gate.promise;
      return real(a);
    });
    await renderApp(<ByDate />, { be, user: 'jo', deps: { api } });
    expect(await screen.findByText('Loading the photos…')).toBeTruthy();
    expect(screen.queryByText('No photos yet')).toBeNull();
    await act(async () => gate.resolve());
    expect(await screen.findByText('Fourth of July')).toBeTruthy();
    expect(screen.queryByText('Loading the photos…')).toBeNull();
  });

  it('COV-TIME-2 "Open this post" shows the whole post; "Back to the photos by date" comes back to the list', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Fourth of July', takenAt: '2024-07-04T16:00:00.000Z' });
    await renderApp(<ByDate />, { be, user: 'jo' });
    fireEvent.press(
      await screen.findByRole('button', { name: 'Open this post by Chase, to love it or write back' }, slow),
    );
    expect(await screen.findByRole('button', { name: 'Back to the photos by date' })).toBeTruthy();
    expect(screen.getByText('Fourth of July')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Photos by date' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Back to the photos by date' }));
    expect(await screen.findByRole('header', { name: 'Photos by date' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open this post by Chase, to love it or write back' })).toBeTruthy();
  });

  it("COV-TIME-3 the phone's Back from an open post goes to the photos, not out of Hearth", async () => {
    const back = phoneBack();
    try {
      const be = FakeBackend.withFixture();
      await seedPost(be, { caption: 'Fourth of July', takenAt: '2024-07-04T16:00:00.000Z' });
      const onClose = jest.fn();
      await renderApp(<TimelineAt onClose={onClose} />, { be, user: 'jo' });
      fireEvent.press(
        await screen.findByRole('button', { name: 'Open this post by Chase, to love it or write back' }, slow),
      );
      await screen.findByRole('button', { name: 'Back to the photos by date' });
      expect(back.press()).toBe(true);
      expect(await screen.findByRole('header', { name: 'Photos by date' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Back to the photos by date' })).toBeNull();
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      back.restore();
    }
  });
});

function TimelineAt({ onClose }: { onClose: () => void }) {
  return useApp().status === 'ready' ? <TimelineScreen startAt={null} onClose={onClose} /> : null;
}

describe('COV-TIME paging ("Show older photos")', () => {
  it('COV-TIME-4 twenty-one photos: the first twenty, then "Show older photos" (busy while it loads) adds the last; the button goes', async () => {
    const be = await twentyOne();
    const api = apiFor(be, 'jo');
    const real = api.getTimeline.bind(api);
    const gate = deferred<void>();
    const spy = jest.spyOn(api, 'getTimeline');
    spy.mockImplementationOnce(real).mockImplementationOnce(async (a) => {
      await gate.promise;
      return real(a);
    });
    await renderApp(<ByDate />, { be, user: 'jo', deps: { api } });
    expect(await screen.findByText('Day 21', {}, slow)).toBeTruthy();
    scrollToBottom();
    expect(await screen.findByText('Day 2')).toBeTruthy();
    expect(screen.queryByText('Day 1')).toBeNull();
    const more = screen.getByRole('button', { name: 'Show older photos' });
    await act(async () => {
      fireEvent.press(more);
    });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Show older photos' }).props.accessibilityState).toMatchObject({
        busy: true,
      }),
    );
    await act(async () => gate.resolve());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older photos' })).toBeNull(), slow);
    scrollToBottom();
    expect(await screen.findByText('Day 1')).toBeTruthy();
    expect(spy).toHaveBeenCalledTimes(2);
    // the second page starts after the last post shown (keyset), not over again
    expect(spy.mock.calls[1]![0]).toMatchObject({ beforeAt: '2024-03-02T16:00:00.000Z' });
  });

  it('COV-TIME-5 scrolling to the end loads the older photos too', async () => {
    const be = await twentyOne();
    await renderApp(<ByDate />, { be, user: 'jo' });
    await screen.findByText('Day 21', {}, slow);
    scrollToBottom();
    expect(await screen.findByText('Day 2')).toBeTruthy();
    // the list reaching its end (RN's onEndReached; jest has no cell layout to scroll past): the older page loads
    // with no button pressed
    await act(async () => {
      screen.UNSAFE_getByType(FlatList).props.onEndReached?.({ distanceFromEnd: 0 });
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older photos' })).toBeNull(), slow);
    scrollToBottom();
    expect(await screen.findByText('Day 1')).toBeTruthy();
  });

  it('COV-TIME-6 an older page that fails says so in a notice (photos stay); "OK, hide this message" hides it', async () => {
    const be = await twentyOne();
    const api = apiFor(be, 'jo');
    const real = api.getTimeline.bind(api);
    jest.spyOn(api, 'getTimeline').mockImplementationOnce(real).mockRejectedValueOnce(offline());
    await renderApp(<ByDate />, { be, user: 'jo', deps: { api } });
    await screen.findByText('Day 21', {}, slow);
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Show older photos' }));
    });
    const alert = await screen.findByRole('alert');
    expect(within(alert).queryAllByText(/\S/).length).toBeGreaterThan(0);
    expect(screen.getByText('Day 21')).toBeTruthy(); // the photos already shown stay
    expect(screen.getByRole('button', { name: 'Show older photos' })).toBeTruthy(); // and the way on stays
    fireEvent.press(screen.getByRole('button', { name: 'OK, hide this message' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByText('Day 21')).toBeTruthy();
  });
  it("COV-TIME-18 an older photo that isn't on Feed's first page still opens as the whole post, and Back returns", async () => {
    const be = await twentyOne();
    await renderApp(<ByDate />, { be, user: 'jo' });
    await screen.findByText('Day 21', {}, slow);
    scrollToBottom();
    expect(await screen.findByText('Day 2')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Show older photos' }));
    });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Show older photos' })).toBeNull(), slow);
    scrollToBottom();
    const card = await screen.findByText('Day 1');
    const opens = screen.getAllByRole('button', { name: 'Open this post by Chase, to love it or write back' });
    fireEvent.press(opens[opens.length - 1]!);
    expect(await screen.findByRole('button', { name: 'Back to the photos by date' })).toBeTruthy();
    expect(screen.getByText('Day 1')).toBeTruthy();
    expect(screen.queryByText('Day 21')).toBeNull();
    expect(card).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Back to the photos by date' }));
    expect(await screen.findByRole('header', { name: 'Photos by date' })).toBeTruthy();
  });
});

describe('COV-TIME opened at a month', () => {
  it('COV-TIME-7 opened at a month with photos, the top "Show the newest first" button reopens at the newest', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Fourth of July', takenAt: '2024-07-04T16:00:00.000Z' });
    await seedPost(be, { caption: 'Pumpkins today' });
    await renderApp(<AtMonth startAt="2024-08-01T00:00:00.000Z" />, { be, user: 'jo' });
    expect(await screen.findByText('Fourth of July', {}, slow)).toBeTruthy();
    expect(screen.queryByText('Pumpkins today')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Show the newest first, photos by date' }));
    expect(await screen.findByText('Pumpkins today')).toBeTruthy();
    expect(screen.getByText('Fourth of July')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show the newest first, photos by date' })).toBeNull();
  });
});

describe('COV-TIME "Pick a year"', () => {
  it('COV-TIME-8 while the years load, "Loading the years…"; then the years', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Christmas 2023', takenAt: '2023-12-25T17:00:00.000Z' });
    const api = apiFor(be, 'jo');
    const real = api.getTimelineYears.bind(api);
    const gate = deferred<void>();
    jest.spyOn(api, 'getTimelineYears').mockImplementationOnce(async (s, tz): Promise<TimelineYear[]> => {
      await gate.promise;
      return real(s, tz);
    });
    await renderApp(<ByDate />, { be, user: 'jo', deps: { api } });
    fireEvent.press(await screen.findByRole('button', { name: 'Pick a year' }, slow));
    expect(await screen.findByText('Loading the years…')).toBeTruthy();
    expect(screen.queryByText('No photos yet.')).toBeNull();
    await act(async () => gate.resolve());
    expect(await screen.findByRole('button', { name: '2023 · 1 photo, see them' })).toBeTruthy();
    expect(screen.queryByText('Loading the years…')).toBeNull();
  });

  it('COV-TIME-9 with no photos at all, the year list says "No photos yet."; "Go back to the photos" returns', async () => {
    await renderApp(<ByDate />, { user: 'jo' });
    await screen.findByText('No photos yet', {}, slow);
    fireEvent.press(screen.getByRole('button', { name: 'Pick a year' }));
    expect(await screen.findByRole('header', { name: 'Which year?' })).toBeTruthy();
    expect(await screen.findByText('No photos yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Pick a year' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Go back to the photos' }));
    expect(await screen.findByRole('button', { name: 'Pick a year' })).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Which year?' })).toBeNull();
  });
});

describe('COV-TIME a card', () => {
  it('COV-TIME-10 six photos: four show with "Show all 6 photos", which shows all six; the title is a header', async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be, {
      caption: 'Beach week',
      title: 'Myrtle Beach',
      takenAt: '2024-06-10T16:00:00.000Z',
      photos: 6,
    });
    await renderApp(<ByDate />, { be, user: 'jo' });
    const card = await screen.findByTestId(`timeline-${id}`, {}, slow);
    expect(within(card).getByRole('header', { name: 'Myrtle Beach' })).toBeTruthy();
    expect(within(card).getByText('Beach week')).toBeTruthy();
    const pictures = () => within(screen.getByTestId(`timeline-${id}`)).UNSAFE_queryAllByType(Image).length;
    await waitFor(() => expect(pictures()).toBe(4));
    fireEvent.press(within(card).getByRole('button', { name: 'Show all 6 photos' }));
    await waitFor(() => expect(pictures()).toBe(6));
    expect(screen.queryByRole('button', { name: 'Show all 6 photos' })).toBeNull();
  });

  it('COV-TIME-11 four photos: all four show and there is no "Show all"; no title, no title header', async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be, { caption: 'Four of us', takenAt: '2024-06-10T16:00:00.000Z', photos: 4 });
    await renderApp(<ByDate />, { be, user: 'jo' });
    const card = await screen.findByTestId(`timeline-${id}`, {}, slow);
    await waitFor(() => expect(within(card).UNSAFE_queryAllByType(Image).length).toBe(4));
    expect(within(card).queryByRole('button', { name: /^Show all/ })).toBeNull();
    expect(within(card).queryAllByRole('header')).toHaveLength(0);
  });

  it('COV-TIME-12 a post with no date taken reads "Shared <date>", not "Taken"', async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be, { caption: 'Pumpkins today', takenAt: null });
    await renderApp(<ByDate />, { be, user: 'jo' });
    const card = await screen.findByTestId(`timeline-${id}`, {}, slow);
    expect(within(card).getByText(/^Shared /)).toBeTruthy();
    expect(within(card).queryByText(/^Taken /)).toBeNull();
  });
  it('COV-TIME-19 a post with no words and a photo with no size still shows the photo (a 4:3 box), and no empty caption', async () => {
    const be = FakeBackend.withFixture();
    const { id } = await seedPost(be, { caption: '', takenAt: '2024-06-10T16:00:00.000Z', sizes: [[0, 0]] });
    await renderApp(<ByDate />, { be, user: 'jo' });
    const card = await screen.findByTestId(`timeline-${id}`, {}, slow);
    await waitFor(() => expect(within(card).UNSAFE_queryAllByType(Image).length).toBe(1));
    const words = within(card)
      .queryAllByText(/.*/)
      .map((t) => String(t.props.children));
    expect(words).toEqual(['Chase', expect.stringMatching(/^Taken /), 'Open this post']);
    expect(
      within(card).getByRole('button', { name: 'Open this post by Chase, to love it or write back' }),
    ).toBeTruthy();
  });
});

describe('COV-TIME privacy: only what was shared with you', () => {
  async function momSideOnly() {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: "Dad's side picnic", takenAt: '2024-05-01T16:00:00.000Z' });
    await seedPost(be, {
      caption: 'Mom side only',
      takenAt: '2021-05-01T16:00:00.000Z',
      circles: [FIXTURE.circles.momSide.id],
    });
    return be;
  }

  it("COV-TIME-13 a member of Mom's side (Nana Ruth) sees the post on the timeline and its year in Pick a year", async () => {
    await renderApp(<ByDate />, { be: await momSideOnly(), user: 'ruth' });
    expect(await screen.findByText('Mom side only', {}, slow)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Pick a year' }));
    expect(await screen.findByRole('button', { name: '2021 · 1 photo, see them' })).toBeTruthy();
  });

  it("COV-TIME-14 a non-member (Grandma Jo) never sees it: not on the timeline, not its year, not when opening that year's month", async () => {
    const be = await momSideOnly();
    await renderApp(<ByDate />, { be, user: 'jo' });
    expect(await screen.findByText("Dad's side picnic", {}, slow)).toBeTruthy();
    expect(screen.queryByText('Mom side only')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Pick a year' }));
    expect(await screen.findByRole('button', { name: '2024 · 1 photo, see them' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^2021 · / })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: '2024 · 1 photo, see them' }));
    await screen.findByText("Dad's side picnic");
    expect(screenWords()).not.toMatch(/Mom side only/);
  });

  it('COV-TIME-15 opened at the month of the hidden post, a non-member gets "No photos before that month.", not the post', async () => {
    const be = await momSideOnly();
    await renderApp(<AtMonth startAt="2021-06-01T00:00:00.000Z" />, { be, user: 'jo' });
    expect(await screen.findByText('No photos before that month.', {}, slow)).toBeTruthy();
    expect(screen.queryByText('Mom side only')).toBeNull();
  });
});

describe('COV-TIME Easy view', () => {
  async function family() {
    const be = FakeBackend.withFixture();
    await seedPost(be, {
      caption: 'Beach week',
      title: 'Myrtle Beach',
      takenAt: '2024-06-10T16:00:00.000Z',
      photos: 6,
    });
    await seedPost(be, { caption: 'Pumpkins today' });
    return be;
  }

  it('COV-TIME-16 Easy view on, dark: the list, Show all, an open post and the year list are grandparent-safe', async () => {
    const kv = memoryKV({
      [`hearth.prefs.v1.${FIXTURE.users.jo.id}`]: JSON.stringify({ easyView: true, look: 'dark' }),
    });
    await renderApp(<ByDate />, { be: await family(), user: 'jo', kv });
    await screen.findByText('Beach week', {}, slow);
    expectGrandparentSafe();
    fireEvent.press(screen.getByRole('button', { name: 'Show all 6 photos' }));
    expectGrandparentSafe();
    fireEvent.press(screen.getAllByRole('button', { name: 'Open this post by Chase, to love it or write back' })[0]!);
    await screen.findByRole('button', { name: 'Back to the photos by date' });
    expectGrandparentSafe();
    fireEvent.press(screen.getByRole('button', { name: 'Back to the photos by date' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Pick a year' }));
    await screen.findByRole('button', { name: /^2024 · / });
    expectGrandparentSafe();
  });

  it('COV-TIME-17 Easy view off (a parent): the same screens keep labels, 48 pt targets and the type floor', async () => {
    const kv = memoryKV({ [`hearth.prefs.v1.${FIXTURE.users.chase.id}`]: JSON.stringify({ easyView: false }) });
    await renderApp(<ByDate />, { be: await family(), user: 'chase', kv });
    await screen.findByText('Beach week', {}, slow);
    expectGrandparentSafe();
    fireEvent.press(screen.getAllByRole('button', { name: 'Open this post by Chase, to love it or write back' })[0]!);
    await screen.findByRole('button', { name: 'Back to the photos by date' });
    expectGrandparentSafe();
  });
});
