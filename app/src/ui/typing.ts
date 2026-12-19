// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// UX-R1 / RD-35 (P0): while any text field is focused, Hearth's tab bar steps aside so the keyboard never covers the
// field. The store is Building Blocks' (BBI-14, R129); Hearth keeps this path so callers are unchanged.
export { SHOW_AGAIN_MS, useTyping, useTypingField } from '@holroyd/building-blocks/native';
