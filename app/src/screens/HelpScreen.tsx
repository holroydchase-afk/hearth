// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Help (UX-REVIEW #11-#15): Call Chase first. RD-15: a row in More for everyone. GUX-R10: Bigger text and Light or
// dark are More's own rows, so Help doesn't repeat them.
import React from 'react';
import { DEMO_MODE } from '../demo/flags';
import { useApp } from '../state/AppContext';
import { BackButton, Button, GroupedSection, Screen, Txt } from '@holroyd/building-blocks/native';
import { AppGate } from './AppGate';
import { ProblemDetailsCard } from './ProblemDetails';
import { DeleteAccount, HowToTell, Privacy, SignOut } from './Preferences';

export function HelpScreen({ onBack }: { onBack?: () => void } = {}) {
  const app = useApp();
  if (app.status !== 'ready') return <AppGate />;
  const who = app.helper;
  const phone = app.deps.helpPhone?.replace(/[^+\d]/g, '') || null;
  // START-ON-1 (PRIV-R7, GUX-R3): for everyone, the owner too. Only when this build has a help email, so never a
  // dead row. The mail carries a fixed subject only: no family, group or person.
  const emailBlock = app.deps.helpEmail ? (
    <GroupedSection>
      <Txt variant="title2" role="header">
        Something wrong?
      </Txt>
      <Txt>
        If something on Hearth looks wrong, or someone is using it to upset or hurt people, tell us. A person reads
        every email.
      </Txt>
      <Button
        variant="quiet"
        label="Email Hearth"
        icon={{ sf: 'envelope', md: 'mail' }}
        onPress={() =>
          void app.deps.openUrl(
            `mailto:${app.deps.helpEmail}?subject=${encodeURIComponent('Something wrong on Hearth')}`,
          )
        }
        style={{ alignSelf: 'flex-start' }}
      />
      {/* GUX-R1: the address in words too, for a phone with no mail app (the tap would do nothing) and for
              Bebar writing from her computer or reading it aloud over the phone. */}
      <Txt selectable>{`Our address is ${app.deps.helpEmail}.`}</Txt>
    </GroupedSection>
  ) : null;
  return (
    <Screen>
      {onBack ? <BackButton to="More" onPress={onBack} /> : null}
      <Txt variant="title1" role="header">
        Help
      </Txt>
      {/* GUX-R10: name the person who invited her, and show the number too. The owner set the family up, so no
          "ask someone" line for him. Bigger text and Light or dark live in More now, not here. */}
      {app.space?.role === 'owner' ? (
        // STATES-21: the owner has no one to call; say what to do, with Hearth's address right under it when set.
        <>
          <GroupedSection>
            <Txt variant="title2" role="header">
              If something isn't working
            </Txt>
            <Txt>
              Check your Wi-Fi or signal and tap Try again. Photos you sent are saved on your phone until they go
              through.
            </Txt>
          </GroupedSection>
          {emailBlock}
        </>
      ) : (
        // STATES-20/22/23: "Who to call" first; drawn from what the phone already has, no network call. The number
        // shows only when this build says it is the inviter's (EXPO_PUBLIC_HELP_PHONE_IS_INVITERS); the name always does.
        <GroupedSection>
          <Txt variant="title2" role="header">
            Who to call
          </Txt>
          {who && phone && app.deps.helpPhoneIsInviters ? (
            <>
              <Txt>{`${who} can help.`}</Txt>
              <Txt>{`Their number is ${app.deps.helpPhone}.`}</Txt>
              <Button
                variant="quiet"
                label={`Call ${who}`}
                icon={{ sf: 'phone', md: 'call' }}
                onPress={() => void app.deps.openUrl(`tel:${phone}`)}
                style={{ alignSelf: 'flex-start' }}
              />
            </>
          ) : (
            <Txt>{`Ask ${who ?? 'the person who invited you'} for help.`}</Txt>
          )}
        </GroupedSection>
      )}
      <HowToTell />
      <Privacy who={who} />
      {app.space?.role === 'owner' ? null : emailBlock}
      <ProblemDetailsCard />
      {/* TD-UX-R5: like Me (DEMO-8), the no-login demo has no way back in after signing out. */}
      {DEMO_MODE ? null : (
        <>
          <SignOut />
          <DeleteAccount />
        </>
      )}
    </Screen>
  );
}
