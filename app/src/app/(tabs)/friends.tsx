import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { listFriends } from '@/lib/api';
import { colors, spacing } from '@/lib/theme';
import type { CircleMember } from '@yueju/shared';

/** 好友 tab: starred circle members (docs/02 §4.1). */
export default function FriendsScreen() {
  const router = useRouter();
  const [friends, setFriends] = useState<CircleMember[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setFriends(await listFriends());
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <View style={styles.container}>
      <Text style={styles.pageTitle}>好友</Text>
      <FlatList
        data={friends}
        keyExtractor={(item) => `${item.circleId}:${item.userId}`}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => router.push(`/friend/${item.userId}` as never)}
          >
            <Avatar nickname={item.user.nickname} size={44} />
            <View style={styles.rowBody}>
              <Text style={styles.rowTitle}>{item.user.nickname}</Text>
              <Text style={styles.rowSubtitle}>同圈成员 · 星标好友</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          !refreshing ? (
            <EmptyState
              icon="⭐"
              title="还没有星标好友"
              subtitle="在圈子成员列表中点击星标，把常联系的圈友标记为好友"
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.card,
  },
  rowBody: {
    flex: 1,
    marginLeft: spacing.md,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  rowSubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.subtext,
  },
  chevron: {
    fontSize: 22,
    color: colors.subtext,
  },
});
