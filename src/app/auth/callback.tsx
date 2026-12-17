import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/data/supabase';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const { code, error_description, type } = useLocalSearchParams<{
    code?: string; error_description?: string; type?: string;
  }>();
  const [message, setMessage] = useState('Confirmando sua conta…');

  useEffect(() => {
    let active = true;
    async function finish() {
      if (error_description) {
        setMessage(error_description);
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
      <ActivityIndicator color="#1A4B8C" />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16, backgroundColor: '#F5F7FA' }, message: { color: '#434750', textAlign: 'center' } });
