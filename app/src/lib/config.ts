import Constants from 'expo-constants';

/**
 * Runtime configuration sourced from app.json `extra`.
 * Set apiUrl/wsUrl to your LAN IP when testing on a real device
 * (e.g. http://192.168.1.100:3000). Android emulator can use
 * http://10.0.2.2:3000 to reach the host machine.
 */
const extra = Constants.expoConfig?.extra as
  | { apiUrl?: string; wsUrl?: string; landingUrl?: string }
  | undefined;

export const API_URL = extra?.apiUrl ?? 'http://localhost:3000';
export const WS_URL = extra?.wsUrl ?? 'ws://localhost:3000/ws';

/**
 * Landing page URL used inside the invite QR code
 * (`<landing>?c=<inviteCode>`, docs/03 §3.5). Point it at your
 * GitHub Pages site once deployed.
 */
export const LANDING_URL =
  extra?.landingUrl ?? 'https://YOUR_GITHUB_USER.github.io/yueju';

/** Absolute URL for relative photo paths returned by the API. */
export function resolveAssetUrl(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}
