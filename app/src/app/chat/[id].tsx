import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter, useNavigation } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { MessageBubble } from '@/components/message-bubble';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { subscribeEvent } from '@/lib/events';
import { wsClient } from '@/lib/ws';
import { colors, radius, spacing } from '@/lib/theme';
import type {
  Announcement,
  ConversationKind,
  Message,
  PinnedMessage,
} from '@yueju/shared';

interface LikeState {
  count: number;
  likedByMe: boolean;
}

/** Chat screen; route id = `<kind>:<targetId>` (e.g. circle:abc / direct:xyz). */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { user } = useAuth();

  const separatorIndex = (id ?? '').indexOf(':');
  const kind: ConversationKind =
    separatorIndex > 0 && (id ?? '').slice(0, separatorIndex) === 'direct'
      ? 'direct'
      : 'circle';
  const targetId = (id ?? '').slice(separatorIndex + 1);

  const [messages, setMessages] = useState<Message[]>([]); // newest first (inverted list)
  const [likes, setLikes] = useState<Record<string, LikeState>>({});
  const [input, setInput] = useState('');
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [pinned, setPinned] = useState<PinnedMessage[]>([]);
  const [editing, setEditing] = useState<Message | null>(null);
  const [editText, setEditText] = useState('');
  const [title, setTitle] = useState(kind === 'circle' ? '圈子' : '聊天');
  const seenIds = useRef(new Set<string>());

  const conversationKey = `${kind}:${targetId}`;

  const mergeMessage = useCallback((message: Message) => {
    if (seenIds.current.has(message.id)) {
      setMessages((prev) =>
        prev.map((item) => (item.id === message.id ? message : item)),
      );
      return;
    }
    seenIds.current.add(message.id);
    setMessages((prev) => [message, ...prev]);
  }, []);

  const markRead = useCallback(() => {
    wsClient.sendRead(kind, targetId);
    void api.markRead(kind, targetId).catch(() => undefined);
  }, [kind, targetId]);

  const loadInitial = useCallback(async () => {
    try {
      const history = await api.messages(kind, targetId);
      const reversed = [...history].reverse();
      seenIds.current = new Set(reversed.map((message) => message.id));
      setMessages(reversed);
      setNoMore(history.length === 0);
    } catch (error) {
      Alert.alert(
        '加载失败',
        error instanceof Error ? error.message : '请稍后重试',
      );
    }
  }, [kind, targetId]);

  const loadCircleMeta = useCallback(async () => {
    if (kind !== 'circle') return;
    try {
      const detail = await api.getCircle(targetId);
      setAnnouncement(detail.announcement);
      setPinned(detail.pinned);
      setTitle(detail.circle.name);
      navigation.setOptions({ title: detail.circle.name });
    } catch {
      // Meta is decorative; the message list is the primary content.
    }
  }, [kind, targetId, navigation]);

  useEffect(() => {
    void loadInitial();
    void loadCircleMeta();
    if (kind === 'direct') {
      api
        .listCircles()
        .then(async (circles) => {
          for (const circle of circles) {
            const members = await api.circleMembers(circle.id);
            const peer = members.find((member) => member.userId === targetId);
            if (peer) {
              setTitle(peer.user.nickname);
              navigation.setOptions({ title: peer.user.nickname });
              break;
            }
          }
        })
        .catch(() => undefined);
    }
    markRead();

    const offNew = subscribeEvent('ws:message.new', (payload) => {
      const message = payload as Message;
      if (messageBelongsTo(message, kind, targetId)) {
        mergeMessage(message);
        markRead();
      }
    });
    const offUpdate = subscribeEvent('ws:message.updated', (payload) => {
      const message = payload as Message;
      if (messageBelongsTo(message, kind, targetId)) {
        mergeMessage(message);
      }
    });
    const offAnnouncement = subscribeEvent('ws:announcement.new', (payload) => {
      const item = payload as Announcement;
      if (kind === 'circle' && item.circleId === targetId) setAnnouncement(item);
    });
    return () => {
      offNew();
      offUpdate();
      offAnnouncement();
    };
  }, [kind, targetId, loadInitial, loadCircleMeta, mergeMessage, markRead]);

  const loadOlder = async () => {
    if (loadingOlder || noMore || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const oldest = messages[messages.length - 1];
      const older = await api.messages(kind, targetId, oldest.createdAt);
      if (older.length === 0) {
        setNoMore(true);
        return;
      }
      const reversed = [...older].reverse();
      for (const message of reversed) seenIds.current.add(message.id);
      setMessages((prev) => [...prev, ...reversed]);
    } catch {
      // Silent; the user can pull again.
    } finally {
      setLoadingOlder(false);
    }
  };

  const send = async () => {
    const content = input.trim();
    if (!content) return;
    setInput('');
    try {
      await api.sendMessage(kind, targetId, content);
      // The message arrives via WebSocket (own broadcast); POST success
      // also refreshes on next reconnect pull.
    } catch (error) {
      Alert.alert('发送失败', error instanceof Error ? error.message : '请重试');
      setInput(content);
    }
  };

  const sendImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('需要相册权限', '请在系统设置中允许访问相册后重试');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    try {
      const uploaded = await api.uploadChatImage({
        uri: asset.uri,
        name: asset.fileName ?? `photo-${Date.now()}.jpg`,
        type: asset.mimeType ?? 'image/jpeg',
      });
      await api.sendMessage(kind, targetId, uploaded.url, 'image');
    } catch (error) {
      Alert.alert('发送失败', error instanceof Error ? error.message : '请重试');
    }
  };

  const toggleLike = async (message: Message) => {
    try {
      const result = await api.likeMessage(message.id);
      setLikes((prev) => ({
        ...prev,
        [message.id]: { count: result.likeCount, likedByMe: result.liked },
      }));
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请重试');
    }
  };

  const pinMessage = async (message: Message) => {
    try {
      await api.pinMessage(targetId, message.id, true);
      const detail = await api.getCircle(targetId);
      setPinned(detail.pinned);
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请重试');
    }
  };

  const recall = (message: Message) => {
    Alert.alert('撤回消息', '撤回后所有成员将看到占位提示', [
      { text: '取消', style: 'cancel' },
      {
        text: '撤回',
        style: 'destructive',
        onPress: () => void api.recallMessage(message.id).catch(() => undefined),
      },
    ]);
  };

  const startEdit = (message: Message) => {
    setEditing(message);
    setEditText(message.content);
  };

  const saveEdit = async () => {
    if (!editing) return;
    const content = editText.trim();
    if (!content) return;
    try {
      await api.editMessage(editing.id, content);
      setEditing(null);
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : '请重试');
    }
  };

  const onLongPress = (message: Message) => {
    const isMine = message.senderId === user?.id;
    const actions: {
      text: string;
      onPress?: () => void;
      style?: 'cancel' | 'destructive';
    }[] = [];
    if (isMine && message.type === 'text' && !message.deletedAt) {
      actions.push({ text: '编辑', onPress: () => startEdit(message) });
    }
    if (isMine && !message.deletedAt) {
      actions.push({
        text: '撤回',
        style: 'destructive',
        onPress: () => recall(message),
      });
    }
    if (message.circleId && !message.deletedAt) {
      actions.push({
        text: '点赞/取消点赞',
        onPress: () => void toggleLike(message),
      });
      actions.push({
        text: '置顶到圈子',
        onPress: () => void pinMessage(message),
      });
    }
    if (actions.length === 0) return;
    actions.push({ text: '取消', style: 'cancel' });
    Alert.alert('消息操作', undefined, actions);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {kind === 'circle' ? (
        <View style={styles.metaBar}>
          {announcement ? (
            <Pressable
              style={styles.announcement}
              onPress={() => Alert.alert('群公告', announcement.content)}
            >
              <Text style={styles.announcementLabel}>📌 公告</Text>
              <Text style={styles.announcementText} numberOfLines={1}>
                {announcement.content}
              </Text>
            </Pressable>
          ) : null}
          {pinned.length > 0 ? (
            <Text style={styles.pinnedHint} numberOfLines={1}>
              📍 置顶：{pinned[pinned.length - 1].message.content.slice(0, 40)}
            </Text>
          ) : null}
          <View style={styles.circleActions}>
            <Pressable
              style={styles.circleActionButton}
              onPress={() => router.push(`/circle/${targetId}/album` as never)}
            >
              <Text style={styles.circleActionText}>📷 相册</Text>
            </Pressable>
            <Pressable
              style={styles.circleActionButton}
              onPress={() => router.push(`/circle/${targetId}/members` as never)}
            >
              <Text style={styles.circleActionText}>👥 圈友</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <FlatList
        data={messages}
        inverted
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        onEndReached={() => void loadOlder()}
        onEndReachedThreshold={0.3}
        renderItem={({ item }) => (
          <MessageBubble
            message={item}
            isMine={item.senderId === user?.id}
            likeCount={likes[item.id]?.count ?? 0}
            likedByMe={likes[item.id]?.likedByMe ?? false}
            onLongPress={onLongPress}
            onToggleLike={(message) => void toggleLike(message)}
          />
        )}
        ListFooterComponent={
          loadingOlder ? (
            <Text style={styles.loadingText}>加载更早的消息…</Text>
          ) : undefined
        }
      />

      <View style={styles.inputBar}>
        <Pressable style={styles.imageButton} onPress={() => void sendImage()}>
          <Text style={styles.imageButtonText}>🖼️</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="发消息…"
          placeholderTextColor={colors.subtext}
          multiline
          maxLength={2000}
        />
        <Pressable
          style={[styles.sendButton, !input.trim() && styles.sendDisabled]}
          onPress={() => void send()}
          disabled={!input.trim()}
        >
          <Text style={styles.sendButtonText}>发送</Text>
        </Pressable>
      </View>

      <Modal
        visible={Boolean(editing)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditing(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>编辑消息</Text>
            <TextInput
              style={styles.modalInput}
              value={editText}
              onChangeText={setEditText}
              multiline
              autoFocus
              maxLength={2000}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setEditing(null)}
              >
                <Text style={styles.modalCancelText}>取消</Text>
              </Pressable>
              <Pressable style={styles.modalSave} onPress={() => void saveEdit()}>
                <Text style={styles.modalSaveText}>保存</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

/** Whether a WS message belongs to the open conversation. */
function messageBelongsTo(
  message: Message,
  kind: ConversationKind,
  targetId: string,
): boolean {
  if (kind === 'circle') return message.circleId === targetId;
  return (
    message.circleId === null &&
    (message.receiverId === targetId || message.senderId === targetId)
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  metaBar: {
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 4,
  },
  announcement: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  announcementLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  announcementText: {
    flex: 1,
    fontSize: 12,
    color: colors.text,
  },
  pinnedHint: {
    fontSize: 11,
    color: colors.subtext,
    paddingHorizontal: 2,
  },
  circleActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: 2,
  },
  circleActionButton: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  circleActionText: {
    fontSize: 12,
    color: colors.text,
  },
  listContent: {
    paddingVertical: spacing.sm,
  },
  loadingText: {
    textAlign: 'center',
    fontSize: 12,
    color: colors.subtext,
    paddingVertical: spacing.sm,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  imageButton: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageButtonText: {
    fontSize: 18,
  },
  input: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    fontSize: 15,
    color: colors.text,
  },
  sendButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.5,
  },
  sendButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  modalInput: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 15,
    color: colors.text,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.md,
  },
  modalCancel: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  modalCancelText: {
    color: colors.subtext,
    fontWeight: '600',
  },
  modalSave: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 10,
  },
  modalSaveText: {
    color: '#fff',
    fontWeight: '700',
  },
});
