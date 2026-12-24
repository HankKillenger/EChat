import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Avatar } from '@/components/avatar';
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/api';
import { subscribeEvent } from '@/lib/events';
import { colors, radius, spacing } from '@/lib/theme';
import { useClipboardInvite } from './_layout';
import type { Conversation, Message } from '@yueju/shared';

/** 消息 tab: merged conversation list with pin state and unread dots. */
export default function ConversationsScreen() {
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);

  useClipboardInvite();

  const refresh = useCallback(async () => {
    try {
      setConversations(await api.conversations());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const offNew = subscribeEvent('ws:message.new', () => void refresh());
    const offUpdate = subscribeEvent('ws:message.updated', () => void refresh());
    return () => {
      offNew();
      offUpdate();
    };
  }, [refresh]);

  const open = (conversation: Conversation) => {
    router.push(`/chat/${conversation.kind}:${conversation.targetId}` as never);
  };

  const togglePin = (conversation: Conversation) => {
    void (async () => {
      try {
        await api.pinConversation(
          conversation.kind,
          conversation.targetId,
          !conversation.isPinned,
        );
        await refresh();
      } catch (error) {
        Alert.alert('操作失败', error instanceof Error ? error.message : '请重试');
      }
    })();
  };

  const onLongPress = (conversation: Conversation) => {
    Alert.alert(conversation.title, undefined, [
      {
        text: conversation.isPinned ? '取消置顶' : '置顶会话',
        onPress: () => togglePin(conversation),
      },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const preview = (message: Message | null): string => {
    if (!message) return '还没有消息';
    if (message.deletedAt) return '消息已撤回';
    if (message.type === 'image') return '[图片]';
    return message.content;
  };

  if (!loading && conversations.length === 0) {
    return (
      <View style={styles.container}>
        <EmptyState
          icon="👋"
          title="还没有圈子"
          subtitle="建一个自己的圈子，或输入朋友发来的 6 位邀请码加入他们的圈子"
        >
          <Pressable
            style={styles.primaryButton}
            onPress={() => router.push('/create-circle' as never)}
          >
            <Text style={styles.primaryButtonText}>创建圈子</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => router.push('/join' as never)}
          >
            <Text style={styles.secondaryButtonText}>输入邀请码加入</Text>
          </Pressable>
        </EmptyState>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.pageTitle}>消息</Text>
      <FlatList
        data={conversations}
        keyExtractor={(item) => `${item.kind}:${item.targetId}`}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={refresh}
            tintColor={colors.primary}
          />
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => open(item)}
            onLongPress={() => onLongPress(item)}
          >
            <Avatar nickname={item.title} size={48} />
            <View style={styles.rowBody}>
              <View style={styles.rowHeader}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {item.title}
                  {item.kind === 'circle' ? ` (${item.memberCount})` : ''}
                </Text>
                {item.lastMessage && (
                  <Text style={styles.time}>
                    {formatTime(item.lastMessage.createdAt)}
                  </Text>
                )}
              </View>
              <View style={styles.rowFooter}>
                <Text style={styles.preview} numberOfLines={1}>
                  {preview(item.lastMessage)}
                </Text>
                {item.unreadCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {item.unreadCount > 99 ? '99+' : item.unreadCount}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>
          </Pressable>
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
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
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  time: {
    fontSize: 12,
    color: colors.subtext,
  },
  rowFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  preview: {
    flex: 1,
    fontSize: 13,
    color: colors.subtext,
  },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: spacing.sm,
  },
  badgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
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
  secondaryButton: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.xl * 2,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 15,
  },
});


function formatTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (sameDay) return time;
  return `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}
