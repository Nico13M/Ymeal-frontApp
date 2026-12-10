import type { AuthSession } from '@/src/services/auth';

type SessionEvent =
  | { type: 'updated'; session: AuthSession | null }
  | { type: 'rejected'; token: string | null };

const listeners = new Set<(event: SessionEvent) => void>();

export function subscribeSessionEvents(listener: (event: SessionEvent) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishSessionEvent(event: SessionEvent) {
  listeners.forEach((listener) => listener(event));
}
