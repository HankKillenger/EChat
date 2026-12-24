import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Avatar } from '@/components/avatar';
import { api } from '@/lib/api';
import { colors, radius, spacing } from '@/lib/theme';
import type { CircleMember } from '@yueju/shared';

/**
 * Circle member list: star a member as a friend, or open a direct chat
 * (circle members may message each other freely, docs/02 §4.1).
 */
export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [members, setMembers] = useState<CircleMember[]>([]);

  const load = useCallback(async () => {
    try {
      setMembers(await api.circleMembers(id));
    } catch (error) {
      Alert.alert('加载失败', error instanceof Error ? error.message : '请重试');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const toggleStar = async (member: CircleMember) => {
    try {
      await api.starMember(id, member.userId, !member.isStarred);
      setMembers((prev) =>
        prev.map((item) =>
          item.userId === member.userId
            ? { ...item, isStarred: !item.isStarred }
            : item,
        ),
      );
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请重试');
    }
  };

  return (
    <FlatList
      style={styles.container}
      data={members}
      keyExtractor={(item) => item.userId}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <Pressable
            style={styles.rowMain}
            onPress={() => router.push(`/chat/direct:${item.userId}` as never)}
          >
            <Avatar nickname={item.user.nickname} size={44} />
            <Text style={styles.name}>{item.user.nickname}</Text>
          </Pressable>
          <Pressable style={styles.star} onPress={() => void toggleStar(item)}>
            <Text style={styles.starText}>{item.isStarred ? '⭐ 好友' : '☆ 星标'}</Text>
          </Pressable>
        </View>
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.card,
  },
  rowMain: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  name: {
    marginLeft: spacing.md,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  star: {
    backgroundColor: colors.bg,
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  starText: {
    fontSize: 12,
    color: colors.star,
    fontWeight: '600',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
});
