// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// COV-BDAY (qa-tdd, Dec 15): coverage for src/screens/Birthdays.tsx beyond calendar.test.tsx and
// birthdaySettings.test.tsx: the add mode (/more/birthdays?add=mine), the empty list, the form's checks, saving
// (success and each failure message), Change for a named date and for a member's birthday, removing a date (Keep it,
// Deleted., a failed delete), a server without 0029 (hidden quietly, no error report), month and day only (never a
// year), and Easy view (every word 17 pt+, every target 48 pt+). Found by role and accessible label.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { ApiError, type HearthApi } from '../../api/HearthApi';
import { FakeBackend, FIXTURE } from '../../api/fake/FakeBackend';
import { memoryKV } from '../../platform/kv';
import { AppRoutes } from '../../test/appRoutes';
import { expectGrandparentSafe, renderApp, screenWords, type FixtureUser } from '../../test/renderApp';

type DateKind = 'birthday' | 'anniversary' | 'other';
interface CalendarApi {
  familyDates(
    space: string,
  ): Promise<
    { id: string; kind: DateKind; label: string | null; month: number; day: number; member_id: string | null }[]
  >;
  setMyBirthday(space: string, month: number | null, day: number | null): Promise<void>;
  saveFamilyDate(a: {
    space: string;
    id: string | null;
    kind: DateKind;
    label: string | null;
    month: number;
    day: number;
    memberId: string | null;
  }): Promise<string>;
}
const cal = (api: HearthApi) => api as unknown as HearthApi & CalendarApi;
const { earl, jo } = FIXTURE.users;
const SPACE = FIXTURE.space.id;
const slow = { timeout: 5000 };
const as = (be: FakeBackend, u: FixtureUser) => cal(be.clientFor(FIXTURE.users[u].id));
const labelled = (be: FakeBackend, kind: DateKind, label: string, month: number, day: number) =>
  as(be, 'chase').saveFamilyDate({ space: SPACE, id: null, kind, label, month, day, memberId: null });
const rows = (be: FakeBackend) => as(be, 'chase').familyDates(SPACE);
const NO_YEAR = /\b(19|20)\d\d\b|\bage\b|years? old|\bturns \d/i;
const MISSING_WORDS = /^Birthdays aren[’']t ready on Hearth yet\. They[’']re coming soon\.$/;

/** The app's API with some calendar calls answering as the test says; error reports are caught. */
function apiWith(be: FakeBackend, calls: Record<string, () => Promise<never>>) {
  const api = be.clientFor(null, { trackAppSession: true }) as unknown as Record<string, unknown>;
  Object.assign(api, calls);
  const report = jest.fn(async () => undefined);
  api.reportClientError = report;
  return { api: api as unknown as HearthApi, report };
}
const fails = (e: unknown) => async (): Promise<never> => {
  throw e;
};
const noFunction = () =>
  Object.assign(new Error('Could not find the function public.set_my_birthday'), { code: 'PGRST202' });

async function openList(be: FakeBackend, user: FixtureUser, deps?: { api: HearthApi }, kv = memoryKV()) {
  const r = await renderApp(<AppRoutes at="/more/birthdays" />, { be, user, kv, ...(deps ? { deps } : {}) });
  expect(await screen.findByRole('header', { name: 'Birthdays and dates' }, slow)).toBeTruthy();
  return r;
}
async function openAddMine(be: FakeBackend, user: FixtureUser, deps?: { api: HearthApi }, kv = memoryKV()) {
  const r = await renderApp(<AppRoutes at="/more/birthdays?add=mine" />, { be, user, kv, ...(deps ? { deps } : {}) });
  expect(await screen.findByRole('header', { name: /^(Add|Change) my birthday$/ }, slow)).toBeTruthy();
  return r;
}
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const alertText = () => screen.queryByRole('alert');
/** Exact words, with a straight or curly apostrophe. */
const apos = (s: string) => new RegExp(`^${s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&').replace(/'/g, "[’']")}$`);

describe('COV-BDAY add mode (?add=mine)', () => {
  it('COV-BDAY-1 /more/birthdays?add=mine opens straight on "Add my birthday" with who sees it, and no list', async () => {
    await openAddMine(FakeBackend.withFixture(), 'jo');
    expect(
      screen.getByText('The people who can see you in Hearth will see the month and day. Never the year.'),
    ).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Birthdays and dates' })).toBeNull();
    // a member's own birthday: no kind to pick and no name to type
    expect(screen.queryByRole('radio', { name: 'Anniversary' })).toBeNull();
    expect(screen.queryByLabelText('Whose birthday?')).toBeNull();
    // no month yet: no day buttons, and Save reads as off but still says why
    expect(screen.queryByRole('button', { name: 'December 8' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
  });

  it('COV-BDAY-2 Save with no month or day says "Pick a month and a day first." and saves nothing', async () => {
    const be = FakeBackend.withFixture();
    await openAddMine(be, 'jo');
    press('Save');
    expect(await screen.findByText('Pick a month and a day first.')).toBeTruthy();
    expect(alertText()).toBeTruthy();
    press('March');
    press('Save'); // a month but no day yet
    expect(screen.getByText('Pick a month and a day first.')).toBeTruthy();
    expect((await rows(be)).filter((r) => r.member_id === jo.id)).toEqual([]);
  });

  it('COV-BDAY-3 picking a month shows its days (February has 29, never 30); the pick reads back as "Your birthday: ..."', async () => {
    await openAddMine(FakeBackend.withFixture(), 'jo');
    press('February');
    expect(screen.getByRole('button', { name: 'February 29' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'February 30' })).toBeNull();
    expect(screen.getByRole('button', { name: 'February' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    press('February 14');
    expect(screen.getByText('Your birthday: February 14')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'February 14' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    expect(screen.getByRole('button', { name: 'Save' }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false }),
    );
  });

  it('COV-BDAY-4 changing the month keeps a day that fits (Jan 15 → Mar 15) and clears one that does not (Jan 31 → Feb)', async () => {
    await openAddMine(FakeBackend.withFixture(), 'jo');
    press('January');
    press('January 15');
    press('March');
    expect(screen.getByText('Your birthday: March 15')).toBeTruthy();
    press('March 31');
    press('February');
    expect(screen.queryByText(/^Your birthday:/)).toBeNull();
    expect(screen.getByRole('button', { name: 'February 29' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: false }),
    );
  });

  it('COV-BDAY-5 Save adds it, returns to the list with "Saved. December 8 is your birthday." and OK hides the message', async () => {
    const be = FakeBackend.withFixture();
    await openAddMine(be, 'jo');
    press('December');
    press('December 8');
    press('Save');
    expect(await screen.findByText('Saved. December 8 is your birthday.', {}, slow)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Birthdays and dates' })).toBeTruthy();
    expect((await rows(be)).filter((r) => r.member_id === jo.id)).toEqual([
      expect.objectContaining({ month: 12, day: 8 }),
    ]);
    expect(await screen.findByRole('button', { name: 'Change my birthday' }, slow)).toBeTruthy();
    press('OK, hide this message');
    expect(screen.queryByText('Saved. December 8 is your birthday.')).toBeNull();
  });

  it('COV-BDAY-6 with a birthday saved, ?add=mine opens "Change my birthday" on the saved date', async () => {
    const be = FakeBackend.withFixture();
    await as(be, 'jo').setMyBirthday(SPACE, 7, 4);
    await renderApp(<AppRoutes at="/more/birthdays?add=mine" />, { be, user: 'jo' });
    // the form opens before the dates load, then its title follows them
    expect(await screen.findByRole('header', { name: 'Change my birthday' }, slow)).toBeTruthy();
  });

  it('COV-BDAY-7 Cancel and Back both leave the form for the list without saving', async () => {
    const be = FakeBackend.withFixture();
    await openAddMine(be, 'jo');
    press('May');
    press('May 2');
    press('Cancel');
    expect(await screen.findByRole('header', { name: 'Birthdays and dates' }, slow)).toBeTruthy();
    press('Add my birthday');
    expect(await screen.findByRole('header', { name: 'Add my birthday' })).toBeTruthy();
    press(/^(Back to )?Birthdays$/);
    expect(await screen.findByRole('header', { name: 'Birthdays and dates' }, slow)).toBeTruthy();
    expect((await rows(be)).filter((r) => r.member_id === jo.id)).toEqual([]);
  });
});

describe('COV-BDAY saving failures say what happened in plain words', () => {
  it.each([
    ['no network', new ApiError('NETWORK', 'offline'), 'No internet right now. Check your Wi-Fi, then try again.'],
    [
      'a date not on the calendar',
      new ApiError('22023', 'bad day'),
      'Pick a month and a day that are on the calendar.',
    ],
    ['any other API error', new ApiError('UNKNOWN', 'server text Secret'), "That didn't save. Please try again."],
    ['a plain error', new Error('boom Secret'), "That didn't save. Please try again."],
  ])(
    'COV-BDAY-8 %s: the form stays open with the message as an alert, never the server text',
    async (_case, err, words) => {
      const be = FakeBackend.withFixture();
      const { api } = apiWith(be, { setMyBirthday: fails(err) });
      await openAddMine(be, 'jo', { api });
      press('June');
      press('June 3');
      press('Save');
      expect(await screen.findByText(apos(words), {}, slow)).toBeTruthy();
      expect(alertText()).toBeTruthy();
      expect(screen.getByRole('header', { name: 'Add my birthday' })).toBeTruthy(); // still on the form
      expect(screenWords()).not.toContain('Secret');
      expect(screen.getByRole('button', { name: 'Save' }).props.accessibilityState).toEqual(
        expect.objectContaining({ busy: false }),
      );
    },
  );

  it('COV-BDAY-9 a parent adding a named date also gets the plain message when it fails', async () => {
    const be = FakeBackend.withFixture();
    const { api } = apiWith(be, { saveFamilyDate: fails(new ApiError('NETWORK', 'offline')) });
    await openList(be, 'chase', { api });
    press('Add a date');
    fireEvent.changeText(await screen.findByLabelText('Whose birthday?'), 'Mia');
    press('April');
    press('April 9');
    press('Save');
    expect(await screen.findByText('No internet right now. Check your Wi-Fi, then try again.', {}, slow)).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Add a date' })).toBeTruthy();
  });
});

describe('COV-BDAY the list: empty, parents and grandparents', () => {
  it('COV-BDAY-10 with no dates a parent sees "No dates yet.", "Add a date" and "Add my birthday"', async () => {
    await openList(FakeBackend.withFixture(), 'chase');
    expect(await screen.findByText('No dates yet.', {}, slow)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a date' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add my birthday' })).toBeTruthy();
    expect(screen.getByText('Only your family can see these.')).toBeTruthy();
  });

  it('COV-BDAY-11 ...and a grandparent with no dates sees "No dates yet." and only "Add my birthday"', async () => {
    await openList(FakeBackend.withFixture(), 'jo');
    expect(await screen.findByText('No dates yet.', {}, slow)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add my birthday' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a date' })).toBeNull();
  });

  it('COV-BDAY-12 a parent whose own birthday is saved has no own-birthday button (they change it from the row), and no "No dates yet."', async () => {
    const be = FakeBackend.withFixture();
    await as(be, 'chase').setMyBirthday(SPACE, 3, 3);
    await openList(be, 'chase');
    expect(await screen.findByRole('button', { name: /^Chase[’']s birthday, March 3/ }, slow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add my birthday' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change my birthday' })).toBeNull();
    expect(screen.queryByText('No dates yet.')).toBeNull();
  });

  it('COV-BDAY-13 a parent taps a date to show Change and Delete, and taps it again to hide them (expanded state follows)', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    await openList(be, 'chase');
    const row = () => screen.getByRole('button', { name: /^Mia[’']s birthday, December 6/ });
    expect((await screen.findByRole('button', { name: /^Mia[’']s birthday/ }, slow)).props.accessibilityState).toEqual(
      expect.objectContaining({ expanded: false }),
    );
    fireEvent.press(row());
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
    expect(row().props.accessibilityState).toEqual(expect.objectContaining({ expanded: true }));
    fireEvent.press(row());
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('COV-BDAY-14 a grandparent sees the dates as plain rows, not buttons', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    await openList(be, 'jo');
    expect(await screen.findByText("Mia's birthday", {}, slow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Mia/ })).toBeNull();
  });

  it('COV-BDAY-15 when the dates cannot load, "Try again" loads them', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    const api = be.clientFor(null, { trackAppSession: true }) as unknown as Record<string, unknown>;
    const real = (api.familyDates as (s: string) => Promise<unknown>).bind(api);
    let offline = true;
    api.familyDates = async (s: string) => {
      if (offline) throw new ApiError('NETWORK', 'offline');
      return real(s);
    };
    await openList(be, 'jo', { api: api as unknown as HearthApi });
    expect(
      await screen.findByText(/^The dates can[’']t load right now\. Try again in a minute, or ask Chase\.$/, {}, slow),
    ).toBeTruthy();
    offline = false;
    press('Try again');
    expect(await screen.findByText("Mia's birthday", {}, slow)).toBeTruthy();
    expect(screen.queryByText(/can[’']t load/)).toBeNull();
  });
});

describe('COV-BDAY a parent adds and changes dates', () => {
  it('COV-BDAY-16 Add a date: no name says "Type a name first." (spaces do not count), even before a month', async () => {
    const be = FakeBackend.withFixture();
    await openList(be, 'chase');
    press('Add a date');
    expect(await screen.findByRole('header', { name: 'Add a date' })).toBeTruthy();
    press('Save');
    expect(await screen.findByText('Type a name first.')).toBeTruthy();
    fireEvent.changeText(screen.getByLabelText('Whose birthday?'), '   ');
    press('July');
    press('July 4');
    press('Save');
    expect(screen.getByText('Type a name first.')).toBeTruthy();
    expect(await rows(be)).toEqual([]);
  });

  it('COV-BDAY-17 the kind changes the field: Anniversary → "Whose anniversary?", Something else → "Name of the day"; it saves that kind, trimmed', async () => {
    const be = FakeBackend.withFixture();
    await openList(be, 'chase');
    press('Add a date');
    fireEvent.press(await screen.findByRole('radio', { name: 'Anniversary' }));
    expect(screen.getByRole('radio', { name: 'Anniversary' }).props.accessibilityState).toEqual(
      expect.objectContaining({ checked: true }),
    );
    expect(screen.getByLabelText('Whose anniversary?')).toBeTruthy();
    fireEvent.press(screen.getByRole('radio', { name: 'Something else' }));
    const field = screen.getByLabelText('Name of the day');
    expect(field.props.placeholder).toBe('Like Family reunion');
    fireEvent.changeText(field, '  Family reunion  ');
    press('August');
    press('August 20');
    press('Save');
    expect(await screen.findByText('Saved.', {}, slow)).toBeTruthy();
    expect(await rows(be)).toEqual([
      expect.objectContaining({ kind: 'other', label: 'Family reunion', month: 8, day: 20, member_id: null }),
    ]);
    expect(await screen.findByRole('button', { name: /^Family reunion, August 20/ }, slow)).toBeTruthy();
  });

  it('COV-BDAY-18 Change on a named date opens "Change Mia\'s birthday" filled in; the new name and day are saved to the same date', async () => {
    const be = FakeBackend.withFixture();
    const id = await labelled(be, 'birthday', 'Mia', 12, 6);
    await openList(be, 'chase');
    fireEvent.press(await screen.findByRole('button', { name: /^Mia[’']s birthday/ }, slow));
    press('Change');
    expect(await screen.findByRole('header', { name: /^Change Mia[’']s birthday$/ })).toBeTruthy();
    const field = screen.getByLabelText('Whose birthday?');
    expect(field.props.value).toBe('Mia');
    expect(screen.getByRole('button', { name: 'December 6' }).props.accessibilityState).toEqual(
      expect.objectContaining({ selected: true }),
    );
    fireEvent.changeText(field, 'Mia Rose');
    press('December 7');
    press('Save');
    expect(await screen.findByText('Saved.', {}, slow)).toBeTruthy();
    expect(await rows(be)).toEqual([expect.objectContaining({ id, label: 'Mia Rose', month: 12, day: 7 })]);
    expect(await screen.findByRole('button', { name: /^Mia Rose[’']s birthday, December 7/ }, slow)).toBeTruthy();
  });

  it("COV-BDAY-19 Change on a member's birthday (Grandpa Earl) asks no name or kind and stays his birthday", async () => {
    const be = FakeBackend.withFixture();
    await as(be, 'chase').saveFamilyDate({
      space: SPACE,
      id: null,
      kind: 'birthday',
      label: null,
      month: 5,
      day: 1,
      memberId: earl.id,
    });
    await openList(be, 'chase');
    fireEvent.press(await screen.findByRole('button', { name: /^Grandpa Earl[’']s birthday, May 1/ }, slow));
    press('Change');
    expect(await screen.findByRole('header', { name: /^Change Grandpa Earl[’']s birthday$/ })).toBeTruthy();
    expect(screen.queryByLabelText('Whose birthday?')).toBeNull();
    expect(screen.queryByRole('radio', { name: 'Anniversary' })).toBeNull();
    expect(screen.queryByText(/Never the year/)).toBeNull(); // that line is only for your own birthday
    press('January');
    press('January 3');
    press('Save');
    expect(await screen.findByText('Saved.', {}, slow)).toBeTruthy();
    expect(await rows(be)).toEqual([
      expect.objectContaining({ kind: 'birthday', member_id: earl.id, label: null, month: 1, day: 3 }),
    ]);
  });
});

describe('COV-BDAY removing a date', () => {
  async function askDelete(be: FakeBackend, deps?: { api: HearthApi }) {
    await openList(be, 'chase', deps);
    fireEvent.press(await screen.findByRole('button', { name: /^Mia[’']s birthday/ }, slow));
    press('Delete');
    expect(await screen.findByText('Delete this date?')).toBeTruthy();
  }
  const confirmDelete = () => {
    const del = screen.getAllByRole('button', { name: 'Delete' });
    fireEvent.press(del[del.length - 1]!);
  };

  it('COV-BDAY-20 the question names the date in month and day only; "Keep it" keeps it', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    await askDelete(be);
    expect(screenWords()).toMatch(/Mia[’']s birthday, December 6\. It[’']s removed for everyone in the family\./);
    expect(screenWords()).not.toMatch(NO_YEAR);
    press('Keep it');
    await waitFor(() => expect(screen.queryByText('Delete this date?')).toBeNull());
    expect(await rows(be)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Mia[’']s birthday/ })).toBeTruthy();
  });

  it('COV-BDAY-21 Delete removes it and says "Deleted."; the list shows "No dates yet."', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    await askDelete(be);
    confirmDelete();
    expect(await screen.findByText('Deleted.', {}, slow)).toBeTruthy();
    expect(await screen.findByText('No dates yet.', {}, slow)).toBeTruthy();
    expect(await rows(be)).toEqual([]);
  });

  it('COV-BDAY-22 a failed delete says "That date wasn\'t deleted. Please try again." and the date stays', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    const { api, report } = apiWith(be, { deleteFamilyDate: fails(new ApiError('NETWORK', 'offline')) });
    await askDelete(be, { api });
    confirmDelete();
    expect(await screen.findByText(/^That date wasn[’']t deleted\. Please try again\.$/, {}, slow)).toBeTruthy();
    expect(screen.queryByText('Deleted.')).toBeNull();
    expect(screen.getByRole('button', { name: /^Mia[’']s birthday/ })).toBeTruthy();
    expect(await rows(be)).toHaveLength(1);
    expect(report).not.toHaveBeenCalled();
  });
});

describe('COV-BDAY a server without 0029 hides the calendar quietly', () => {
  const quiet = () =>
    expect(screenWords()).not.toMatch(/didn[’']t (work|save)|went wrong|try again|problem|can[’']t load/i);

  it('COV-BDAY-23 opening Birthdays on an old server says only that birthdays are coming: no buttons, no error, no report', async () => {
    const be = FakeBackend.withFixture();
    const { api, report } = apiWith(be, { familyDates: fails(noFunction()) });
    await openList(be, 'chase', { api });
    expect(await screen.findByText(MISSING_WORDS, {}, slow)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a date' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add my birthday' })).toBeNull();
    expect(screen.queryByText('No dates yet.')).toBeNull();
    quiet();
    expect(report).not.toHaveBeenCalled();
  });

  it('COV-BDAY-24 saving my birthday on an old server closes the form quietly (control: the list loaded first)', async () => {
    const be = FakeBackend.withFixture();
    const { api, report } = apiWith(be, { setMyBirthday: fails(noFunction()) });
    await openList(be, 'jo', { api });
    press('Add my birthday'); // control: the list loaded on this server
    press('October');
    press('October 2');
    press('Save');
    expect(await screen.findByText(MISSING_WORDS, {}, slow)).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Add my birthday' })).toBeNull();
    expect(alertText()).toBeNull();
    quiet();
    expect(report).not.toHaveBeenCalled();
  });

  it('COV-BDAY-25 ...a 42883 (no such function) while a parent saves a date does the same', async () => {
    const be = FakeBackend.withFixture();
    const { api } = apiWith(be, {
      saveFamilyDate: fails(Object.assign(new Error('function does not exist'), { code: '42883' })),
    });
    await openList(be, 'chase', { api });
    press('Add a date');
    fireEvent.changeText(await screen.findByLabelText('Whose birthday?'), 'Mia');
    press('April');
    press('April 9');
    press('Save');
    expect(await screen.findByText(MISSING_WORDS, {}, slow)).toBeTruthy();
    quiet();
  });

  it('COV-BDAY-26 deleting on an old server hides the calendar quietly, with no "wasn\'t deleted" message', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    // the server lost 0029 after the list loaded: from the delete on, every calendar call answers "no such function"
    const api = be.clientFor(null, { trackAppSession: true }) as unknown as Record<string, unknown>;
    const real = (api.familyDates as (s: string) => Promise<unknown>).bind(api);
    let gone = false;
    api.familyDates = async (s: string) => {
      if (gone) throw new ApiError('MISSING', 'no 0029');
      return real(s);
    };
    api.deleteFamilyDate = async () => {
      gone = true;
      throw new ApiError('MISSING', 'no 0029');
    };
    const report = jest.fn(async () => undefined);
    api.reportClientError = report;
    await openList(be, 'chase', { api: api as unknown as HearthApi });
    fireEvent.press(await screen.findByRole('button', { name: /^Mia[’']s birthday/ }, slow));
    press('Delete');
    expect(await screen.findByText('Delete this date?')).toBeTruthy();
    const del = screen.getAllByRole('button', { name: 'Delete' });
    fireEvent.press(del[del.length - 1]!);
    expect(await screen.findByText(MISSING_WORDS, {}, slow)).toBeTruthy();
    expect(screen.queryByText(/wasn[’']t deleted/)).toBeNull();
    expect(screen.queryByText('Deleted.')).toBeNull();
    quiet();
    expect(report).not.toHaveBeenCalled();
  });
});

describe('COV-BDAY month and day only, and Easy view', () => {
  it("COV-BDAY-27 the list, each row's spoken name and the form never show a year or an age", async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 2, 29);
    await labelled(be, 'anniversary', 'Chase and Alex', 6, 21);
    await as(be, 'chase').saveFamilyDate({
      space: SPACE,
      id: null,
      kind: 'birthday',
      label: null,
      month: 11,
      day: 30,
      memberId: earl.id,
    });
    await openList(be, 'chase');
    const named = await screen.findAllByRole('button', { name: /[’']s (birthday|anniversary), / }, slow);
    expect(named).toHaveLength(3);
    for (const r of named) expect(String(r.props.accessibilityLabel)).not.toMatch(NO_YEAR);
    expect(screenWords()).toContain('February 29');
    expect(screenWords()).not.toMatch(NO_YEAR);
    press('Add my birthday');
    press('November');
    press('November 30');
    expect(screenWords()).not.toMatch(NO_YEAR);
  });

  it('COV-BDAY-28 in Easy view every word on the list and the form is 17 pt+ and every target 48 pt+ (grandparent)', async () => {
    const be = FakeBackend.withFixture();
    await labelled(be, 'birthday', 'Mia', 12, 6);
    const kv = memoryKV({ [`hearth.prefs.v1.${jo.id}`]: JSON.stringify({ easyView: true }) });
    await openList(be, 'jo', undefined, kv);
    await screen.findByText("Mia's birthday", {}, slow);
    expectGrandparentSafe();
    press('Add my birthday');
    press('December');
    press('December 8');
    expect(screen.getByText('Your birthday: December 8')).toBeTruthy();
    expectGrandparentSafe();
  });

  it("COV-BDAY-29 in Easy view a parent's Add a date form, with its radios and name field, is grandparent-safe too", async () => {
    const kv = memoryKV({ [`hearth.prefs.v1.${FIXTURE.users.chase.id}`]: JSON.stringify({ easyView: true }) });
    await openList(FakeBackend.withFixture(), 'chase', undefined, kv);
    press('Add a date');
    expect(await screen.findByLabelText('Whose birthday?')).toBeTruthy();
    expectGrandparentSafe();
  });
});
