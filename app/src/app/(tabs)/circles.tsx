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
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/api';
import { colors, radius, spacing } from '@/lib/theme';
import type { CircleOverview } from '@yueju/shared';

/** 圈子 tab: list of my circles with entry points to create/join. */
export default function CirclesScreen() {
  const router = useRouter();
  const [circles, setCircles] = useState<CircleOverview[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setCircles(await api.listCircles());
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
      <View style={styles.header}>
        <Text style={styles.pageTitle}>圈子</Text>
        <Pressable
          style={styles.headerButton}
          onPress={() => router.push('/create-circle' as never)}
        >
          <Text style={styles.headerButtonText}>＋ 建圈</Text>
        </Pressable>
      </View>

      <FlatList
        data={circles}
        keyExtractor={(item) => item.id}
        contentContainerStyle={circles.length === 0 ? styles.emptyList : undefined}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push(`/circle/${item.id}` as never)}
          >
            <View style={styles.cardIcon}>
              <Text style={styles.cardIconText}>👥</Text>
            </View>
            <View style={styles.cardBody}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardSubtitle}>
                {item.memberCount} 位成员 · 邀请码 {item.inviteCode}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          !refreshing ? (
            <EmptyState
              icon="🫂"
              title="还没有加入任何圈子"
              subtitle="圈子是EChat的基本单元，圈内成员可聊天、共享相册"
            >
              <Pressable
                style={styles.primaryButton}
                onPress={() => router.push('/join' as never)}
              >
                <Text style={styles.primaryButtonText}>输入邀请码加入</Text>
              </Pressable>
            </EmptyState>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
  },
  headerButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    paddingVertical: 8,
  },
  headerButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  emptyList: {
    flexGrow: 1,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
  },
  cardIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardIconText: {
    fontSize: 20,
  },
  cardBody: {
    flex: 1,
    marginLeft: spacing.md,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.subtext,
  },
  chevron: {
    fontSize: 22,
    color: colors.subtext,
  },
  primaryButton: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl * 2,
    paddingVertical: 12,
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
});
