// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Chase Holroyd
// OPEN-1..8 (docs/product/SPEC-OPENING.md, DEC-58) and RD-19..RD-21 (SPEC-REDESIGN 1c): New for you at the top of
// Gallery, and the new posts one at a time (oldest first) with Next, Previous and "Back to Gallery" (DS-4, no swipe
// needed). The only number is the "N new" chip (RD-19, Chase Nov 15); no "unread" (A1, A2).
// GUX-R1/R2/R7/R8 (OPEN-12): Next never moves; no tiles without a ready photo. UX-R2: one bottom bar for the steps.
import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { FeedPost } from '../api/HearthApi';
import { newSinceDay } from '../feed/newForYou';
import { useFeed } from '../state/AppContext';
import {
  BackButton,
  Button,
  MIN_TARGET,
  photoShadow,
  RADIUS,
  SPACE,
  Txt,
  useTheme,
} from '@holroyd/building-blocks/native';
import { andList, shortDate } from '../ui/format';
import { MediaImage } from './MediaImage';
import { PostCard } from './PostCard';
import { useTabBarSpace } from '../ui/tabBarSpace';

/** Tile size for the sideways row: large (about 60% of the screen), never under 140 or over 260. */
const tileSide = (screenWidth: number) => Math.max(140, Math.min(260, Math.round(screenWidth * 0.6)));

/** RD-19..RD-21 (1c): "New for you" with See all, a sideways row of large photo tiles (12 pt corners, RD-8; the
 *  first carries a solid accent "N new" chip, N = photos), then the sender line "From Alex since
 *  Wednesday" (OPEN-2's day rules). Any tile or See all opens the walk at the oldest new post. No group names. */
export function NewForYouRow({ posts, since, onSee }: { posts: FeedPost[]; since: string; onSee: () => void }) {
  const { c, dark } = useTheme();
  const { width } = useWindowDimensions();
  const side = tileSide(width);
  // GUX-R6 / OPEN-12: only photos that are ready make tiles; the words and See all stay either way.
  const tiles = posts.flatMap((p) =>
    p.media
      .filter((m) => m.status === 'ready')
      .map((m) => ({ postId: p.post_id, mediaId: m.media_id, from: `${p.author_name}, ${shortDate(p.published_at)}` })),
  );
  const count = `${tiles.length} new`;
  return (
    <View testID="new-for-you" style={{ gap: SPACE.sm }}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: SPACE.sm,
        }}
      >
        <Txt variant="title2" role="header">
          New for you
        </Txt>
        {/* UX-R38/R39: 16 pt side padding pulled back by 16, so the box ends at the screen edge and the words sit on the
            16 pt gutter; still 48 pt to tap. */}
        <Button
          variant="quiet"
          label="See all the new photos, one at a time"
          text="See all"
          onPress={onSee}
          style={{ paddingHorizontal: SPACE.lg, marginRight: -SPACE.lg, minHeight: MIN_TARGET }}
        />
      </View>
      {tiles.length ? (
        // RD-88: 8 pt more room above and below inside the scroll (and 8 pt less margin outside it), so the photos'
        // shadows aren't cut off and the tiles stay where they were.
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: SPACE.md, paddingVertical: SPACE.sm }}
          style={{ marginHorizontal: -SPACE.lg, marginVertical: -SPACE.sm }}
        >
          <View style={{ width: SPACE.lg - SPACE.md }} />
          {tiles.map((t, i) => (
            <View
              key={t.mediaId}
              style={[{ width: side, height: side, borderRadius: RADIUS.medium }, photoShadow(dark)]}
            >
              <Pressable
                testID={`new-tile-${t.mediaId}`}
                accessibilityRole="button"
                accessibilityLabel={`${i === 0 ? `${count}. ` : ''}New photo from ${t.from}. Start the new photos`}
                onPress={onSee}
                style={{
                  width: side,
                  height: side,
                  borderRadius: RADIUS.medium,
                  overflow: 'hidden',
                  backgroundColor: c.photo,
                }}
              >
                <MediaImage postId={t.postId} mediaId={t.mediaId} fit="cover" full={false} style={{ flex: 1 }} />
                {i === 0 ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: SPACE.sm,
                      left: SPACE.sm,
                      backgroundColor: c.accent,
                      borderRadius: 12,
                      paddingHorizontal: SPACE.md,
                      paddingVertical: SPACE.xs,
                    }}
                  >
                    <Txt variant="headline" style={{ color: c.accentInk }}>
                      {count}
                    </Txt>
                  </View>
                ) : null}
              </Pressable>
            </View>
          ))}
          <View style={{ width: SPACE.lg - SPACE.md }} />
        </ScrollView>
      ) : null}
      {/* RD-20 / DEC-61 (Chase, Nov 16: "that is messy"): only the sender line; the tiles and See all are the way in. */}
      <Txt tone="muted">
        {fromLine(
          since,
          posts.map((p) => p.author_name),
        )}
      </Txt>
    </View>
  );
}

/** RD-20 (QA-R3): "From Chase and Alex today"; earlier days "From Alex since yesterday|Wednesday|Nov 3" (OPEN-2). */
export function fromLine(since: string, names: string[]): string {
  const day = newSinceDay(since);
  const who = andList(names);
  return day === 'today' ? `From ${who} today` : `From ${who} since ${day}`;
}

/** OPEN-7/8: one new post at a time, in place of Photos. Next reads Done on the last and returns to Photos. */
export function OneAtATime({
  postIds,
  onClose,
  onDone,
}: {
  postIds: string[];
  onClose: () => void;
  /** GUX-R7: Done on the last one: she has seen them all, so New for you lets them go. Defaults to onClose. */
  onDone?: () => void;
}) {
  const state = useFeed();
  const { c } = useTheme();
  const under = useTabBarSpace(); // RD-109: the walk's bar sits above the web's floating tab bar
  const [at, setAt] = useState(0);
  const posts = postIds.map((id) => state.posts.find((p) => p.post_id === id)).filter((p): p is FeedPost => !!p);
  const step = Math.min(at, posts.length - 1);
  const post = posts[step];
  const last = step >= posts.length - 1;
  // GUX-R7: the count always says what it counts.
  const heading = `New photos: ${step + 1} of ${posts.length}`;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  useEffect(() => {
    if (!post) onClose();
  }, [post, onClose]);
  if (!post) return null;

  // UX-R2 (RD-36): the post scrolls; Previous and Next photo (Done on the last) share one bar pinned at the bottom,
  // outside the scroll, with a hairline on top, like a toolbar. Previous is always there, off on the first.
  // UX-R8 (RD-40): the post runs edge to edge, so the heading, avatar row, title, caption and reactions share one
  // 16 pt left edge. UX-R9 (RD-41): the accent is only on Next photo; "‹ Gallery" and Options are ink.
  return (
    <SafeAreaView
      testID="new-one-at-a-time"
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.bg }}
    >
      {/* UX-R1: on iPhone the scroll and the bar rise above the keyboard; the web build handles it in ui/typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: SPACE.lg, gap: SPACE.lg, paddingBottom: SPACE.xxl }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ paddingHorizontal: SPACE.lg, gap: SPACE.lg }}>
            <BackButton to="Gallery" ink onPress={onClose} />
            <Txt variant="title2" role="header" label={heading}>
              {heading}
            </Txt>
          </View>
          <PostCard key={post.post_id} post={post} />
        </ScrollView>
        <View
          testID="walk-bar"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: SPACE.md,
            paddingHorizontal: SPACE.lg,
            paddingVertical: SPACE.sm,
            paddingBottom: SPACE.sm + under,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: c.line,
            backgroundColor: c.bg,
          }}
        >
          <Button
            label="Previous new photo"
            text="Previous"
            variant="secondary"
            disabled={step === 0}
            onPress={() => setAt(Math.max(0, step - 1))}
          />
          <View style={{ flex: 1 }} />
          <Button
            variant="tinted"
            label={last ? 'Done, back to Gallery' : 'Next photo, the next new one'}
            text={last ? 'Done' : 'Next photo'}
            style={{ alignSelf: 'center' }}
            onPress={() => (last ? (onDone ?? onClose)() : setAt(step + 1))}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
