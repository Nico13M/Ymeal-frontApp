import * as SecureStore from 'expo-secure-store';

// Native implementation. Metro resolves session-storage.web.ts for browsers.
export const sessionStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};
