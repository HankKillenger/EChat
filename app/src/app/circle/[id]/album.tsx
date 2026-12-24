import { useCallback, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/api';
import { subscribeEvent } from '@/lib/events';
import { colors, radius, spacing } from '@/lib/theme';
import type { Photo } from '@yueju/shared';

const COLUMNS = 3;

/** Circle shared album (docs/02 §4.1): grid, upload, photo detail entry. */
export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>([]);

  const load = useCallback(async () => {
    try {
      setPhotos(await api.circlePhotos(id));
    } catch (error) {
      Alert.alert('加载失败', error instanceof Error ? error.message : '请重试');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const upload = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('需要相册权限', '请在系统设置中允许访问相册后重试');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: true,
      selectionLimit: 9,
    });
    if (result.canceled) return;
    for (const asset of result.assets) {
      try {
        await api.uploadPhoto(id, {
          uri: asset.uri,
          name: asset.fileName ?? `photo-${Date.now()}.jpg`,
          type: asset.mimeType ?? 'image/jpeg',
        });
      } catch (error) {
        Alert.alert('上传失败', error instanceof Error ? error.message : '请重试');
      }
    }
    await load();
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={photos}
        numColumns={COLUMNS}
        keyExtractor={(item) => item.id}
        contentContainerStyle={photos.length === 0 ? styles.emptyList : undefined}
        renderItem={({ item }) => (
          <Pressable
            style={styles.cell}
            onPress={() => router.push(`/photo/${item.id}` as never)}
          >
            <Image
              source={{ uri: item.url }}
              style={styles.cellImage}
              contentFit="cover"
              transition={150}
            />
            {item.commentCount > 0 ? (
              <View style={styles.commentBadge}>
                <Text style={styles.commentBadgeText}>💬 {item.commentCount}</Text>
              </View>
            ) : null}
          </Pressable>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="📷"
            title="还没有照片"
            subtitle="随手拍的照片不依赖约局，直接传进圈子相册，全体圈友可见"
          />
        }
      />
      <Pressable style={styles.uploadButton} onPress={() => void upload()}>
        <Text style={styles.uploadButtonText}>＋ 上传照片</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  emptyList: {
    flexGrow: 1,
  },
  cell: {
    flex: 1 / COLUMNS,
    aspectRatio: 1,
    padding: 1,
  },
  cellImage: {
    flex: 1,
    borderRadius: radius.sm,
    backgroundColor: colors.border,
  },
  commentBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: colors.overlay,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  commentBadgeText: {
    color: '#fff',
    fontSize: 10,
  },
  uploadButton: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
    paddingHorizontal: spacing.xl,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  uploadButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
});
