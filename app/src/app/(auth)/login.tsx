import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { colors, radius, spacing } from '@/lib/theme';

/**
 * Phone-number login. MVP uses the fixed dev code (docs/02 §4.1);
 * a real SMS flow replaces the dev shortcut in production.
 */
export default function LoginScreen() {
  const { login } = useAuth();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [nickname, setNickname] = useState('');
  const [needNickname, setNeedNickname] = useState(false);
  const [busy, setBusy] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestCode = async () => {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await api.requestCode(phone);
      if (result.devCode) {
        // Dev shortcut: fill the fixed code automatically.
        setCode(result.devCode);
        setDevHint(result.hint ?? `开发验证码：${result.devCode}`);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '发送失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入 11 位手机号');
      return;
    }
    if (code.length < 4) {
      setError('请输入验证码');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await login(phone, code, needNickname ? nickname || undefined : undefined);
      if (result.isNew) setNeedNickname(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NICKNAME_REQUIRED') {
        setNeedNickname(true);
      } else {
        setError(e instanceof ApiError ? e.message : '登录失败，请重试');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.hero}>
        <Text style={styles.brand}>EChat</Text>
        <Text style={styles.slogan}>熟人小圈子的共同空间</Text>
      </View>

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          placeholder="手机号"
          keyboardType="phone-pad"
          maxLength={11}
          value={phone}
          onChangeText={setPhone}
          placeholderTextColor={colors.subtext}
        />

        <View style={styles.codeRow}>
          <TextInput
            style={[styles.input, styles.codeInput]}
            placeholder="验证码"
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={setCode}
            placeholderTextColor={colors.subtext}
          />
          <Pressable
            style={[styles.codeButton, busy && styles.disabled]}
            onPress={requestCode}
            disabled={busy}
          >
            <Text style={styles.codeButtonText}>获取验证码</Text>
          </Pressable>
        </View>

        {needNickname && (
          <TextInput
            style={styles.input}
            placeholder="设置昵称（首次注册）"
            maxLength={20}
            value={nickname}
            onChangeText={setNickname}
            placeholderTextColor={colors.subtext}
          />
        )}

        {devHint && <Text style={styles.devHint}>{devHint}</Text>}
        {error && <Text style={styles.error}>{error}</Text>}

        <Pressable
          style={[styles.submit, busy && styles.disabled]}
          onPress={submit}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.submitText}>进入EChat</Text>
          )}
        </Pressable>

        <Text style={styles.agreement}>
          登录即表示同意用户协议与隐私政策；圈子内容仅对圈内成员可见
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.xl * 2,
  },
  brand: {
    fontSize: 44,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 4,
  },
  slogan: {
    marginTop: spacing.sm,
    fontSize: 14,
    color: colors.subtext,
  },
  form: {
    gap: spacing.md,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  codeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  codeInput: {
    flex: 1,
  },
  codeButton: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  codeButtonText: {
    color: colors.primary,
    fontWeight: '600',
  },
  submit: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  submitText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.6,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
  },
  devHint: {
    color: colors.subtext,
    fontSize: 12,
  },
  agreement: {
    marginTop: spacing.lg,
    textAlign: 'center',
    fontSize: 12,
    color: colors.subtext,
    lineHeight: 18,
  },
});
