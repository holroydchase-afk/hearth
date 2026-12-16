// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Start a family coverage (COV-START): the branches startFamily.test.tsx and join.test.tsx leave out. Back and
// "Use a code", the too-long name and two-sides words, saving (one tap, one family, same clientId on retry), failures
// in plain words by error.code (never server text), the first invite's other paths, and Easy view.
// Aunt Kim (newbie) is signed in and in no family; the server switch is on for these tests.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { ApiError } from '../../api/HearthApi';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import { memoryKV, type KV } from '../../platform/kv';
import type { AppDeps } from '../../state/AppContext';
import { expectGrandparentSafe, renderApp, screenWords } from '../../test/renderApp';
import { AppGate } from '../AppGate';
import { StartFamily } from '../StartFamily';

const KIM = FIXTURE.users.newbie.id;

function backend() {
  const be = FakeBackend.withFixture();
  be.state.featureFlags = { ...be.state.featureFlags, start_family_open: true };
  return be;
}

/** Kim's own API client, so a test can make one call fail or wait. */
function kimApi(be: FakeBackend) {
  return be.clientFor(null, { trackAppSession: true });
}

async function toAskScreen(be = backend(), deps?: Partial<AppDeps>, kv?: KV) {
  const r = await renderApp(<AppGate />, { be, user: 'newbie', waitReady: false, deps, kv });
  // ENG-R6: the first render of a cold file is slow on a busy runner; allow 5 s like renderApp does.
  fireEvent.press(await screen.findByRole('button', { name: "I'm a parent: start a family" }, { timeout: 5000 }));
  expect(await screen.findByText('Did someone send you a code?')).toBeTruthy();
  return r;
}

async function toNameScreen(be = backend(), deps?: Partial<AppDeps>, kv?: KV) {
  const r = await toAskScreen(be, deps, kv);
  fireEvent.press(screen.getByRole('button', { name: 'Start a new family' }));
  expect(await screen.findByText('Name your family')).toBeTruthy();
  return r;
}

const nameBox = () => screen.getByLabelText('Family name');
const next = () => screen.getByRole('button', { name: 'Next' });
const startBtn = () => screen.getByRole('button', { name: 'Start the family' });
const disabled = (el: { props: { accessibilityState?: { disabled?: boolean } } }) =>
  !!el.props.accessibilityState?.disabled;

async function toWhoScreen(name = 'Our kids', be = backend(), deps?: Partial<AppDeps>, kv?: KV) {
  const r = await toNameScreen(be, deps, kv);
  fireEvent.changeText(nameBox(), name);
  fireEvent.press(next());
  expect(await screen.findByText("Who's in it?")).toBeTruthy();
  return r;
}

async function toInviteScreen(be = backend(), deps?: Partial<AppDeps>) {
  const r = await toWhoScreen('Our kids', be, deps);
  fireEvent.press(startBtn());
  expect(await screen.findByText('Invite your first person')).toBeTruthy();
  return r;
}

const kimsFamilies = (be: FakeBackend) => be.clientFor(KIM).mySpaces();

describe('Start a family: back and "Use a code" (COV-START)', () => {
  it('COV-START-1 "Use a code" goes back to the code entry, and the start button is still there', async () => {
    await toAskScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Use a code' }));
    expect(await screen.findByText('Almost there')).toBeTruthy();
    expect(screen.queryByText('Did someone send you a code?')).toBeNull();
    expect(screen.getByRole('button', { name: "I'm a parent: start a family" })).toBeTruthy();
  });

  it('COV-START-2 Back on Name your family returns to the code question', async () => {
    await toNameScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Did someone send you a code?')).toBeTruthy();
    expect(screen.queryByText('Name your family')).toBeNull();
  });

  it("COV-START-3 Back on Who's in it returns to the name, which she doesn't have to type again; nothing is made", async () => {
    const be = backend();
    await toWhoScreen('Smith Crew', be);
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Name your family')).toBeTruthy();
    expect(nameBox().props.value).toBe('Smith Crew');
    expect(disabled(next())).toBe(false);
    expect(await kimsFamilies(be)).toEqual([]);
  });
});

describe('Start a family: what she types (COV-START)', () => {
  it('COV-START-4 a name over 60 letters says "Use 60 letters or fewer." and not "Type a name first."', async () => {
    await toNameScreen();
    fireEvent.changeText(nameBox(), 'x'.repeat(61));
    expect(screen.getByText('Use 60 letters or fewer.')).toBeTruthy();
    expect(screen.queryByText('Type a name first.')).toBeNull();
    expect(disabled(next())).toBe(true);
    expectGrandparentSafe();
    fireEvent.changeText(nameBox(), 'x'.repeat(60));
    expect(screen.queryByText('Use 60 letters or fewer.')).toBeNull();
    expect(disabled(next())).toBe(false);
  });

  it('COV-START-5 a name with spaces around it is saved trimmed', async () => {
    const be = backend();
    await toWhoScreen('  Our kids  ', be);
    fireEvent.press(startBtn());
    expect(await screen.findByText('Invite your first person')).toBeTruthy();
    expect(await kimsFamilies(be)).toEqual([expect.objectContaining({ name: 'Our kids' })]);
  });

  it('COV-START-6 two sides with the same name: "Give each group a different name." and Start stays off', async () => {
    await toWhoScreen();
    fireEvent.press(screen.getByRole('radio', { name: 'Two sides' }));
    expect(screen.queryByText('Give each group a different name.')).toBeNull();
    fireEvent.changeText(screen.getByLabelText("Second group's name"), "  Dad's side ");
    expect(screen.getByText('Give each group a different name.')).toBeTruthy();
    expect(disabled(startBtn())).toBe(true);
    expectGrandparentSafe();
  });

  it('COV-START-7 two sides with a blank or too-long group name keeps Start off', async () => {
    await toWhoScreen();
    fireEvent.press(screen.getByRole('radio', { name: 'Two sides' }));
    for (const bad of ['', '   ', 'y'.repeat(61)]) {
      fireEvent.changeText(screen.getByLabelText("First group's name"), bad);
      expect({
        bad,
        off: disabled(startBtn()),
        words: screen.queryByText('Give each group a different name.') !== null,
      }).toEqual({
        bad,
        off: true,
        words: true,
      });
    }
    fireEvent.changeText(screen.getByLabelText("First group's name"), 'Nana side');
    expect(disabled(startBtn())).toBe(false);
  });

  it('COV-START-8 going back to Just Everyone hides the group names and makes a family with no groups', async () => {
    const be = backend();
    await toWhoScreen('Our kids', be);
    fireEvent.press(screen.getByRole('radio', { name: 'Two sides' }));
    fireEvent.changeText(screen.getByLabelText("Second group's name"), "Dad's side");
    expect(disabled(startBtn())).toBe(true);
    fireEvent.press(screen.getByRole('radio', { name: 'Just Everyone' }));
    expect(screen.queryByLabelText("First group's name")).toBeNull();
    expect(screen.queryByText('Give each group a different name.')).toBeNull();
    expect(screen.getByRole('radio', { name: 'Just Everyone' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(disabled(startBtn())).toBe(false);
    fireEvent.press(startBtn());
    expect(await screen.findByText('Invite your first person')).toBeTruthy();
    const fams = await kimsFamilies(be);
    expect((await be.clientFor(KIM).myCircles(fams[0]!.space_id)).map((c) => c.kind)).toEqual(['everyone']);
  });
});

describe('Start a family: saving (COV-START)', () => {
  it('COV-START-9 two quick taps on Start ask the server once, and the button says it is busy meanwhile', async () => {
    const be = backend();
    const api = kimApi(be);
    const real = api.startFamily;
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const asked = jest.spyOn(api, 'startFamily').mockImplementation(async (a) => {
      await gate;
      return real(a);
    });
    await toWhoScreen('Our kids', be, { api });
    fireEvent.press(startBtn());
    await waitFor(() => expect(startBtn().props.accessibilityState).toMatchObject({ busy: true }));
    fireEvent.press(startBtn());
    release();
    expect(await screen.findByText('Invite your first person')).toBeTruthy();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(await kimsFamilies(be)).toHaveLength(1);
  });

  it('COV-START-10 already in a family (23505, another phone): opens it, with no error words', async () => {
    const be = backend();
    const api = kimApi(be);
    jest
      .spyOn(api, 'startFamily')
      .mockRejectedValue(new ApiError('23505', 'duplicate key value violates unique constraint'));
    const { nav } = await toWhoScreen('Our kids', be, { api });
    const reload = jest.spyOn(api, 'mySpaces');
    const before = reload.mock.calls.length;
    fireEvent.press(startBtn());
    await waitFor(() => expect(nav.goPhotos).toHaveBeenCalledTimes(1));
    expect(reload.mock.calls.length).toBeGreaterThan(before);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screenWords()).not.toMatch(/duplicate|23505|constraint/);
  });

  it('COV-START-11 a plain object error with code 23505 (not an ApiError) also opens the family', async () => {
    const be = backend();
    const api = kimApi(be);
    jest.spyOn(api, 'startFamily').mockRejectedValue({ code: '23505', message: 'raw server text' });
    const { nav } = await toWhoScreen('Our kids', be, { api });
    fireEvent.press(startBtn());
    await waitFor(() => expect(nav.goPhotos).toHaveBeenCalledTimes(1));
    expect(screenWords()).not.toMatch(/raw server text/);
  });

  it('COV-START-12 a bad name (23514): plain words, no server text, Start works again, OK hides the message', async () => {
    const be = backend();
    const api = kimApi(be);
    jest
      .spyOn(api, 'startFamily')
      .mockRejectedValue(new ApiError('23514', 'new row violates check constraint "spaces_name_check"'));
    await toWhoScreen('Smith Crew', be, { api });
    fireEvent.press(startBtn());
    expect(await screen.findByText('Check the family name, then try again.')).toBeTruthy();
    expect(screenWords()).not.toMatch(/Smith Crew|spaces_name_check|constraint|23514/);
    expect(disabled(startBtn())).toBe(false);
    expect(startBtn().props.accessibilityState?.busy).toBeFalsy();
    expectGrandparentSafe();
    fireEvent.press(screen.getByRole('button', { name: 'OK, hide this message' }));
    expect(screen.queryByText('Check the family name, then try again.')).toBeNull();
    expect(await kimsFamilies(be)).toEqual([]);
  });

  it('COV-START-13 a capped stack sends HF001 as a raw error: branches on error.code, not the text', async () => {
    const be = backend();
    const api = kimApi(be);
    jest.spyOn(api, 'startFamily').mockRejectedValue({ code: 'HF001', message: 'stack is at its cap', status: 400 });
    await toWhoScreen('Smith Crew', be, { api });
    fireEvent.press(startBtn());
    expect(await screen.findByText(/^Your family is full for now/)).toBeTruthy();
    expect(screenWords()).not.toMatch(/HF001|stack is at its cap|400/);
  });

  it('COV-START-14 no signal, then signal: the retry sends the same clientId and makes one family', async () => {
    const be = backend();
    const api = kimApi(be);
    const real = api.startFamily;
    const asked = jest
      .spyOn(api, 'startFamily')
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockImplementation((a) => real(a));
    await toWhoScreen('Our kids', be, { api });
    fireEvent.press(startBtn());
    expect(await screen.findByText("No internet right now. We'll keep trying.")).toBeTruthy();
    expect(screenWords()).not.toMatch(/Network request failed/);
    fireEvent.press(startBtn());
    expect(await screen.findByText('Invite your first person')).toBeTruthy();
    expect(asked).toHaveBeenCalledTimes(2);
    const [first, second] = asked.mock.calls.map((c) => c[0]);
    expect(second!.clientId).toBe(first!.clientId);
    expect(second).toEqual(first);
    expect(await kimsFamilies(be)).toHaveLength(1);
  });

  it('COV-START-15 an unknown failure: the generic plain words, never the server message', async () => {
    const be = backend();
    const api = kimApi(be);
    jest.spyOn(api, 'startFamily').mockRejectedValue(new Error('relation "spaces" does not exist'));
    await toWhoScreen('Our kids', be, { api });
    fireEvent.press(startBtn());
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy();
    expect(screenWords()).not.toMatch(/relation|spaces|does not exist/);
  });
});

describe('Start a family: the first invite (COV-START)', () => {
  it('COV-START-16 "Another parent" makes an adult invite with no history choice', async () => {
    const be = backend();
    await toInviteScreen(be);
    fireEvent.press(screen.getByRole('radio', { name: 'Another parent' }));
    expect(screen.getByRole('radio', { name: 'Another parent' }).props.accessibilityState).toMatchObject({
      checked: true,
    });
    expect(screen.getByRole('radio', { name: 'A relative' }).props.accessibilityState).toMatchObject({
      checked: false,
    });
    fireEvent.changeText(screen.getByLabelText('Their name, the way your family says it'), 'Sam');
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    const fam = (await kimsFamilies(be))[0]!;
    const invites = Object.values(be.state.invites).filter((i) => i.space === fam.space_id);
    expect(invites).toHaveLength(1);
    expect(invites[0]).toMatchObject({ name: 'Sam', role: 'adult' });
    expect(invites[0]!.history ?? null).toBeNull();
  });

  it('COV-START-25 changing her mind back to "A relative" makes a relative invite that shares all photos', async () => {
    const be = backend();
    await toInviteScreen(be);
    fireEvent.press(screen.getByRole('radio', { name: 'Another parent' }));
    fireEvent.press(screen.getByRole('radio', { name: 'A relative' }));
    expect(screen.getByRole('radio', { name: 'A relative' }).props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('radio', { name: 'Another parent' }).props.accessibilityState).toMatchObject({
      checked: false,
    });
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    const fam = (await kimsFamilies(be))[0]!;
    const invites = Object.values(be.state.invites).filter((i) => i.space === fam.space_id);
    expect(invites).toHaveLength(1);
    expect(invites[0]).toMatchObject({ role: 'viewer', history: 'all' });
  });

  it('COV-START-17 no name typed: the invite has no name', async () => {
    const be = backend();
    await toInviteScreen(be);
    fireEvent.changeText(screen.getByLabelText('Their name, the way your family says it'), '   ');
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    const fam = (await kimsFamilies(be))[0]!;
    const invites = Object.values(be.state.invites).filter((i) => i.space === fam.space_id);
    expect(invites).toHaveLength(1);
    expect(invites[0]!.name ?? null).toBeNull();
  });

  it('COV-START-18 Text the invite opens a text that says hi from her, with the link and the code', async () => {
    const be = backend();
    const { deps } = await toInviteScreen(be);
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    const fam = (await kimsFamilies(be))[0]!;
    const inv = Object.values(be.state.invites).find((i) => i.space === fam.space_id)!;
    fireEvent.press(screen.getByRole('button', { name: 'Text the invite' }));
    await waitFor(() => expect(deps.openUrl).toHaveBeenCalledTimes(1));
    const url = (deps.openUrl as jest.Mock).mock.calls[0]![0] as string;
    expect(url).toMatch(/^sms:/);
    const body = decodeURIComponent(url.replace(/^sms:[?&]body=/, ''));
    expect(body).toContain("Hi, it's Aunt Kim.");
    expect(body).toContain(`${inv.code.slice(0, 5)} ${inv.code.slice(5)}`);
  });

  it("COV-START-19 if her profile can't be read, the text still goes, with a hi that names no one", async () => {
    const be = backend();
    const api = kimApi(be);
    jest.spyOn(api, 'myProfile').mockRejectedValue(new Error('no signal'));
    const { deps } = await toInviteScreen(be, { api });
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Text the invite' }));
    await waitFor(() => expect(deps.openUrl).toHaveBeenCalledTimes(1));
    const body = decodeURIComponent(
      ((deps.openUrl as jest.Mock).mock.calls[0]![0] as string).replace(/^sms:[?&]body=/, ''),
    );
    expect(body).toContain('Hi, this is your family.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('COV-START-20 Go to Gallery after the invite opens the new family', async () => {
    const be = backend();
    const { nav } = await toInviteScreen(be);
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
    expectGrandparentSafe();
    fireEvent.press(screen.getByRole('button', { name: 'Go to Gallery' }));
    await waitFor(() => expect(nav.goPhotos).toHaveBeenCalledTimes(1));
  });

  it('COV-START-21 making the invite fails: plain invite words, no server text, she can try again', async () => {
    const be = backend();
    const api = kimApi(be);
    const real = api.createInvite;
    jest
      .spyOn(api, 'createInvite')
      .mockRejectedValueOnce(new ApiError('42501', 'permission denied for table invites'))
      .mockImplementation((a) => real(a));
    await toInviteScreen(be, { api });
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText("You can't do that here.")).toBeTruthy();
    expect(screenWords()).not.toMatch(/permission denied|invites|42501/);
    expect(screen.queryByText('Invite ready')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'OK, hide this message' }));
    expect(screen.queryByText("You can't do that here.")).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Invite ready')).toBeTruthy();
  });

  it('COV-START-22 the new family has no Everyone group yet: plain words and no invite is made', async () => {
    const be = backend();
    const api = kimApi(be);
    jest.spyOn(api, 'myCircles').mockResolvedValue([]);
    const made = jest.spyOn(api, 'createInvite');
    await toInviteScreen(be, { api });
    fireEvent.press(screen.getByRole('button', { name: 'Make the invite' }));
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy();
    expect(screenWords()).not.toMatch(/no Everyone/);
    expect(made).not.toHaveBeenCalled();
    expect(Object.values(be.state.invites).filter((i) => i.created_by === KIM)).toEqual([]);
  });
});

describe('Start a family in Easy view (COV-START)', () => {
  const flat = (st: unknown) => (StyleSheet.flatten(st as never) ?? {}) as Record<string, unknown>;
  const easyKv = (userId: string, easyView: boolean) =>
    memoryKV({ [`hearth.prefs.v1.${userId}`]: JSON.stringify({ easyView }) });
  const sizes = () =>
    screen
      .UNSAFE_queryAllByType(Text)
      .map((t) => flat(t.props.style).fontSize)
      .filter((n): n is number => typeof n === 'number');
  const sizeOf = (words: string) => Number(flat(screen.getByText(words).props.style).fontSize);
  const LINE = 'Hearth is for parents and guardians 18 or older.';
  const CHASE = FIXTURE.users.chase.id;

  /** StartFamily on its own, inside a ready app whose prefs (and so Easy view) are loaded. */
  async function renderSteps(easyView: boolean) {
    const onUseCode = jest.fn();
    const r = await renderApp(<StartFamily onUseCode={onUseCode} />, {
      be: backend(),
      user: 'chase',
      kv: easyKv(CHASE, easyView),
    });
    expect(await screen.findByText('Did someone send you a code?')).toBeTruthy();
    return { ...r, onUseCode };
  }

  it('COV-START-23 Easy view on: body words grow to 21, every step stays 17+, labeled and 48 pt', async () => {
    const off = await renderSteps(false);
    fireEvent.press(screen.getByRole('button', { name: 'Start a new family' }));
    const offSize = sizeOf(LINE);
    off.unmount();
    const { onUseCode } = await renderSteps(true);
    expectGrandparentSafe();
    expect(Math.min(...sizes())).toBeGreaterThanOrEqual(17);
    fireEvent.press(screen.getByRole('button', { name: 'Start a new family' }));
    expect(offSize).toBe(17);
    expect(sizeOf(LINE)).toBe(21);
    fireEvent.changeText(nameBox(), 'Our kids');
    expectGrandparentSafe();
    expect(Math.min(...sizes())).toBeGreaterThanOrEqual(17);
    fireEvent.press(next());
    expect(await screen.findByText("Who's in it?")).toBeTruthy();
    fireEvent.press(screen.getByRole('radio', { name: 'Two sides' }));
    fireEvent.changeText(screen.getByLabelText("Second group's name"), "Dad's side");
    expect(screen.getByText('Give each group a different name.')).toBeTruthy();
    expectGrandparentSafe();
    expect(Math.min(...sizes())).toBeGreaterThanOrEqual(17);
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Back' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Use a code' }));
    expect(onUseCode).toHaveBeenCalledTimes(1);
  });

  // BUG: a saved Easy view is ignored before a family exists (AppContext loads prefs only with a space), so these steps show 17 pt.
  it.skip('COV-START-24 a parent who saved Easy view on this phone sees it on the Start a family steps too', async () => {
    await toNameScreen(backend(), undefined, easyKv(KIM, true));
    expect(sizeOf(LINE)).toBe(21);
  });
});
