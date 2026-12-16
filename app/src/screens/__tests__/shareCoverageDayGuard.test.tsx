// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-SHARE: the impossible-day guard (GUX-SK-R1) before Next and before Send. The real day sheet only offers real
// days (FLOW-16), so the guard is reached here with a stand-in sheet that can hand back 2026-02-30, the way a broken
// sheet or a future web date box could. Written Dec 16, 2026 by qa-tdd. Tests only.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import { renderApp } from '../../test/renderApp';
import { ShareScreen } from '../ShareScreen';
import { DAY_NOT_REAL } from '../ShareKinds';

jest.mock('../DaySheet', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    DaySheet: ({ onPick, onClose }: { onPick: (iso: string) => void; onClose: () => void }) => (
      <View testID="day-sheet">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stand-in good day"
          onPress={() => onPick('2026-12-24')}
        >
          <Text>good</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Stand-in impossible day"
          onPress={() => onPick('2026-02-30')}
        >
          <Text>bad</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Stand-in close" onPress={onClose}>
          <Text>close</Text>
        </Pressable>
      </View>
    ),
  };
});

const slow = { timeout: 5000 };
const tile = () => screen.getByLabelText(/^Grandparents – Dad's side, \d+ (person|people), (not )?picked$/);

async function openEvent() {
  const be = FakeBackend.withFixture();
  be.state.featureFlags = { ...be.state.featureFlags, post_kinds: true };
  be.state.spaceFeatures = { ...be.state.spaceFeatures, [`${FIXTURE.space.id}:post_kinds`]: true };
  const create = jest.spyOn(be, 'createPost');
  await renderApp(<ShareScreen />, { user: 'chase', be });
  fireEvent.press(await screen.findByRole('button', { name: 'Add an event' }, slow));
  fireEvent.changeText(await screen.findByLabelText("What's happening?"), 'Pumpkin patch');
  fireEvent.press(screen.getByRole('button', { name: 'Pick a day' }));
  await screen.findByTestId('day-sheet');
  return { create };
}

afterEach(() => jest.restoreAllMocks());

describe('COV-SHARE GUX-SK-R1 an impossible day never leaves step 1 or sends', () => {
  it('COV-SHARE-23 Next with an impossible day: plain words at the top, still step 1, the words kept', async () => {
    await openEvent();
    fireEvent.press(screen.getByRole('button', { name: 'Stand-in impossible day' }));
    fireEvent.press(screen.getByRole('button', { name: 'Stand-in close' }));
    fireEvent.press(screen.getByRole('button', { name: 'Next: who gets it' }));
    expect(await screen.findByText(DAY_NOT_REAL)).toBeTruthy();
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Who gets it?' })).toBeNull();
    expect(screen.getByDisplayValue('Pumpkin patch')).toBeTruthy();
  });

  it('COV-SHARE-24 the day turns impossible after Next: Send refuses with plain words and nothing is posted', async () => {
    const { create } = await openEvent();
    fireEvent.press(screen.getByRole('button', { name: 'Stand-in good day' }));
    fireEvent.press(screen.getByRole('button', { name: 'Next: who gets it' }));
    await screen.findByRole('header', { name: 'Who gets it?' }, slow);
    await waitFor(() => expect(tile()).toBeTruthy(), slow);
    fireEvent.press(tile());
    // the stand-in sheet is still open over step 2; it changes the day after Next
    fireEvent.press(screen.getByRole('button', { name: 'Stand-in impossible day' }));
    fireEvent.press(screen.getByRole('button', { name: /^Send to / }));
    expect(await screen.findByText(DAY_NOT_REAL)).toBeTruthy();
    expect(create).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Who gets it?' })).toBeTruthy();
    expect(tile().props.accessibilityLabel).toMatch(/, picked$/);
  });
});
