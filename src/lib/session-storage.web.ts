// A reload preserves the session; closing the tab ends it. No localStorage fallback.
export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return typeof window === 'undefined' ? null : window.sessionStorage.getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    if (typeof window === 'undefined') throw new Error('Le stockage de session est indisponible.');
    window.sessionStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(key);
  },
};
