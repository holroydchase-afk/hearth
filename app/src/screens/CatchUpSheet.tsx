// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// CATCHUP-2..6, 12, 15, 16 (docs/product/SPEC-CATCHUP.md, DEC-95): the bottom sheet that catches a relative up, once,
// on opening: "4 new since Tuesday", "From Mom and Pawpaw", one post at a time ("1 of 4"), a filled full-width
// Next photo (Done on the last) and a plain Not now. It knows nothing about Gallery or Feed. Android back = Not now.
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { FeedPost } from '../api/HearthApi';
import { newSinceDay } from '../feed/newForYou';
import { useFeed } from '../state/AppContext';
import { Button, RADIUS, SPACE, Txt, useTheme } from '@holroyd/building-blocks/native';
import { andList } from '../ui/format';
import { useTabBarSpace } from '../ui/tabBarSpace';
import { PostCard } from './PostCard';

export function CatchUpSheet({
  posts,
  since,
  onNotNow,
  onDone,
}: {
  posts: FeedPost[];
  since: string;
  onNotNow: () => void;
  onDone: () => void;
}) {
  const state = useFeed();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  // CATCHUP-21: on the web the tab bar floats over the screen; the sheet sits above it (0 where the bar is the phone's own).
  const barSpace = useTabBarSpace();
  const [at, setAt] = useState(0);
  // CATCHUP-12: a post I can no longer see behaves as "not found": it is skipped and the counts shrink to what shows.
  const visible = posts.map((p) => state.posts.find((x) => x.post_id === p.post_id)).filter((p): p is FeedPost => !!p);
  const step = Math.min(at, visible.length - 1);
  const post = visible[step];
  const last = step >= visible.length - 1;
  // CATCHUP-5: one close per sheet, however many taps land in the same frame.
  const closed = useRef(false);
  const notNow = () => {
    if (closed.current) return;
    closed.current = true;
    onNotNow();
  };
  const done = () => {
    if (closed.current) return;
    closed.current = true;
    onDone();
  };
  const notNowRef = useRef(notNow);
  useEffect(() => {
    notNowRef.current = notNow;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      notNowRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);
  const empty = !post;
  useEffect(() => {
    if (empty) notNowRef.current();
  }, [empty]);
  if (!post) return null;

  const day = newSinceDay(since);
  const heading = day === 'today' ? `${visible.length} new today` : `${visible.length} new since ${day}`;
  return (
    <View testID="catch-up-sheet" style={StyleSheet.absoluteFill}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: c.ink, opacity: 0.35 }]} pointerEvents="none" />
      <View
        testID="catch-up-panel"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: barSpace,
          top: '12%',
          backgroundColor: c.bg,
          borderTopLeftRadius: RADIUS.photo,
          borderTopRightRadius: RADIUS.photo,
          overflow: 'hidden',
        }}
      >
        {/* The post scrolls; the two buttons stay at the bottom, outside the scroll (CATCHUP-15). */}
        <ScrollView
          key={post.post_id}
          testID="catch-up-scroll"
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: SPACE.lg, gap: SPACE.lg, paddingBottom: SPACE.lg }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ paddingHorizontal: SPACE.lg, gap: SPACE.sm }}>
            <Txt variant="title2" role="header">
              {heading}
            </Txt>
            <Txt tone="muted">{`From ${andList(visible.map((p) => p.author_name))}`}</Txt>
            <Txt>Tap Next photo to see them.</Txt>
            <Txt emphasized>{`${step + 1} of ${visible.length}`}</Txt>
          </View>
          <PostCard post={post} />
        </ScrollView>
        <View
          style={{
            gap: SPACE.sm,
            paddingHorizontal: SPACE.lg,
            paddingTop: SPACE.md,
            paddingBottom: SPACE.md + (barSpace > 0 ? 0 : insets.bottom), // the floating bar already clears the home indicator
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: c.line,
            backgroundColor: c.bg,
          }}
        >
          <Button
            label={last ? 'Done, back to the Gallery' : 'Next photo, the next new one'}
            text={last ? 'Done' : 'Next photo'}
            style={{ alignSelf: 'stretch' }}
            onPress={() => (last ? done() : setAt(step + 1))}
          />
          <Button
            variant="quiet"
            label="Skip these, close and see the Gallery"
            text="Skip these"
            style={{ alignSelf: 'stretch' }}
            onPress={notNow}
          />
        </View>
      </View>
    </View>
  );
}
