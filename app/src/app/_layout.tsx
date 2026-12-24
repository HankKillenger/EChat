import { Stack } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

/** Route tree guarded by auth state (expo-router conditional screens). */
function RootNavigator() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {user ? (
        <>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="chat/[id]"
            options={{ headerShown: true, headerBackTitle: '返回' }}
          />
          <Stack.Screen
            name="circle/[id]/index"
            options={{ headerShown: true, title: '圈子' }}
          />
          <Stack.Screen
            name="circle/[id]/album"
            options={{ headerShown: true, title: '共同相册' }}
          />
          <Stack.Screen
            name="circle/[id]/members"
            options={{ headerShown: true, title: '圈友' }}
          />
          <Stack.Screen
            name="photo/[id]"
            options={{ headerShown: true, title: '照片' }}
          />
          <Stack.Screen
            name="friend/[id]"
            options={{ headerShown: true, title: '好友' }}
          />
          <Stack.Screen
            name="join"
            options={{ headerShown: true, title: '加入圈子' }}
          />
          <Stack.Screen
            name="create-circle"
            options={{ headerShown: true, title: '创建圈子' }}
          />
        </>
      ) : (
        <Stack.Screen name="(auth)" />
      )}
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
});

