// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// DEMO-BAR (intake #82, pm-tools docs/DEMO-BANNER.md): the studio demo bar. A slim Demo bar with the
// way back, a Demo badge and Details; Details opens a drawer with the standard copy, Grandma Jo's view
// (DEMO-10), Reset demo (asks first) and the way back to the portfolio.
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { FIXTURE, FakeBackend } from '../../api/fake/FakeBackend';
import { type OS, paletteFor } from '@holroyd/building-blocks/native';
import { DemoBar, PORTFOLIO_URL } from '../DemoBar';
import { seedDemo } from '../seed';

const light = paletteFor(Platform.OS as OS, false);
const pic = async () => ({ display: new Uint8Array(10), thumb: new Uint8Array(5), width: 4, height: 3 });
const COPY =
  'This is the real Hearth, running on made-up sample data. Anything you change is saved only in this browser and is never sent anywhere. Reset demo puts the sample data back.';

async function setup(restored = false) {
  const be = FakeBackend.withFixture({ joIsMember: true });
  await seedDemo(be, pic);
  const reload = jest.fn();
  const startOver = jest.fn();
  const open = jest.fn();
  render(<DemoBar be={be} reload={reload} startOver={startOver} open={open} restored={restored} />);
  return { be, reload, startOver, open };
}
const toggle = (expanded: boolean) => screen.getByRole('button', { name: 'Demo details', expanded });

describe('DEMO-BAR studio demo bar', () => {
  it('DEMO-BAR collapsed on load: back link, Demo badge, Sample data, Details; no drawer', async () => {
    const { open } = await setup();
    expect(toggle(false)).toBeTruthy();
    expect(screen.getByText('DEMO')).toBeTruthy();
    expect(screen.getByText(/^Sample data/)).toBeTruthy();
    expect(screen.getByText('Details')).toBeTruthy();
    expect(screen.queryByText(COPY)).toBeNull();
    fireEvent.press(screen.getByRole('link', { name: 'Back to the portfolio' }));
    expect(open).toHaveBeenCalledWith(PORTFOLIO_URL);
  });

  it('DEMO-LINK-1 every way back opens the Hearth case study on the current portfolio, not the old family-photos page', () => {
    expect(PORTFOLIO_URL).toBe('https://chaseholroyd.com/#p-hearth');
  });

  it('DEMO-LINK-2 the Demo badge reads DEMO, not small caps that render as DEмо', async () => {
    await setup();
    const t = screen.getByText(/^demo$/i);
    const flat = Object.assign({}, ...[t.props.style].flat(Infinity).filter(Boolean));
    expect(flat.fontVariant ?? []).not.toContain('small-caps');
  });

  it('DEMO-BAR is a named region, at most 48 px tall, on the card surface', async () => {
    await setup();
    const bar = screen.getByTestId('demo-bar');
    expect(bar.props.role ?? bar.props.accessibilityRole).toMatch(/region|summary/);
    expect(bar.props['aria-label'] ?? bar.props.accessibilityLabel).toBe('Demo');
    const row = StyleSheet.flatten(screen.getByTestId('demo-bar-row').props.style);
    expect(row.minHeight).toBeGreaterThanOrEqual(44);
    expect(row.maxHeight).toBeLessThanOrEqual(48);
    expect(StyleSheet.flatten(bar.props.style).backgroundColor).toBe(light.surface);
  });

  it("DEMO-BAR the note follows the bar's own width, not the window (the laptop frame is phone-wide)", async () => {
    await setup();
    fireEvent(screen.getByTestId('demo-bar'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 430, height: 48 } },
    });
    expect(screen.getByText('Sample data')).toBeTruthy();
    fireEvent(screen.getByTestId('demo-bar'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 48 } },
    });
    expect(screen.queryByText(/^Sample data/)).toBeNull();
  });

  it("DEMO-BAR Reset demo is a pill like the drawer's other button", async () => {
    await setup();
    fireEvent.press(toggle(false));
    expect(
      StyleSheet.flatten(screen.getByRole('button', { name: 'Reset demo' }).props.style).borderRadius,
    ).toBeGreaterThanOrEqual(24);
  });

  it('DEMO-BAR the badge is outlined in the body text color, never the accent', async () => {
    await setup();
    const badge = StyleSheet.flatten(screen.getByTestId('demo-badge').props.style);
    expect(badge.borderColor).toBe(light.ink);
    expect(badge.backgroundColor ?? 'transparent').toBe('transparent');
    expect([badge.borderColor, badge.backgroundColor]).not.toContain(light.accent);
  });

  it('DEMO-BAR Details opens the drawer with the standard copy, and closes it again', async () => {
    await setup();
    fireEvent.press(toggle(false));
    expect(toggle(true)).toBeTruthy();
    expect(screen.getByText(COPY)).toBeTruthy();
    fireEvent.press(toggle(true));
    expect(screen.queryByText(COPY)).toBeNull();
  });

  it('DEMO-BAR Reset demo asks first; Keep changes nothing, Reset starts over', async () => {
    const { startOver } = await setup();
    fireEvent.press(toggle(false));
    fireEvent.press(screen.getByRole('button', { name: 'Reset demo' }));
    expect(screen.getByText('Put the sample data back? Your changes will be lost.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Keep' }));
    expect(startOver).not.toHaveBeenCalled();
    expect(screen.queryByText(/Put the sample data back/)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Reset demo' }));
    fireEvent.press(screen.getByRole('button', { name: 'Reset' }));
    expect(startOver).toHaveBeenCalledTimes(1);
  });

  it('DEMO-BAR after a reset the drawer opens once and says Sample data restored.', async () => {
    await setup(true);
    expect(toggle(true)).toBeTruthy();
    expect(screen.getByText('Sample data restored.')).toBeTruthy();
  });

  it('DEMO-BAR the drawer leads back to the portfolio in full', async () => {
    const { open } = await setup();
    fireEvent.press(toggle(false));
    fireEvent.press(screen.getByRole('link', { name: 'Back to the Hearth case study' }));
    expect(open).toHaveBeenCalledWith(PORTFOLIO_URL);
  });

  // Updated Nov 24 (T45 DEMO-NAMES-2): the demo parent is Graham (was Kevin, DEC-82; Chase, UX-R12).
  it("DEMO-10 DEMO-PHOTO-10 DEMO-NAMES-2 the drawer switches to Grandma Jo's view and back to Graham's in one tap", async () => {
    const { be, reload } = await setup();
    fireEvent.press(toggle(false));
    expect(screen.getByText("You're Graham, a parent.")).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'See it as Grandma Jo, the photos she sees' }));
    expect(be.state.appSession).toBe(FIXTURE.users.jo.id);
    expect(reload).toHaveBeenCalledTimes(1);
    screen.unmount();
    render(<DemoBar be={be} reload={reload} startOver={jest.fn()} open={jest.fn()} />);
    fireEvent.press(toggle(false));
    expect(screen.getByText(/You're Grandma Jo/)).toBeTruthy();
    expect(screen.getByText("Back to Graham's view")).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: "Back to Graham's view, the parent" }));
    expect(be.state.appSession).toBe(FIXTURE.users.chase.id);
  });

  it('DEMO-PHOTO-9 no word in the demo bar or its drawer says "Chase", as the parent or as Grandma Jo', async () => {
    const { be } = await setup();
    const words = (): string[] => {
      const out: string[] = [];
      const walk = (n: unknown): void => {
        if (n == null) return;
        if (typeof n === 'string') {
          out.push(n);
          return;
        }
        if (Array.isArray(n)) {
          n.forEach(walk);
          return;
        }
        const node = n as { props?: Record<string, unknown>; children?: unknown };
        for (const k of ['accessibilityLabel', 'aria-label', 'accessibilityHint', 'title']) {
          const v = node.props?.[k];
          if (typeof v === 'string') out.push(v);
        }
        walk(node.children);
      };
      walk(screen.toJSON());
      return out;
    };
    fireEvent.press(toggle(false));
    expect(words().filter((w) => /Chase/.test(w))).toEqual([]);
    screen.unmount();
    be.state.appSession = FIXTURE.users.jo.id;
    render(<DemoBar be={be} reload={jest.fn()} startOver={jest.fn()} open={jest.fn()} />);
    fireEvent.press(toggle(false));
    expect(words().filter((w) => /Chase/.test(w))).toEqual([]);
  });

  // GUX-DP-AC6 (grandparent-ux, Nov 24): Grandma Jo's view says who she is in the family, not a role label.
  it("GUX-DP-AC6 DEMO-NAMES-2 Grandma Jo's view reads \"You're Grandma Jo, Graham's mom.\"", async () => {
    const { be } = await setup();
    be.state.appSession = FIXTURE.users.jo.id;
    screen.unmount();
    render(<DemoBar be={be} reload={jest.fn()} startOver={jest.fn()} open={jest.fn()} />);
    fireEvent.press(toggle(false));
    expect(screen.getByText("You're Grandma Jo, Graham's mom.")).toBeTruthy();
    expect(screen.queryByText(/a grandparent\./)).toBeNull();
  });

  it('DEMO-PHOTO-14 Details carries the photo credit line once', async () => {
    await setup();
    fireEvent.press(toggle(false));
    expect(screen.getAllByText('Sample photos: Pexels (Elly Fairytale, Yan Krukov)')).toHaveLength(1);
  });
});
