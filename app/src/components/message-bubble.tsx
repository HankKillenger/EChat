import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { resolveAssetUrl } from '@/lib/config';
import { colors, radius, spacing } from '@/lib/theme';
import type { Message } from '@yueju/shared';

interface MessageBubbleProps {
  message: Message;
  isMine: boolean;
  likeCount: number;
  likedByMe: boolean;
  onLongPress: (message: Message) => void;
  onToggleLike: (message: Message) => void;
}

/**
 * Chat bubble: text/image/agent/system variants, recalled placeholder,
 * edit marker, and a zero-push like footer (docs/02 §4.1).
 */
export function MessageBubble({
  message,
  isMine,
  likeCount,
  likedByMe,
  onLongPress,
  onToggleLike,
}: MessageBubbleProps) {
  const isAgent = message.type === 'agent';
  const isSystem = message.type === 'system';

  if (isAgent || isSystem) {
    return (
      <View style={styles.agentRow}>
        <View style={styles.agentBubble}>
          <Text style={styles.agentLabel}>🤖 EChat管家</Text>
          <Text style={styles.agentText}>{message.content}</Text>
        </View>
      </View>
    );
  }

  const recalled = Boolean(message.deletedAt);

  return (
    <View style={[styles.row, isMine ? styles.rowMine : styles.rowOther]}>
      <Pressable
        style={[
          styles.bubble,
          isMine ? styles.bubbleMine : styles.bubbleOther,
          recalled && styles.bubbleRecalled,
        ]}
        onLongPress={() => onLongPress(message)}
      >
        {message.type === 'image' && !recalled ? (
          <Image
            source={{ uri: resolveAssetUrl(message.content) }}
            style={styles.image}
            contentFit="cover"
            transition={120}
          />
        ) : (
          <Text
            style={[
              styles.text,
              isMine ? styles.textMine : styles.textOther,
              recalled && styles.textRecalled,
            ]}
          >
            {recalled ? '消息已撤回' : message.content}
            {message.editedAt && !recalled ? (
              <Text style={styles.editedMark}>（已编辑）</Text>
            ) : null}
          </Text>
        )}
      </Pressable>

      {message.circleId && !recalled ? (
        <Pressable style={styles.likeRow} onPress={() => onToggleLike(message)}>
          <Text style={styles.likeIcon}>{likedByMe ? '❤️' : '🤍'}</Text>
          {likeCount > 0 ? (
            <Text style={styles.likeCount}>{likeCount}</Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    marginVertical: 4,
    paddingHorizontal: spacing.lg,
  },
  rowMine: {
    alignItems: 'flex-end',
  },
  rowOther: {
    alignItems: 'flex-start',
  },
  bubble: {
    maxWidth: '76%',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  bubbleMine: {
    backgroundColor: colors.primary,
    borderBottomRightRadius: radius.sm,
  },
  bubbleOther: {
    backgroundColor: colors.card,
    borderBottomLeftRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  bubbleRecalled: {
    backgroundColor: colors.bg,
  },
  text: {
    fontSize: 15,
    lineHeight: 21,
  },
  textMine: {
    color: '#fff',
  },
  textOther: {
    color: colors.text,
  },
  textRecalled: {
    color: colors.subtext,
    fontStyle: 'italic',
  },
  editedMark: {
    fontSize: 11,
    color: colors.subtext,
  },
  image: {
    width: 200,
    height: 150,
    borderRadius: radius.md,
    backgroundColor: colors.border,
  },
  likeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    paddingHorizontal: 4,
    gap: 4,
  },
  likeIcon: {
    fontSize: 12,
  },
  likeCount: {
    fontSize: 11,
    color: colors.subtext,
  },
  agentRow: {
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    marginVertical: spacing.sm,
  },
  agentBubble: {
    backgroundColor: colors.agentSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
    maxWidth: '92%',
  },
  agentLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.agent,
    marginBottom: 2,
  },
  agentText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.text,
  },
});
