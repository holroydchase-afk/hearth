// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-SEARCH (coverage, SPEC-SEARCH / SEARCH-UI-1..8): the parts of SearchScreen search.test.tsx doesn't reach: an
// empty search, nothing found with no words, every kind of result, paging, waiting, errors and trying again, the
// phone's Back from a found post, the year list's time zone, who can see what (both directions) and Easy view.
// SearchScreen is drawn on its own (as the gallery/search route draws it once the family has loaded).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { BackHandler, StyleSheet, Text } from 'react-native';
import { ApiError, type TimelinePost } from '../../api/HearthApi';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { useApp } from '../../state/AppContext';
import { seedPost } from '../../test/seed';
import { expectGrandparentSafe, renderApp, type FixtureUser } from '../../test/renderApp';
import { SearchScreen } from '../SearchScreen';

const slow = { timeout: 5000 };
const { users, circles } = FIXTURE;

function Search({ onClose = () => {} }: { onClose?: () => void }) {
  const app = useApp();
  return app.status === 'ready' && app.space ? <SearchScreen onClose={onClose} /> : null;
}

/** Chase's posts in 2023 and 2024 (Dad's side), Alex's in everyone's group, and one for Mom's side only, from 2019. */
async function family() {
  const be = FakeBackend.withFixture();
  await seedPost(be, { caption: 'Christmas morning', takenAt: '2023-12-25T17:00:00.000Z' });
  await seedPost(be, {
    caption: 'Sparklers at the lake',
    title: 'Fourth of July',
    takenAt: '2024-07-04T16:00:00.000Z',
  });
  await seedPost(be, { author: users.alex.id, caption: 'Pumpkins today', circles: [circles.everyone.id] });
  // Mom's side only: Grandma Jo is not in that group; Nana Ruth is.
  await seedPost(be, {
    author: users.alex.id,
    caption: 'Lake day with Nana',
    takenAt: '2019-06-01T16:00:00.000Z',
    circles: [circles.momSide.id],
  });
  return be;
}

const prefsKV = (user: FixtureUser, easyView: boolean) =>
  memoryKV({
    [`hearth.prefs.v1.${users[user].id}`]: JSON.stringify({ easyView, notify: 'push', look: 'light' }),
  });

async function openSearch(
  be: FakeBackend,
  opts: { user?: FixtureUser; easyView?: boolean; prepare?: (api: ReturnType<FakeBackend['clientFor']>) => void } = {},
) {
  const user = opts.user ?? 'jo';
  const api = be.clientFor(null, { trackAppSession: true });
  opts.prepare?.(api);
  // The year list loads once the screen opens; keep its promise and the time zone it was asked in.
  const zones: Array<string | undefined> = [];
  let years: Promise<unknown> = Promise.resolve();
  const getYears = api.getTimelineYears;
  api.getTimelineYears = (space: string, tz?: string) => {
    zones.push(tz);
    const p = getYears(space, tz);
    years = p.catch(() => {});
    return p;
  };
  const r = await renderApp(<Search />, { be, user, deps: { api }, kv: prefsKV(user, opts.easyView ?? false) });
  expect(await screen.findByRole('header', { name: 'Search photos' }, slow)).toBeTruthy();
  await waitFor(() => expect(zones.length).toBeGreaterThan(0), slow);
  await act(async () => {
    await years;
  });
  return { ...r, api, zones };
}

const typeWords = (words: string) => fireEvent.changeText(screen.getByLabelText('Words to look for'), words);
async function press(name: string) {
  await act(async () => {
    fireEvent.press(await screen.findByRole('button', { name }, slow));
  });
}
async function search(words: string) {
  typeWords(words);
  await press('Search for these words');
}
const fontSize = (words: string) => {
  const t = screen.UNSAFE_getAllByType(Text).find((n) => n.props.children === words)!;
  return Number((StyleSheet.flatten(t.props.style) ?? {}).fontSize);
};

describe('COV-SEARCH SearchScreen coverage', () => {
  it('COV-SEARCH-1 an empty search asks for a word, person or year, asks the server nothing, and OK hides it', async () => {
    const { api } = await openSearch(await family());
    const spy = jest.spyOn(api, 'searchPosts');
    await press('Search for these words');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Type a word, or pick a person or a year.')).toBeTruthy();
    typeWords('   ');
    await press('Search for these words');
    expect(screen.getByText('Type a word, or pick a person or a year.')).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    await press('OK, hide this message');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Type a word, or pick a person or a year.')).toBeNull();
  });

  it("COV-SEARCH-2 typing alone never searches; the keyboard's search key does, with the words trimmed", async () => {
    const { api } = await openSearch(await family());
    const spy = jest.spyOn(api, 'searchPosts');
    typeWords('  christmas  ');
    expect(spy).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent(screen.getByLabelText('Words to look for'), 'submitEditing');
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toEqual(expect.objectContaining({ words: 'christmas', author: null, from: null }));
    expect(await screen.findByText('Christmas morning')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Found 1 photo' })).toBeTruthy();
  });

  it('COV-SEARCH-3 nothing found for trimmed words names them; more than one found says "photos"', async () => {
    await openSearch(await family());
    await search('  piano  ');
    expect(
      await screen.findByText('Nothing found for "piano". Try one word, or pick a person or a year.'),
    ).toBeTruthy();
    expect(screen.queryByText(/^Found/)).toBeNull();
    await search('chase'); // the sender's name is searched too
    expect(await screen.findByText('Found 2 photos')).toBeTruthy();
    expect(screen.getByText('Christmas morning')).toBeTruthy();
    expect(screen.getByText('Sparklers at the lake')).toBeTruthy();
  });

  it('COV-SEARCH-4 a person and a year with nothing found says to widen it; Any year and Anyone widen it', async () => {
    await openSearch(await family());
    await press('Only photos from Alex');
    expect(await screen.findByText('Pumpkins today')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Only photos from Alex' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    await press('Only photos taken in 2023');
    expect(await screen.findByText('Nothing found. Tap Anyone or Any year to see more.')).toBeTruthy();
    expect(screen.queryByText('Pumpkins today')).toBeNull();
    await press('Photos from any year');
    expect(await screen.findByText('Pumpkins today')).toBeTruthy();
    // Nothing left to look for: the results go and the screen asks for a word, person or year again.
    await press('Photos from anyone');
    expect(await screen.findByText('Type a word, or pick a person or a year.')).toBeTruthy();
    expect(screen.queryByText('Pumpkins today')).toBeNull();
    expect(screen.queryByText(/^Found/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Photos from anyone' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
  });

  it('COV-SEARCH-5 words, a person and a year together narrow to what matches all three', async () => {
    await openSearch(await family());
    await press('Only photos taken in 2024');
    expect(await screen.findByText('Sparklers at the lake')).toBeTruthy();
    await press('Only photos from Chase');
    await search('lake');
    expect(await screen.findByText('Found 1 photo')).toBeTruthy();
    expect(screen.getByText('Sparklers at the lake')).toBeTruthy();
    await search('christmas');
    expect(
      await screen.findByText('Nothing found for "christmas". Try one word, or pick a person or a year.'),
    ).toBeTruthy();
  });

  it('COV-SEARCH-6 more than a page found says "so far" and Show more adds the rest, then goes away', async () => {
    const be = FakeBackend.withFixture();
    for (let i = 0; i < 21; i++)
      await seedPost(be, {
        caption: `Birthday ${i + 1}`,
        takenAt: new Date(Date.UTC(2024, 0, 1 + i, 12)).toISOString(),
      });
    const { api } = await openSearch(be);
    const spy = jest.spyOn(api, 'searchPosts');
    await search('birthday');
    expect(await screen.findByText('Found 20 photos so far', {}, slow)).toBeTruthy();
    await press('Show more of what was found');
    expect(await screen.findByText('Found 21 photos', {}, slow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show more of what was found' })).toBeNull();
    // The second page starts after the last post shown, with the same words.
    expect(spy).toHaveBeenCalledTimes(2);
    expect(spy.mock.calls[1]![0]).toEqual(expect.objectContaining({ words: 'birthday', beforeId: expect.any(String) }));
  }, 30000);

  it('COV-SEARCH-7 while it looks, "Searching…" shows and Search is busy; it goes when results come', async () => {
    let finish: (p: TimelinePost[]) => void = () => {};
    const { api } = await openSearch(await family());
    jest.spyOn(api, 'searchPosts').mockImplementationOnce(() => new Promise((res) => (finish = res)));
    await search('christmas');
    expect(screen.getByText('Searching…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Search for these words' }).props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true }),
    );
    await act(async () => finish([]));
    expect(screen.queryByText('Searching…')).toBeNull();
    expect(await screen.findByText(/Nothing found for "christmas"/)).toBeTruthy();
  });

  it('COV-SEARCH-8 no internet says to check Wi-Fi and tap Search again; tapping it again finds the post', async () => {
    const { api } = await openSearch(await family());
    jest.spyOn(api, 'searchPosts').mockRejectedValueOnce(new TypeError('Network request failed'));
    await search('christmas');
    expect(await screen.findByText('No internet right now. Check your Wi-Fi, then tap Search again.')).toBeTruthy();
    expect(screen.queryByText('Christmas morning')).toBeNull();
    expect(screen.getByRole('button', { name: 'Search for these words' }).props.accessibilityState).toEqual(
      expect.objectContaining({ busy: false }),
    );
    await press('Search for these words');
    expect(await screen.findByText('Christmas morning')).toBeTruthy();
    expect(screen.queryByText(/No internet/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it("COV-SEARCH-9 too many words gets plain words, never the server's, and never the invite message", async () => {
    await openSearch(await family());
    await search('one two three four five six seven eight nine');
    expect(await screen.findByText("That's a lot of words. Try one or two, like birthday.")).toBeTruthy();
    expect(screen.queryByText(/8 words at most/)).toBeNull();
    expect(screen.queryByText(/invite/i)).toBeNull();
  });

  it('COV-SEARCH-10 a server error keeps earlier results on screen and shows a message', async () => {
    const { api } = await openSearch(await family());
    await search('christmas');
    expect(await screen.findByText('Christmas morning')).toBeTruthy();
    jest.spyOn(api, 'searchPosts').mockRejectedValueOnce(new ApiError('42501', 'permission denied for table posts'));
    await search('lake');
    expect(await screen.findByText("You can't do that here.")).toBeTruthy();
    expect(screen.queryByText(/permission denied/)).toBeNull();
    expect(screen.getByText('Christmas morning')).toBeTruthy();
  });

  it("COV-SEARCH-11 the phone's Back from a found post returns to the results; on the results it is not used", async () => {
    const handlers: Array<() => boolean> = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => {
      handlers.push(h as () => boolean);
      return { remove: () => void handlers.splice(handlers.indexOf(h as () => boolean), 1) };
    });
    const back = () => {
      let used = false;
      act(() => {
        used = [...handlers].reverse().some((h) => h());
      });
      return used;
    };
    try {
      await openSearch(await family());
      await search('christmas');
      fireEvent.press(await screen.findByRole('button', { name: 'Open this post by Chase, to love it or write back' }));
      expect(await screen.findByRole('button', { name: 'Back to search' })).toBeTruthy();
      expect(back()).toBe(true);
      expect(await screen.findByRole('header', { name: 'Search photos' })).toBeTruthy();
      expect(screen.getByText('Christmas morning')).toBeTruthy(); // the results are still there
      expect(back()).toBe(false); // the stack takes it from here
      // The on-screen "Back to search" does the same.
      fireEvent.press(screen.getByRole('button', { name: 'Open this post by Chase, to love it or write back' }));
      fireEvent.press(await screen.findByRole('button', { name: 'Back to search' }));
      expect(await screen.findByRole('header', { name: 'Search photos' })).toBeTruthy();
      expect(screen.getByText('Christmas morning')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('COV-SEARCH-12 "Back to Gallery" calls onClose', async () => {
    const be = await family();
    const onClose = jest.fn();
    await renderApp(<Search onClose={onClose} />, { be, user: 'jo' });
    fireEvent.press(await screen.findByRole('button', { name: 'Back to Gallery' }, slow));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('COV-SEARCH-13 the year list is asked for in UTC when the phone has no time zone', async () => {
    const Real = Intl.DateTimeFormat;
    const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((...a: unknown[]) => {
      if (a.length === 0) return { resolvedOptions: () => ({ timeZone: '' }) } as never;
      return new Real(...(a as ConstructorParameters<typeof Real>));
    }) as never);
    try {
      const { zones } = await openSearch(await family());
      expect(zones).toEqual(['UTC']);
      expect(screen.getByRole('button', { name: 'Only photos taken in 2023' })).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('COV-SEARCH-14 the year list is asked for in UTC when the phone cannot say its time zone', async () => {
    const Real = Intl.DateTimeFormat;
    const spy = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((...a: unknown[]) => {
      if (a.length === 0) throw new RangeError('no time zone data');
      return new Real(...(a as ConstructorParameters<typeof Real>));
    }) as never);
    try {
      const { zones } = await openSearch(await family());
      expect(zones).toEqual(['UTC']);
      expect(screen.getByRole('button', { name: 'Only photos taken in 2023' })).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('COV-SEARCH-15 if the years cannot load, the screen still works without "Taken in"', async () => {
    await openSearch(await family(), {
      prepare: (api) => {
        api.getTimelineYears = () => Promise.reject(new TypeError('Network request failed'));
      },
    });
    expect(screen.queryByRole('header', { name: 'Taken in' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Photos from any year' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await search('christmas');
    expect(await screen.findByText('Christmas morning')).toBeTruthy();
  });

  it('COV-SEARCH-16 one sender and one year: no "From" and no "Taken in" choices', async () => {
    const be = FakeBackend.withFixture();
    await seedPost(be, { caption: 'Snow day', takenAt: '2024-01-05T16:00:00.000Z' });
    await seedPost(be, { caption: 'Sledding', takenAt: '2024-01-06T16:00:00.000Z' });
    await openSearch(be);
    await waitFor(() => expect(screen.queryByRole('header', { name: 'From' })).toBeNull());
    expect(screen.queryByRole('header', { name: 'Taken in' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Photos from anyone' })).toBeNull();
    await search('snow');
    expect(await screen.findByText('Snow day')).toBeTruthy();
  });

  describe('COV-SEARCH-17 a post for a group is found only by its members', () => {
    it("COV-SEARCH-17a Nana Ruth, in Mom's side, finds it and its year, and no group name shows", async () => {
      await openSearch(await family(), { user: 'ruth' });
      await search('nana');
      expect(await screen.findByText('Lake day with Nana')).toBeTruthy();
      expect(screen.queryByText(/Mom's side/)).toBeNull();
      expect(screen.getByRole('button', { name: 'Only photos taken in 2019' })).toBeTruthy();
      await press('Only photos taken in 2019');
      expect(await screen.findByText('Found 1 photo')).toBeTruthy();
    });

    it("COV-SEARCH-17b Grandma Jo, not in Mom's side, never finds it, by words, person or year", async () => {
      await openSearch(await family(), { user: 'jo' });
      await search('nana');
      expect(
        await screen.findByText('Nothing found for "nana". Try one word, or pick a person or a year.'),
      ).toBeTruthy();
      expect(screen.queryByText('Lake day with Nana')).toBeNull();
      expect(await screen.findByRole('button', { name: 'Only photos taken in 2023' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Only photos taken in 2019' })).toBeNull();
      typeWords('');
      await press('Only photos from Alex'); // Alex's post for everyone, never the Mom's-side one
      expect(await screen.findByText('Pumpkins today')).toBeTruthy();
      expect(screen.getByText('Found 1 photo')).toBeTruthy();
      expect(screen.queryByText('Lake day with Nana')).toBeNull();
    });

    it('COV-SEARCH-17c a sender is offered only to someone who can see what they sent', async () => {
      const make = async () => {
        const be = FakeBackend.withFixture();
        await seedPost(be, { caption: 'Picnic', circles: [circles.everyone.id] });
        await seedPost(be, { author: users.alex.id, caption: 'Only for Mom', circles: [circles.momSide.id] });
        return be;
      };
      // Nana Ruth is in Mom's side: Alex is offered, and picking Alex finds the post.
      await openSearch(await make(), { user: 'ruth' });
      expect(await screen.findByRole('button', { name: 'Only photos from Alex' }, slow)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Only photos from Chase' })).toBeTruthy();
      await press('Only photos from Alex');
      expect(await screen.findByText('Only for Mom')).toBeTruthy();
      screen.unmount();
      // Grandma Jo is not: Alex is never offered (only Chase is left, so there is no "From" at all).
      await openSearch(await make(), { user: 'jo' });
      expect(screen.queryByRole('button', { name: 'Only photos from Alex' })).toBeNull();
      expect(screen.queryByRole('header', { name: 'From' })).toBeNull();
      await search('mom');
      expect(
        await screen.findByText('Nothing found for "mom". Try one word, or pick a person or a year.'),
      ).toBeTruthy();
    });
  });

  it('COV-SEARCH-18 Easy view: bigger words, and every tap target and word stays grandparent-safe', async () => {
    await openSearch(await family(), { easyView: false });
    const intro = 'Search looks at the words people wrote and who sent them. It never looks inside your photos.';
    const standard = fontSize(intro);
    screen.unmount();
    await openSearch(await family(), { easyView: true });
    await search('lake');
    expect(await screen.findByText('Sparklers at the lake')).toBeTruthy();
    expect(fontSize(intro)).toBeGreaterThan(standard);
    expect(fontSize(intro)).toBeGreaterThanOrEqual(17);
    expectGrandparentSafe();
    expect(within(screen.getByRole('button', { name: 'Search for these words' })).getByText('Search')).toBeTruthy();
  });
});
