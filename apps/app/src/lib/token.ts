/**
 * Sitzungs-Token für iOS und Android, nur im Keychain bzw. Keystore
 * (ADR 0006). Im Web gibt es kein Token: Dort trägt das HttpOnly-Cookie die
 * Sitzung, JavaScript sieht es nie.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'gt.session-token';
/** Nur auf diesem Gerät und nur entsperrt lesbar, nicht in Backups. */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const usesToken = Platform.OS !== 'web';

let cached: string | null | undefined;

export async function sessionToken(): Promise<string | null> {
  if (!usesToken) return null;
  cached ??= await SecureStore.getItemAsync(KEY, OPTIONS);
  return cached;
}

export async function saveSessionToken(token: string): Promise<void> {
  if (!usesToken) return;
  await SecureStore.setItemAsync(KEY, token, OPTIONS);
  cached = token;
}

export async function clearSessionToken(): Promise<void> {
  if (!usesToken) return;
  cached = null;
  await SecureStore.deleteItemAsync(KEY, OPTIONS);
}
