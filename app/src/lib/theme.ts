/** EChat design tokens — calm, private palette (docs/03 §1). */
export const colors = {
  primary: '#FF6B35',
  primarySoft: '#FFE8DD',
  bg: '#F7F7F5',
  card: '#FFFFFF',
  text: '#1F2933',
  subtext: '#7B8794',
  border: '#E4E7EB',
  danger: '#E12D39',
  agent: '#2D7FF9',
  agentSoft: '#E8F1FE',
  like: '#E12D39',
  star: '#F7B500',
  overlay: 'rgba(15, 23, 42, 0.5)',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;
