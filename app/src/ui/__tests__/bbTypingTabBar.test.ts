// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// BBI-14, BBI-15 (docs/product/SPEC-BB-SMALL.md, R129): typing and tabBarSpace are Building Blocks' code.
describe('BBI-14 ui/typing is Building Blocks /native typing', () => {
  const bb = () => require('@holroyd/building-blocks/native');
  const mine = () => require('../typing');
  it.each(['SHOW_AGAIN_MS', 'useTyping', 'useTypingField'])('BBI-14 %s is BB', (k) => {
    expect(mine()[k]).toBe(bb()[k]);
  });
  it('BBI-14 the show-again delay is short enough to feel instant (at most 500 ms)', () => {
    expect(mine().SHOW_AGAIN_MS).toBeGreaterThan(0);
    expect(mine().SHOW_AGAIN_MS).toBeLessThanOrEqual(500);
  });
});

describe('BBI-15 ui/tabBarSpace is Building Blocks /native tabBarSpace', () => {
  const bb = () => require('@holroyd/building-blocks/native');
  const mine = () => require('../tabBarSpace');
  it.each(['TAB_BAR_FLOAT_SPACE', 'TabBarSpaceContext', 'useTabBarSpace'])('BBI-15 %s is BB', (k) => {
    expect(mine()[k]).toBe(bb()[k]);
  });
  it('BBI-15 the floating bar space is still 96 and the default context is 0', () => {
    expect(mine().TAB_BAR_FLOAT_SPACE).toBe(96);
    expect(mine().TabBarSpaceContext._currentValue).toBe(0);
  });
});
