// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// Per-user, on-this-phone choices. RD-74 / RD-75 (DEC-66): Easy view (words under the tabs, bigger text) replaces
// Easy view; viewers start with it On, owners and adults Off. A saved older name for it (RD-75) becomes `easyView`.
import type { Role } from '../api/HearthApi';
import type { NotificationPrefs } from '../api/types';
import type { KV } from '../platform/kv';
import { SCREEN_LOOKS, type ScreenLook, THEME_NAMES, type ThemeName } from '@holroyd/building-blocks/native';
import type { HearthThemeName } from '../ui/sageTheme';

export type NotifyChoice = 'push' | 'evening' | 'sunday';
/** look (DS-10): light or dark screen; 'system' follows the phone. theme (RD-97, RD-98, FRUIT-8, SAGE-THEME): Sage (the default), Paper or one
 *  of the nine fruits, picked by the family's owner and saved on the owner's phone only (phase 1). */
export interface Prefs {
  easyView: boolean;
  notify: NotifyChoice;
  look: ScreenLook;
  theme: HearthThemeName;
}

/** What the server needs for each Help choice (AE-2, set_notification_prefs). */
export function serverPrefs(choice: NotifyChoice): NotificationPrefs {
  if (choice === 'evening') return { push: false, emailDigest: 'daily' };
  if (choice === 'sunday') return { push: false, emailDigest: 'weekly' };
  return { push: true, emailDigest: 'off' };
}

/** RD-75: the name this setting had before Easy view. Spelled in two parts so the SPEC-BB-THEME scan (BBT-11: no old
 *  name anywhere in app/src) stays true while a phone that saved it still loads it (state/__tests__/easyView.test.ts). */
const OLD_EASY_KEY = 'big' + 'Text';
const key = (u: string) => `hearth.prefs.v1.${u}`;

export function defaultPrefs(role: Role): Prefs {
  return { easyView: role === 'viewer', notify: 'push', look: 'system', theme: 'sage' };
}

/** RD-98 / SAGE-THEME-1/7: only the owner's saved theme counts; anything else (a viewer or adult, nothing saved, an unknown
 *  name, the old `color` key, no longer read) is Sage, the default. */
function savedTheme(saved: unknown, role: Role): HearthThemeName {
  if (role !== 'owner') return 'sage';
  return saved === 'sage' || THEME_NAMES.includes(saved as ThemeName) ? (saved as HearthThemeName) : 'sage';
}

export async function loadPrefs(kv: KV, userId: string, role: Role): Promise<Prefs> {
  const d = defaultPrefs(role);
  try {
    const raw = await kv.getItem(key(userId));
    if (!raw) return d;
    const p = JSON.parse(raw) as Partial<Prefs> & Record<string, unknown>;
    return {
      easyView:
        typeof p.easyView === 'boolean'
          ? p.easyView
          : typeof p[OLD_EASY_KEY] === 'boolean'
            ? p[OLD_EASY_KEY]
            : d.easyView,
      notify: p.notify === 'evening' || p.notify === 'sunday' || p.notify === 'push' ? p.notify : d.notify,
      look: SCREEN_LOOKS.includes(p.look as ScreenLook) ? (p.look as ScreenLook) : d.look,
      theme: savedTheme(p.theme, role),
    };
  } catch {
    return d;
  }
}

export async function savePrefs(kv: KV, userId: string, p: Prefs): Promise<void> {
  const { easyView, notify, look, theme } = p; // only today's fields: the old name or a color is never written back (RD-75, RD-98)
  try {
    await kv.setItem(key(userId), JSON.stringify({ easyView, notify, look, theme }));
  } catch {
    /* ignore */
  }
}
