import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from '@/components/avatar';
import { api, listFriends } from '@/lib/api';
import { colors, radius, spacing } from '@/lib/theme';
import type { CircleMember, User } from '@yueju/shared';

/**
 * Friend detail (docs/02 §4.1). M3 adds the shared timeline with
 * milestone reminders (认识 1000 天 / 一起的第 N 个局).
 */
export default function FriendDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [friend, setFriend] = useState<User | null>(null);
  const [starredIn, setStarredIn] = useState<string[]>([]);
  const [joinedDays, setJoinedDays] = useState<number | null>(null);

  const load = useCallback(async () => {
    const friends = await listFriends();
    const rows = friends.filter((member) => member.userId === id);
    if (rows[0]) {
      setFriend(rows[0].user);
      setStarredIn(rows.map((row) => row.circleId));
      const joinedAt = rows
        .map((row) => new Date(row.joinedAt).getTime())
        .sort((a, b) => a - b)[0];
      if (joinedAt) {
        setJoinedDays(Math.floor((Date.now() - joinedAt) / 86_400_000));
      }
    }
  }, [id]);

  useEffect(() => {
    void load().catch(() => Alert.alert('加载失败', '请稍后重试'));
  }, [load]);

  if (!friend) return <View style={styles.container} />;

  const message = () => router.push(`/chat/direct:${friend.id}` as never);

  const unstar = () => {
    Alert.alert('取消星标', `将 ${friend.nickname} 从好友中移除`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移除',
        style: 'destructive',
        onPress: async () => {
          for (const circleId of starredIn) {
            await api.starMember(circleId, friend.id, false).catch(() => undefined);
          }
          router.back();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.profile}>
        <Avatar nickname={friend.nickname} size={72} />
        <Text style={styles.nickname}>{friend.nickname}</Text>
        {joinedDays !== null ? (
          <Text style={styles.days}>同圈 {joinedDays} 天</Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.primaryButton} onPress={message}>
          <Text style={styles.primaryButtonText}>发消息</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} onPress={unstar}>
          <Text style={styles.secondaryButtonText}>取消星标</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>📜 共同时间轴</Text>
        <Text style={styles.cardHint}>
          认识 1000 天、一起的第 N 个局等里程碑提醒将在后续版本上线（M3）
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  profile: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  nickname: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  days: {
    fontSize: 13,
    color: colors.subtext,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  secondaryButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.text,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  cardHint: {
    fontSize: 12,
    color: colors.subtext,
    lineHeight: 18,
  },
});
