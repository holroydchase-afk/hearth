// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useApp } from '../state/AppContext';
import { Txt, useTheme } from '@holroyd/building-blocks/native';

/** Thumbnail first (a small blurry preview), then the full photo. Words while loading. full={false}: the thumb only, sharp (a video's poster).
 *  compact (RD-63, R20): a small square says only "Loading…" (spoken by the spinner), never words that clip. */
export function MediaImage({
  postId,
  mediaId,
  style,
  fit = 'cover',
  full = true,
  compact = false,
  onBlack = false,
}: {
  postId: string;
  mediaId: string;
  style?: StyleProp<ViewStyle>;
  fit?: 'cover' | 'contain';
  full?: boolean;
  compact?: boolean;
  /** VIEWER-14: on the full-screen viewer's black backdrop, the loading words and spinner are white. */
  onBlack?: boolean;
}) {
  const { media } = useApp();
  const { c } = useTheme();
  const [thumb, setThumb] = useState<string | null>(null);
  const [display, setDisplay] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads data and resets its state when the id changes; a keyed remount would change when the old picture clears, so the refactor waits for a phone check (TRACKER R113) (Nov 26)
    setThumb(null);
    setDisplay(null);
    setFailed(false);
    if (!media) return;
    media
      .uri(postId, mediaId, 'thumb')
      .then((u) => alive && setThumb(u))
      .catch(() => {});
    if (full)
      media
        .uri(postId, mediaId, 'display')
        .then((u) => alive && setDisplay(u))
        .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [media, postId, mediaId, full]);

  const uri = display ?? thumb;
  return (
    <View style={[styles.box, { backgroundColor: c.photo }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          resizeMode={fit}
          blurRadius={display || !full ? 0 : 6}
          style={StyleSheet.absoluteFill}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={styles.center}>
          {failed ? (
            <Txt tone="muted" style={onBlack ? ON_BLACK : undefined}>
              {compact ? "Can't show" : "This photo can't be shown right now."}
            </Txt>
          ) : compact ? (
            <ActivityIndicator color={onBlack ? ON_BLACK.color : c.muted} accessibilityLabel="Loading" />
          ) : (
            <>
              <ActivityIndicator color={onBlack ? ON_BLACK.color : c.muted} />
              <Txt tone="muted" style={onBlack ? ON_BLACK : undefined}>
                Loading the photo…
              </Txt>
            </>
          )}
        </View>
      )}
    </View>
  );
}

const ON_BLACK = { color: '#FFFFFF' } as const;

const styles = StyleSheet.create({
  box: { width: '100%', overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 },
});
