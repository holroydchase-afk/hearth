// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BETA-TIME-1..4 on screen: Photos stays newest-shared-first, old photos go in an
// "Added from earlier" card, "Show by date" opens the timeline, "Jump to year" lists years.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import React from 'react';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import { seedPost } from '../../test/seed';
import { expectGrandparentSafe, renderApp, screenWords } from '../../test/renderApp';
import { FeedScreen, GalleryScreen } from '../../test/redesignScreens';
// RD-47 (DEC-65, Nov 17): By date left Gallery's top bar; the timeline is opened directly (or from Feed's Older photos).
import { ByDate } from '../../test/galleryEntry';
// RD-18 (redesign 1c): Gallery is the photo grid, so the post list and BETA-TIME-1's "Older photos" card are on Feed
// (RD-17: nothing on the list is lost). Where old photos added today sit in Gallery's grid is open (staff-pm).

/** A bulk import of old photos (Jul 2024, Dec 2023) plus one new post, all shared today. */
async function family() {
  const be = FakeBackend.withFixture();
  await seedPost(be, { caption: 'Christmas 2023', takenAt: '2023-12-25T17:00:00.000Z', photos: 2 });
  await seedPost(be, { caption: 'Fourth of July', takenAt: '2024-07-04T16:00:00.000Z', photos: 3 });
  await seedPost(be, { caption: 'Pumpkins today', photos: 1 });
  return be;
}

describe('BETA-TIME-1 Photos with old photos added', () => {
  it('BETA-TIME-1 RD-17 on Feed, new posts stay on top; old ones go in one "Older photos" card that names the months', async () => {
    await renderApp(<FeedScreen />, { be: await family(), user: 'jo' });
    expect(await screen.findByText('Pumpkins today')).toBeTruthy();
    const card = screen.getByTestId('earlier-card-' + FIXTURE.users.chase.id);
    expect(within(card).getByRole('header', { name: 'Older photos' })).toBeTruthy();
    expect(within(card).getByText('Chase added 5 older photos from December 2023 to July 2024.')).toBeTruthy();
    expect(within(card).getByRole('button', { name: "See them: Chase's older photos by date" })).toBeTruthy();
    // the old posts themselves don't take over the list
    expect(screen.queryByText('Fourth of July')).toBeNull();
    expect(screen.queryByText('Christmas 2023')).toBeNull();
  });

  it('BETA-TIME-1/2 RD-17 "See them" on Feed opens the timeline at that month', async () => {
    await renderApp(<FeedScreen />, { be: await family(), user: 'jo' });
    fireEvent.press(await screen.findByRole('button', { name: "See them: Chase's older photos by date" }));
    expect(await screen.findByRole('header', { name: 'July 2024' })).toBeTruthy();
    expect(screen.getByText('Fourth of July')).toBeTruthy();
    expect(screen.queryByText('Pumpkins today')).toBeNull(); // newer than the month it opened at
    expect(screen.getByRole('button', { name: 'Show the newest first, photos by date' })).toBeTruthy();
  });
});

describe('BETA-TIME-2 timeline ("Show by date")', () => {
  it('BETA-TIME-2 a labeled button opens the timeline: newest taken first, with month and year headers', async () => {
    await renderApp(<ByDate />, { be: await family(), user: 'jo' });
    expect(await screen.findByRole('header', { name: 'Photos by date' })).toBeTruthy();
    await screen.findByText('Christmas 2023');
    const headers = screen.getAllByRole('header').map((h) => h.props.accessibilityLabel ?? h.props.children);
    const months = headers.filter((h) =>
      /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{4}$/.test(String(h)),
    );
    expect(months.slice(1)).toEqual(['July 2024', 'December 2023']);
    const words = screenWords();
    expect(words.indexOf('Pumpkins today')).toBeLessThan(words.indexOf('Fourth of July'));
    expect(words.indexOf('Fourth of July')).toBeLessThan(words.indexOf('Christmas 2023'));
    expect(screen.getByText(/Taken .*Jul 4/)).toBeTruthy();
  });

  // Updated Nov 17 (RD-47): the timeline opens from Feed's Older photos card now, so its Back word names Feed.
  it('BETA-TIME-2 RD-47 opened from Feed, "Back to Feed" returns to the post list', async () => {
    await renderApp(<FeedScreen />, { be: await family(), user: 'jo' });
    fireEvent.press(await screen.findByRole('button', { name: "See them: Chase's older photos by date" }));
    await screen.findByRole('header', { name: 'July 2024' });
    fireEvent.press(await screen.findByRole('button', { name: 'Back to Feed' }));
    expect(await screen.findByRole('header', { name: 'Feed' })).toBeTruthy();
  });

  it('BETA-TIME-3 the timeline shows a relative only what was shared with her', async () => {
    const be = await family();
    await seedPost(be, {
      caption: 'Mom side only',
      takenAt: '2024-07-05T16:00:00.000Z',
      circles: [FIXTURE.circles.momSide.id],
    });
    await renderApp(<ByDate />, { be, user: 'jo' });
    await screen.findByText('Fourth of July');
    expect(screen.queryByText('Mom side only')).toBeNull();
  });
});

describe('BETA-TIME-2 Android back button (Grandaddy, Pawpaw)', () => {
  it("BETA-TIME-2 the phone's Back button goes from a year list to the photos, then lets Feed's stack take it back (ENG-R6)", async () => {
    const handlers: (() => boolean)[] = [];
    const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, h) => {
      handlers.push(h as () => boolean);
      return {
        remove: () => {
          handlers.splice(handlers.indexOf(h as () => boolean), 1);
        },
      };
    });
    const back = () => {
      let used = false;
      act(() => {
        used = [...handlers].reverse().some((h) => h());
      });
      return used;
    };
    try {
      const onClose = jest.fn();
      await renderApp(<ByDate onClose={onClose} />, { be: await family(), user: 'jo' });
      fireEvent.press(await screen.findByRole('button', { name: 'Pick a year' }));
      await screen.findByRole('button', { name: '2024 · 3 photos, see them' });
      expect(back()).toBe(true);
      expect(await screen.findByRole('button', { name: 'Pick a year' })).toBeTruthy();
      // ENG-R6: from the photos, the screen lets the phone's Back through, and Feed's stack takes it back to Feed
      // (navStacks.test.tsx), so the timeline itself no longer closes on it.
      expect(back()).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('BETA-TIME-4 "Pick a year"', () => {
  it('BETA-TIME-4 lists years newest first with photo counts; a year opens the timeline there', async () => {
    await renderApp(<ByDate />, { be: await family(), user: 'jo' });
    fireEvent.press(await screen.findByRole('button', { name: 'Pick a year' }));
    expect(await screen.findByRole('header', { name: 'Which year?' })).toBeTruthy();
    const y2024 = await screen.findByRole('button', { name: '2024 · 3 photos, see them' });
    const y2023 = screen.getByRole('button', { name: '2023 · 2 photos, see them' });
    const all = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel as string)
      .filter((l) => /^\d{4} · /.test(l));
    expect(all.indexOf('2024 · 3 photos, see them')).toBeLessThan(all.indexOf('2023 · 2 photos, see them'));
    expect(y2023).toBeTruthy();
    fireEvent.press(y2024);
    expect(await screen.findByRole('header', { name: 'July 2024' })).toBeTruthy();
    expect(screen.queryByText('Pumpkins today')).toBeNull();
  });
});

describe('BETA-TIME grandparent rules', () => {
  it('BETA-TIME-1..4 Photos, timeline and years are grandparent-safe (labels, 48 pt, 17 pt+)', async () => {
    const r = await renderApp(<GalleryScreen />, { be: await family(), user: 'jo' });
    await waitFor(() =>
      expect(within(screen.getByTestId('gallery-grid')).queryAllByTestId(/^gallery-tile-/).length).toBeGreaterThan(0),
    ); // RD-18: photos, not captions
    expectGrandparentSafe();
    r.unmount();
    await renderApp(<ByDate />, { be: await family(), user: 'jo' });
    await screen.findByText('Christmas 2023');
    expectGrandparentSafe();
    fireEvent.press(screen.getByRole('button', { name: 'Pick a year' }));
    await screen.findByRole('button', { name: '2024 · 3 photos, see them' });
    expectGrandparentSafe();
    await waitFor(() => expect(screenWords()).not.toMatch(/timeline|feed|circle|sort/i));
  });
});
