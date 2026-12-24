import { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { Alert, StyleSheet, Text } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { api } from '@/lib/api';
import { colors } from '@/lib/theme';
import { INVITE_CODE_PATTERN } from '@yueju/shared';

/** Guard against prompting twice within one app session. */
let clipboardChecked = false;

/** Four primary tabs: 消息 / 圈子 / 好友 / 我的 (docs/03 §2). */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.subtext,
        tabBarStyle: styles.tabBar,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '消息',
          tabBarIcon: ({ color }) => (
            <Text style={[styles.icon, { color }]}>💬</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="circles"
        options={{
          title: '圈子',
          tabBarIcon: ({ color }) => (
            <Text style={[styles.icon, { color }]}>👥</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: '好友',
          tabBarIcon: ({ color }) => (
            <Text style={[styles.icon, { color }]}>⭐</Text>
          ),
        }}
      />
      <Tabs.Screen
        name="me"
        options={{
          title: '我的',
          tabBarIcon: ({ color }) => (
            <Text style={[styles.icon, { color }]}>🙂</Text>
          ),
        }}
      />
    </Tabs>
  );
}

/**
 * First-launch clipboard recognition (docs/02 §4.1, path 2):
 * reads the clipboard once, matches a 6-char invite code, and prompts
 * to join. Manual entry on /join remains the fallback.
 */
export function useClipboardInvite(): void {
  const router = useRouter();
  useEffect(() => {
    if (clipboardChecked) return;
    clipboardChecked = true;
    void (async () => {
      try {
        const text = await Clipboard.getStringAsync();
        const match = text?.match(INVITE_CODE_PATTERN);
        const code = match?.[1];
        if (!code) return;
        Alert.alert('发现邀请码', `检测到邀请码 ${code}，是否加入对应圈子？`, [
          { text: '取消', style: 'cancel' },
          {
            text: '加入',
            onPress: async () => {
              try {
                const circle = await api.joinCircle(code);
                Alert.alert('已加入', `欢迎来到「${circle.name}」`);
              } catch (error) {
                Alert.alert(
                  '加入失败',
                  error instanceof Error ? error.message : '请稍后重试',
                );
              }
              router.replace('/circles');
            },
          },
        ]);
      } catch {
        // Clipboard unavailable; manual entry covers this.
      }
    })();
  }, [router]);
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: colors.card,
    borderTopColor: colors.border,
  },
  icon: {
    fontSize: 18,
  },
});
