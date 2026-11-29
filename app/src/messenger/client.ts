// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Hearth's side of the messenger (docs/product/SPEC-MESSENGER.md). The MLS engine is the shared library in
// @holroyd/building-blocks/messenger; this file plugs in what is Hearth's own:
//   * the relay and roster are migration 0015's RPCs (a chat is a group or event; its people are the group's
//     members plus the parents, REPLY-10), and 23505 from chat_send means another phone took the epoch (MSG-5);
//   * storage is secureSessionStorage (AES-GCM, key in SecureStore), randomness is getRandomValues only (S17).
// Storage keys are unchanged ("chat.identity.<user>", "chat.group.<user>.<circle>"), so phones keep their chats.
import {
  memoryStore,
  Messenger,
  type MessengerLine,
  type Relay,
  type Roster,
  type Store,
  type MessengerView,
} from '@holroyd/building-blocks/messenger';
import type { HearthApi } from '../api/HearthApi';
import { isApiError } from '../api/HearthApi';
import { randomBytes } from '../crypto/random';
import { secureSessionStorage } from '../platform/secureSession';

export type ChatLine = MessengerLine;
export type ChatView = MessengerView;
export type ChatStore = Store;
export { memoryStore };

export function hearthRelay(api: HearthApi): Relay & Roster {
  return {
    publishDevice: (key, packages) => api.chatPublishDevice(key, packages),
    keyPackageCount: () => api.chatKeyPackageCount(),
    start: (circle) => api.chatStart(circle),
    claim: (circle, users) => api.chatClaim(circle, users),
    send: (circle, kind, epoch, body, recipient) => api.chatSend(circle, kind, epoch, body, recipient),
    fetch: (circle, after, limit) => api.chatFetch(circle, after, limit),
    members: (circle) => api.chatRoster(circle),
  };
}

/** Bumped at sign-out: every chat opened before it stops reading and writing its store. */
let generation = 0;

/**
 * PRIV-WEB-R5 (WEB-APP-6): stops every open chat's store before sign-out clears it, so a save still in flight
 * (a poll mid-fetch) can't seal chat.* values again after the wipe. Chats opened after the next sign-in work.
 */
export function stopChats(): void {
  generation += 1;
}

/** The store as one chat sees it: once stopChats() runs, reads find nothing and writes are dropped. */
function gated(store: ChatStore): ChatStore {
  const mine = generation;
  const live = () => mine === generation;
  return {
    getItem: (k) => (live() ? store.getItem(k) : Promise.resolve(null)),
    setItem: (k, v) => (live() ? store.setItem(k, v) : Promise.resolve()),
    removeItem: (k) => (live() ? store.removeItem(k) : Promise.resolve()),
  };
}

export class ChatClient extends Messenger {
  constructor(api: HearthApi, me: string, store: ChatStore = secureSessionStorage) {
    const relay = hearthRelay(api);
    super({
      relay,
      roster: relay,
      store: gated(store),
      me,
      random: randomBytes,
      isEpochConflict: (e) => isApiError(e) && e.code === '23505',
    });
  }
}
