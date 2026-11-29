// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Push wiring. Without an EAS projectId (no credentials here) every call is a no-op.
// Payloads never carry captions, names of children or image URLs (BETA-NOTIFY-2):
// the only field we read is data.post_id. The logic lives in Building Blocks; Hearth passes in its own peers.
import { createPush, type NotificationsLike, type PushStatus } from '@holroyd/building-blocks/platform';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export type { PushStatus };

const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;

const push = createPush({
  projectId: extra?.eas?.projectId ?? null,
  platformOs: Platform.OS,
  notifications: Notifications as unknown as NotificationsLike,
  dataKey: 'post_id',
});

/** HIG-1: what the phone says about notices, without asking. 'off': push isn't set up here (web, no project). */
export const pushStatus = (): Promise<PushStatus> => push.pushStatus();

/** Returns an Expo push token, or null when push is not configured or not allowed.
 *  HIG-1: the phone's "Allow notifications?" shows only with ask: true (the Photos card's button), never at launch. */
export const registerForPush = (o: { ask?: boolean } = {}): Promise<string | null> => push.register(o);

/** AE-10: call back with (post id, time the phone got the notice) for each notice seen. */
export const listenForArrivals = (onArrival: (postId: string, at: number) => void): (() => void) =>
  push.listenForArrivals(onArrival);

/** Tapping a notice opens that post (BETA-NOTIFY-3). */
export const useNotificationTaps = (open: (postId: string) => void): void => push.useNotificationTaps(open);
