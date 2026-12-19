import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/data/supabase';

export default function AuthCallbackScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { code, error_description, type } = useLocalSearchParams<{
    code?: string; error_description?: string; type?: string;
  }>();
  const [message, setMessage] = useState('Confirmando sua conta…');

  useEffect(() => {
    let active = true;
    async function finish() {
      if (error_description) {
        setMessage('Não foi possível validar este link. Solicite outro e abra o mais recente neste aparelho.');
        return;
      }
      if (typeof code !== 'string' || !code || !supabase) {
        setMessage('Não foi possível validar este link. Abra o link mais recente no aparelho em que você o solicitou.');
        return;
      }
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        if (active) setMessage('Não foi possível validar este link. Abra o link mais recente no aparelho em que você o solicitou.');
        return;
      }
      if (active) router.replace(type === 'recovery' ? '/auth?mode=reset' : '/(tabs)/config');
    }
    void finish();
    return () => { active = false; };
  }, [code, error_description, router, type]);

  return (
    <View style={styles.screen}>
      <ActivityIndicator color={palette.accent} />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: palette.background }, message: { color: palette.text, textAlign: 'center' } });
