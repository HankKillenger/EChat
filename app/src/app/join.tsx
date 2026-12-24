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

/**
 * Manual invite-code entry, the fallback when clipboard recognition
 * fails (docs/02 §4.1, path 2).
 */
export default function JoinCircleScreen() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const join = async () => {
    const normalized = code.trim().toUpperCase();
    if (normalized.length !== 6) {
      Alert.alert('提示', '邀请码是 6 位字母或数字');
      return;
    }
    setBusy(true);
    try {
      const circle = await api.joinCircle(normalized);
      Alert.alert('已加入', `欢迎来到「${circle.name}」`, [
        { text: '好', onPress: () => router.replace('/circles' as never) },
      ]);
    } catch (error) {
      Alert.alert('加入失败', error instanceof Error ? error.message : '请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>输入 6 位邀请码</Text>
      <Text style={styles.subtitle}>
        邀请码来自朋友分享的圈子二维码或链接，持码可直接入圈，无需审批
      </Text>
      <TextInput
        style={styles.input}
        value={code}
        onChangeText={(text) => setCode(text.toUpperCase())}
        placeholder="例如 AB12CD"
        placeholderTextColor={colors.subtext}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
      />
      <Pressable
        style={[styles.button, busy && styles.disabled]}
        onPress={() => void join()}
        disabled={busy}
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>加入圈子</Text>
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
    fontSize: 22,
    letterSpacing: 6,
    textAlign: 'center',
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
