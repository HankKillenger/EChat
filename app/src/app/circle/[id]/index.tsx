import { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import QRCode from 'react-native-qrcode-svg';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { LANDING_URL } from '@/lib/config';
import { colors, radius, spacing } from '@/lib/theme';
import type { Announcement, Circle, PinnedMessage } from '@yueju/shared';

/**
 * Circle home (docs/03 §2): announcement, pinned messages, invite QR
 * code with the 6-char trust token, and shortcuts to chat/album/members.
 */
export default function CircleHomeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [circle, setCircle] = useState<Circle | null>(null);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [pinned, setPinned] = useState<PinnedMessage[]>([]);
  const [memberCount, setMemberCount] = useState(0);
  const [editingAnnouncement, setEditingAnnouncement] = useState(false);
  const [announcementText, setAnnouncementText] = useState('');

  const load = useCallback(async () => {
    try {
      const detail = await api.getCircle(id);
      setCircle(detail.circle);
      setAnnouncement(detail.announcement);
      setPinned(detail.pinned);
      const members = await api.circleMembers(id);
      setMemberCount(members.length);
    } catch (error) {
      Alert.alert('加载失败', error instanceof Error ? error.message : '请重试');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (!circle) return null;
  const isOwner = circle.ownerId === user?.id;

  const copyInviteCode = async () => {
    await Clipboard.setStringAsync(circle.inviteCode);
    Alert.alert('已复制', '邀请码已复制，发给朋友即可入圈');
  };

  const resetInviteCode = () => {
    Alert.alert(
      '重置邀请码',
      '重置后旧邀请码立即失效，已分享的二维码也将无法使用',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '重置',
          style: 'destructive',
          onPress: async () => {
            try {
              const result = await api.resetInviteCode(circle.id);
              setCircle({ ...circle, inviteCode: result.inviteCode });
            } catch (error) {
              Alert.alert(
                '重置失败',
                error instanceof Error ? error.message : '请重试',
              );
            }
          },
        },
      ],
    );
  };

  const saveAnnouncement = async () => {
    const content = announcementText.trim();
    if (!content) return;
    try {
      const updated = await api.setAnnouncement(circle.id, content);
      setAnnouncement(updated);
      setEditingAnnouncement(false);
    } catch (error) {
      Alert.alert('保存失败', error instanceof Error ? error.message : '请重试');
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.name}>{circle.name}</Text>
        <Text style={styles.meta}>
          {memberCount} 位成员 · 邀请码 {circle.inviteCode}
        </Text>
      </View>

      <Pressable
        style={styles.primaryButton}
        onPress={() => router.push(`/chat/circle:${circle.id}` as never)}
      >
        <Text style={styles.primaryButtonText}>进入群聊</Text>
      </Pressable>

      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle}>📌 群公告</Text>
          {isOwner ? (
            <Pressable
              onPress={() => {
                setAnnouncementText(announcement?.content ?? '');
                setEditingAnnouncement(true);
              }}
            >
              <Text style={styles.cardAction}>
                {announcement ? '编辑' : '发布'}
              </Text>
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.announcementText}>
          {announcement?.content ?? '还没有公告，圈主可以在这里发布'}
        </Text>
      </View>

      {pinned.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📍 置顶消息</Text>
          {pinned.map((pin) => (
            <Pressable
              key={pin.messageId}
              style={styles.pinnedRow}
              onPress={() => router.push(`/chat/circle:${circle.id}` as never)}
            >
              <Text style={styles.pinnedText} numberOfLines={2}>
                {pin.message.sender?.nickname ?? 'EChat管家'}：{pin.message.content}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>🎫 邀请朋友入圈</Text>
        <Text style={styles.inviteHint}>
          朋友扫码打开下载页，输入邀请码即可直接加入，无需审批
        </Text>
        <View style={styles.qrWrap}>
          <QRCode
            value={`${LANDING_URL}?c=${circle.inviteCode}`}
            size={168}
            backgroundColor="#fff"
          />
        </View>
        <View style={styles.inviteActions}>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => void copyInviteCode()}
          >
            <Text style={styles.secondaryButtonText}>复制邀请码</Text>
          </Pressable>
          {isOwner ? (
            <Pressable style={styles.dangerButton} onPress={resetInviteCode}>
              <Text style={styles.dangerButtonText}>重置邀请码</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.shortcuts}>
        <Pressable
          style={styles.shortcut}
          onPress={() => router.push(`/circle/${circle.id}/album` as never)}
        >
          <Text style={styles.shortcutIcon}>📷</Text>
          <Text style={styles.shortcutText}>共同相册</Text>
        </Pressable>
        <Pressable
          style={styles.shortcut}
          onPress={() => router.push(`/circle/${circle.id}/members` as never)}
        >
          <Text style={styles.shortcutIcon}>👥</Text>
          <Text style={styles.shortcutText}>圈友</Text>
        </Pressable>
      </View>

      <Modal
        visible={editingAnnouncement}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingAnnouncement(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>群公告</Text>
            <TextInput
              style={styles.modalInput}
              value={announcementText}
              onChangeText={setAnnouncementText}
              placeholder="写点什么告诉圈友…"
              placeholderTextColor={colors.subtext}
              multiline
              autoFocus
              maxLength={500}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setEditingAnnouncement(false)}
              >
                <Text style={styles.modalCancelText}>取消</Text>
              </Pressable>
              <Pressable
                style={styles.modalSave}
                onPress={() => void saveAnnouncement()}
              >
                <Text style={styles.modalSaveText}>发布</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  name: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.text,
  },
  meta: {
    marginTop: 4,
    fontSize: 13,
    color: colors.subtext,
  },
  primaryButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  cardAction: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  announcementText: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.text,
  },
  pinnedRow: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  pinnedText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
  inviteHint: {
    fontSize: 12,
    color: colors.subtext,
    lineHeight: 18,
  },
  qrWrap: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  inviteActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  secondaryButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.primary,
    fontWeight: '600',
  },
  dangerButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dangerButtonText: {
    color: colors.danger,
    fontWeight: '600',
  },
  shortcuts: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  shortcut: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  shortcutIcon: {
    fontSize: 24,
  },
  shortcutText: {
    fontSize: 13,
    color: colors.text,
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
