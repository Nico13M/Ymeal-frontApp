import { useSession } from '@/src/context/SessionProvider';
import { Redirect } from 'expo-router';

export default function StartPage() {
  const { session } = useSession();
  return <Redirect href={session ? '/(tabs)' : '/connexion'} />;
}
