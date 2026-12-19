// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// A system symbol for Hearth's own screens (Building Blocks draws its own inside its parts but does not export the
// drawing part): SF Symbol name on iPhone, Material Symbol name on Android and the web. Decorative: the words beside
// it, and the control's label, carry the meaning.
import { iconSize, type Icon } from '@holroyd/building-blocks/native';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { View, useWindowDimensions } from 'react-native';

export function SystemIcon({ icon, color, size = 22 }: { icon: Icon; color: string; size?: number }) {
  // HIG-11: symbols grow with the phone's text size, like the words beside them (up to LABEL_SCALE_CAP).
  const { fontScale } = useWindowDimensions();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView
        name={{ ios: icon.sf as never, android: icon.md as never, web: icon.md as never }}
        size={iconSize(size, fontScale)}
        tintColor={color}
      />
    </View>
  );
}
