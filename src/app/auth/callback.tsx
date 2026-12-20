import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/data/supabase';
import { PrimaryButton } from '@/components/PrimaryButton';
import { userMessage } from '@/features/userMessage';

const invalidLink = 'Não foi possível validar este link. Abra o link mais recente no aparelho em que você o solicitou.';

export default function AuthCallbackScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { code, error_description, type } = useLocalSearchParams<{
    code?: string; error_description?: string; type?: string;
  }>();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setErrorMessage(null);
    async function finish() {
      if (error_description) {
        setErrorMessage('Não foi possível validar este link. Solicite outro e abra o mais recente neste aparelho.');
        return;
      }
      if (typeof code !== 'string' || !code || !supabase) {
        setErrorMessage(invalidLink);
        return;
      }
      try {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (!active) return;
        if (error) { setErrorMessage(invalidLink); return; }
        router.replace(type === 'recovery' ? '/auth?mode=reset' : '/(tabs)/config');
      } catch (failure) {
        if (active) setErrorMessage(userMessage(failure, invalidLink));
      }
    }
    void finish();
    return () => { active = false; };
  }, [code, error_description, router, type]);

  return (
    <View style={styles.screen}>
      {errorMessage ? <>
        <Text accessibilityRole="alert" style={styles.message}>{errorMessage}</Text>
        <PrimaryButton label="Voltar para entrar" onPress={() => router.replace('/auth')} />
      </> : <>
        <ActivityIndicator accessible={false} color={palette.accent} />
        <Text accessibilityLiveRegion="polite" style={styles.message}>Confirmando sua conta…</Text>
      </>}
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: palette.background }, message: { color: palette.text, textAlign: 'center' } });
