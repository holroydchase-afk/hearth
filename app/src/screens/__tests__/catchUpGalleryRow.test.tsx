// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-14 (docs/product/SPEC-CATCHUP.md, DEC-95): the one-line undo. With NEW_FOR_YOU_PLACEMENT = 'gallery-row' the
// Gallery shows today's New for you row and no sheet; nothing built is deleted. Written first (red), Dec 7.
// The existing OPEN-* and RD-19..21 suites (opening.test.tsx, redesignPolish and friends) must pass unchanged: run
// them with this file as the regression half of CATCHUP-14. Module paths: see feed/__tests__/unseenNewPosts.test.ts.
import { act, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { CATCHUP_KEY, LASTSEEN_KEY, MOM, PAWPAW, nameSenders, pinClock, seedAt } from '../../test/catchUpSeed';
import { renderApp } from '../../test/renderApp';
import { GalleryScreen } from '../../test/redesignScreens';

jest.mock('../../feed/placement', () => ({ NEW_FOR_YOU_PLACEMENT: 'gallery-row' }));

const jo = FIXTURE.users.jo.id;
beforeEach(() => pinClock('2026-12-07T09:00:00-05:00'));
afterEach(() => jest.useRealTimers());

it('CATCHUP-14 gallery-row: the New for you row shows, no sheet, nothing is written to the catch-up key', async () => {
  const be = FakeBackend.withFixture();
  nameSenders(be);
  const ids: string[] = [];
  for (const [d, by] of [['02', MOM], ['03', PAWPAW], ['05', MOM], ['06', PAWPAW]] as const)
    ids.push(await seedAt(be, `2026-12-${d}T10:00:00-05:00`, by));
  const kv = memoryKV({ [LASTSEEN_KEY(jo)]: '2026-12-01T12:00:00-05:00' });
  const mod = require('../../feed/newForYou') as typeof import('../../feed/newForYou');
  const spy = jest.spyOn(mod, 'unseenNewPosts');
  await renderApp(<GalleryScreen />, { be, kv, user: 'jo' });
  expect(await screen.findByTestId('new-for-you', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText('New for you')).toBeTruthy();
  expect(screen.getByText('From Mom and Pawpaw since Tuesday')).toBeTruthy();
  expect(screen.queryByTestId('catch-up-sheet')).toBeNull();
  await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
  expect(kv.dump()[CATCHUP_KEY(jo)]).toBeUndefined();
  // CATCHUP-13: the row reads its posts through the same selector, 4 ids oldest first
  await waitFor(() => expect(spy.mock.results.map((r) => (r.value as { post_id: string }[]).map((p) => p.post_id))).toContainEqual(ids));
});
