// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// aes-256-gcm-chunked-v1 media sealing now lives in Building Blocks /crypto (SPEC-BB-MEDIA); the format is unchanged.
export {
  ENC_SCHEME,
  CHUNK_SIZE,
  encryptedSize,
  encryptMedia,
  decryptMedia,
  encryptMediaAsync,
  decryptMediaAsync,
} from '@holroyd/building-blocks/crypto';
