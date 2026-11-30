// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { isPhoneOnly } from '../api/phone';
import { useApp } from '../state/AppContext';
import { useNav } from '../state/nav';
import { Button, Card, Loading, Screen, Txt } from '@holroyd/building-blocks/native';
import { InviteCodeEntry } from './InviteCodeEntry';
import { StartFamily } from './StartFamily';

/** Shown instead of a screen when the app isn't ready for it. Returns null when it is. */
export function AppGate() {
  const app = useApp();
  const nav = useNav();
  const [typing, setTyping] = useState(false);
  // Start a family (DEC-55): offered only when the server says this account may (switch on, in no family, under 3 today).
  const [canStart, setCanStart] = useState(false);
  const [starting, setStarting] = useState(false);
  const noSpace = app.status === 'noSpace';
  const api = app.deps.api;
  // START-ON-2: nobody starts a family while there is no way to reach Hearth (no help email in this build).
  const startable = canStart && !!app.deps.helpEmail;
  useEffect(() => {
    if (!noSpace) return;
    let live = true;
    api
      .canStartFamily()
      .then((ok) => {
        if (live) setCanStart(ok === true);
      })
      .catch(() => {
        if (live) setCanStart(false);
      });
    return () => {
      live = false;
    };
  }, [noSpace, api]);
  if (app.status === 'ready') return null;
  if (app.status === 'loading') {
    return (
      <View testID="app-loading" style={{ flex: 1 }}>
        <Screen scroll={false}>
          <Loading words="Opening Hearth…" />
        </Screen>
      </View>
    );
  }
  if (app.status === 'signedOut') {
    return (
      <Screen>
        <Txt variant="title1" role="header">
          Hearth
        </Txt>
        <Txt>Private photos for your family. Only people your family invites can see them.</Txt>
        <Card>
          <Txt variant="title2">New here?</Txt>
          <Txt>Your family sends an invite by text or email. Tap the link in it, or type its code here.</Txt>
          {typing ? <InviteCodeEntry /> : <Button label="I have an invite code" onPress={() => setTyping(true)} />}
        </Card>
        <Card>
          <Txt variant="title2">Been here before?</Txt>
          <Button label="Sign in" variant="secondary" onPress={() => nav.goSignIn()} />
        </Card>
      </Screen>
    );
  }
  // ENG-R1: signed in, but the family couldn't be read (no signal) and this phone has none saved.
  if (app.status === 'offline') {
    return (
      <Screen>
        <Card>
          <Txt variant="title2" role="header">
            Can't reach Hearth
          </Txt>
          <Txt>Check that your phone has Wi-Fi or a signal, then try again.</Txt>
          <Button label="Try again" onPress={() => void app.reload()} />
        </Card>
      </Screen>
    );
  }
  if (starting && startable) return <StartFamily onUseCode={() => setStarting(false)} />;
  return (
    <Screen>
      <Card>
        <Txt variant="title2" role="header">
          Almost there
        </Txt>
        <Txt>
          You're signed in, but you're not part of a family on Hearth yet. Type the invite code from your family's text
          or email.
        </Txt>
        <InviteCodeEntry />
        <Txt tone="muted">No code? Ask the person who invited you to send a new one.</Txt>
        {/* BETA-SMS-12: a relative who used to sign in by email isn't stranded in an empty text account. */}
        {isPhoneOnly(app.session) ? (
          <>
            <Txt>Signed in with email before?</Txt>
            <Button
              label="Use email instead"
              variant="secondary"
              onPress={() => {
                void app.signOut().then(() => nav.goSignIn({ with: 'email' }));
              }}
            />
          </>
        ) : null}
        {startable ? (
          <Button label="I'm a parent: start a family" variant="secondary" onPress={() => setStarting(true)} />
        ) : null}
        <Button label="Sign out of Hearth" variant="secondary" onPress={() => void app.signOut()} />
      </Card>
    </Screen>
  );
}
