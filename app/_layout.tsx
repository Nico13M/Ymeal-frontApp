import { Stack } from 'expo-router';
import { SessionProvider, useSession } from '@/src/context/SessionProvider';
import { palette } from '@/constants/design';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

export default function RootLayout() {
  return <SessionProvider><RootNavigator /></SessionProvider>;
}

function RootNavigator() {
  const { checking, session, error, retry } = useSession();
  if (checking || error) {
    return (
      <View style={styles.status}>
        {checking ? <ActivityIndicator size="large" color={palette.primaryDark} /> : <>
          <Text style={styles.error} accessibilityRole="alert">{error}</Text>
          <Pressable onPress={retry} style={styles.retry} accessibilityRole="button"><Text style={styles.retryText}>Réessayer</Text></Pressable>
        </>}
      </View>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="connexion" />
      <Stack.Screen name="register" />
      <Stack.Screen name="onboarding" options={{ headerShown: false }} />
      <Stack.Screen name="mot-de-passe" />
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="config-profil/index" />
        <Stack.Screen name="modifier-profil/index" />
        <Stack.Screen name="recipe/[id]" />
        <Stack.Screen name="favorites" />
        <Stack.Screen name="modal" options={{ presentation: 'modal' }} />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  status: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 20, backgroundColor: palette.background },
  error: { maxWidth: 420, textAlign: 'center', fontSize: 15, lineHeight: 24, color: palette.text },
  retry: { backgroundColor: palette.primaryDark, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 14 },
  retryText: { color: '#FFF', fontWeight: '700' },
});
