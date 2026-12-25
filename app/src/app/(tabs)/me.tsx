import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Avatar } from '@/components/avatar';
import { useAuth } from '@/lib/auth';
import { colors, radius, spacing } from '@/lib/theme';

/** 我的 tab: profile, agent preview placeholder, logout. */
export default function MeScreen() {
  const { user, logout } = useAuth();
  if (!user) return null;

  const confirmLogout = () => {
    Alert.alert('退出登录', '退出后需要重新验证手机号', [
      { text: '取消', style: 'cancel' },
      { text: '退出', style: 'destructive', onPress: () => void logout() },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.profile}>
        <Avatar nickname={user.nickname} size={64} />
        <View style={styles.profileBody}>
          <Text style={styles.nickname}>{user.nickname}</Text>
          <Text style={styles.phone}>{maskPhone(user.phone)}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.card}>
          <Text style={styles.cardIcon}>🤖</Text>
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>EChat管家（AI agent）</Text>
            <Text style={styles.cardSubtitle}>
              组局协调 · 降噪摘要 · 周报回忆（即将上线）
            </Text>
          </View>
          <Text style={styles.badge}>M2/M3</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardIcon}>🔑</Text>
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle}>BYOK 自备密钥</Text>
            <Text style={styles.cardSubtitle}>
              用自己的 API key 驱动个性化文案，费用自担（即将上线）
            </Text>
          </View>
          <Text style={styles.badge}>M3</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Pressable style={styles.logoutButton} onPress={confirmLogout}>
          <Text style={styles.logoutText}>退出登录</Text>
        </Pressable>
      </View>

      <Text style={styles.version}>EChat v0.1.0 · MVP 测试版 · 无系统推送</Text>
    </View>
  );
}

function maskPhone(phone: string): string {
  return phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2');
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
  },
  profileBody: {
    marginLeft: spacing.lg,
  },
  nickname: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  phone: {
    marginTop: 2,
    fontSize: 13,
    color: colors.subtext,
  },
  section: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  cardIcon: {
    fontSize: 26,
  },
  cardBody: {
    flex: 1,
    marginLeft: spacing.md,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  cardSubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.subtext,
    lineHeight: 17,
  },
  badge: {
    fontSize: 11,
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  logoutButton: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: {
    color: colors.danger,
    fontWeight: '600',
  },
  version: {
    marginTop: 'auto',
    textAlign: 'center',
    fontSize: 12,
    color: colors.subtext,
    paddingBottom: spacing.lg,
  },
});
