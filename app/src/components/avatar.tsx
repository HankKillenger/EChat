import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/lib/theme';

interface AvatarProps {
  nickname: string;
  size?: number;
  isAgent?: boolean;
}

const AGENT_COLORS = [colors.agent, '#7C5CFF', '#00A6A6', '#E85D9B'];

/** Circular initial-letter avatar; agent messages get a distinct palette. */
export function Avatar({ nickname, size = 44, isAgent = false }: AvatarProps) {
  const initial = nickname.trim().charAt(0) || '?';
  const hash = [...nickname].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const background = isAgent
    ? colors.agent
    : AGENT_COLORS[hash % AGENT_COLORS.length];

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: background,
        },
      ]}
    >
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{initial}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initial: {
    color: '#fff',
    fontWeight: '700',
  },
});
