import { useSession } from '@/src/context/SessionProvider';

export default function useRequireAuth() {
  const { checking, session } = useSession();
  // Keep private screens blocked until their route has been replaced.
  return { checking: checking || !session };
}
