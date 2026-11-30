// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// NF-1 (RR-7): any link the app doesn't know. Plain words and one way back.
import React from 'react';
import { useNav } from '../state/nav';
import { Button, Card, Screen, Txt } from '@holroyd/building-blocks/native';

export function NotFoundScreen() {
  const nav = useNav();
  return (
    <Screen>
      <Card>
        <Txt variant="title2" role="header">
          We couldn't find that page.
        </Txt>
        <Txt>The link may be old or mistyped. Your photos are safe.</Txt>
        <Button variant="secondary" label="Go to Gallery" onPress={() => nav.goPhotos()} />
      </Card>
    </Screen>
  );
}
