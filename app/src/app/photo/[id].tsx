import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Avatar } from '@/components/avatar';
import { api } from '@/lib/api';
import { subscribeEvent } from '@/lib/events';
import { colors, radius, spacing } from '@/lib/theme';
import type { Comment, Photo } from '@yueju/shared';

/**
 * Photo detail with comments. Comments and likes are zero-push by design
 * (docs/02 §4.1); online viewers refresh via WebSocket only.
 */
export default function PhotoDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [input, setInput] = useState('');

  const load = useCallback(async () => {
    try {
      const [photoData, commentData] = await Promise.all([
        api.photo(id),
        api.comments(id),
      ]);
      setPhoto(photoData);
      setComments(commentData);
    } catch (error) {
      Alert.alert('加载失败', error instanceof Error ? error.message : '请重试');
    }
  }, [id]);

  useEffect(() => {
    void load();
    const offComment = subscribeEvent('ws:comment.new', (payload) => {
      const comment = payload as Comment;
      if (comment.photoId === id) {
        setComments((prev) => [...prev, comment]);
      }
    });
    return offComment;
  }, [id, load]);

  const send = async () => {
    const content = input.trim();
    if (!content) return;
    setInput('');
    try {
      const comment = await api.comment(id, content);
      setComments((prev) =>
        prev.some((item) => item.id === comment.id) ? prev : [...prev, comment],
      );
    } catch (error) {
      Alert.alert('评论失败', error instanceof Error ? error.message : '请重试');
      setInput(content);
    }
  };

  const toggleLike = async (comment: Comment) => {
    try {
      const result = await api.likeComment(comment.id);
      setComments((prev) =>
        prev.map((item) =>
          item.id === comment.id
            ? { ...item, likeCount: result.likeCount, likedByMe: result.liked }
            : item,
        ),
      );
    } catch (error) {
      Alert.alert('操作失败', error instanceof Error ? error.message : '请重试');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <FlatList
        data={comments}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          photo ? (
            <View style={styles.header}>
              <Image
                source={{ uri: photo.url }}
                style={styles.image}
                contentFit="cover"
                transition={150}
              />
              <View style={styles.caption}>
                <Avatar nickname={photo.uploader?.nickname ?? '?'} size={32} />
                <Text style={styles.captionText}>
                  {photo.uploader?.nickname ?? '圈友'} 上传于{' '}
                  {new Date(photo.createdAt).toLocaleDateString('zh-CN')}
                  {photo.source === 'event' ? ' · 来自局册' : ''}
                </Text>
              </View>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View style={styles.commentRow}>
            <Avatar nickname={item.author?.nickname ?? '?'} size={32} />
            <View style={styles.commentBody}>
              <Text style={styles.commentAuthor}>
                {item.author?.nickname ?? '圈友'}
              </Text>
              <Text style={styles.commentContent}>{item.content}</Text>
            </View>
            <Pressable
              style={styles.likeButton}
              onPress={() => void toggleLike(item)}
            >
              <Text style={styles.likeIcon}>{item.likedByMe ? '❤️' : '🤍'}</Text>
              {item.likeCount > 0 ? (
                <Text style={styles.likeCount}>{item.likeCount}</Text>
              ) : null}
            </Pressable>
          </View>
        )}
        ListEmptyComponent={
          photo ? (
            <Text style={styles.emptyComments}>还没有评论，说点什么吧</Text>
          ) : undefined
        }
      />

      <View style={styles.inputBar}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="评论（不打扰任何人，零推送）"
          placeholderTextColor={colors.subtext}
          maxLength={500}
        />
        <Pressable
          style={[styles.sendButton, !input.trim() && styles.sendDisabled]}
          onPress={() => void send()}
          disabled={!input.trim()}
        >
          <Text style={styles.sendButtonText}>发送</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingBottom: spacing.md,
  },
  image: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: colors.border,
  },
  caption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  captionText: {
    fontSize: 12,
    color: colors.subtext,
  },
  commentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  commentBody: {
    flex: 1,
  },
  commentAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.subtext,
  },
  commentContent: {
    marginTop: 2,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  likeButton: {
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  likeIcon: {
    fontSize: 13,
  },
  likeCount: {
    fontSize: 10,
    color: colors.subtext,
    marginTop: 1,
  },
  emptyComments: {
    textAlign: 'center',
    paddingVertical: spacing.xl,
    fontSize: 13,
    color: colors.subtext,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.text,
  },
  sendButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.5,
  },
  sendButtonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
});
