import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '@/lib/api';
import { colors, radius, spacing } from '@/lib/theme';

/** Create a circle (docs/02 §4.1); the creator becomes the owner. */
export default function CreateCircleScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      Alert.alert('提示', '给圈子起个名字');
      return;
    }
    setBusy(true);
    try {
      const circle = await api.createCircle(trimmed);
      Alert.alert('创建成功', `「${circle.name}」已创建，邀请码 ${circle.inviteCode}`, [
        {
          text: '去邀请朋友',
          onPress: () => router.replace(`/circle/${circle.id}` as never),
        },
      ]);
    } catch (error) {
      Alert.alert('创建失败', error instanceof Error ? error.message : '请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>给圈子起个名字</Text>
      <Text style={styles.subtitle}>
        圈子是EChat的基本单元（3-20 人）：同学、朋友、家人、兴趣搭子都可以
      </Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        placeholder="例如：周末球局、大学室友、一家子"
        placeholderTextColor={colors.subtext}
        maxLength={30}
        autoFocus
      />
      <Pressable
        style={[styles.button, busy && styles.disabled]}
        onPress={() => void create()}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>创建圈子</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: colors.subtext,
    lineHeight: 20,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
    marginTop: spacing.sm,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  buttonText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  disabled: {
    opacity: 0.6,
  },
});
