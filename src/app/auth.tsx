import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useAuth } from '@/features/auth/AuthProvider';

type Mode = 'signIn' | 'signUp' | 'reset';

export default function AuthScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { signIn, signUp, requestPasswordReset, finishPasswordReset, isConfigured } = useAuth();
  const [mode, setMode] = useState<Mode>(params.mode === 'reset' ? 'reset' : 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetNotice, setResetNotice] = useState('');

  const titles: Record<Mode, string> = {
    signIn: 'Entre na sua conta', signUp: 'Crie sua conta', reset: 'Nova senha',
  };

  async function submit() {
    setBusy(true);
    try {
      if (mode === 'signIn') {
        await signIn(email, password);
        router.replace('/(tabs)/config');
      } else if (mode === 'signUp') {
        if (password.length < 8) {
          Alert.alert('Senha curta', 'Use pelo menos 8 caracteres.');
          return;
        }
        const needsConfirmation = await signUp(email, password);
        if (needsConfirmation) {
          Alert.alert('Confirme seu e-mail', 'Abra o link enviado para seu e-mail. Seus dados de visitante continuarão neste aparelho.');
        } else {
          router.replace('/(tabs)/config');
        }
      } else {
        if (password.length < 8) {
          Alert.alert('Senha curta', 'Use pelo menos 8 caracteres.');
          return;
        }
        await finishPasswordReset(password);
        Alert.alert('Senha atualizada', 'Você já pode continuar usando sua conta.');
        router.replace('/(tabs)/config');
      }
    } catch (error) {
      Alert.alert('Não foi possível continuar', error instanceof Error ? error.message : 'Confira os dados e tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  async function sendReset() {
    try {
      await requestPasswordReset(email);
      setResetNotice('Enviamos um link para redefinir sua senha. Abra o link para cadastrar uma nova senha.');
    } catch (error) {
      Alert.alert('Não foi possível enviar', error instanceof Error ? error.message : 'Tente novamente.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.hero}>
        <Text style={styles.brand}>Meu Cronograma</Text>
        <Text style={styles.title}>{titles[mode]}</Text>
        <Text style={styles.description}>Acesse seus horários e atividades em todos os seus aparelhos.</Text>
      </View>
      <View style={styles.form}>
        {mode !== 'reset' ? <FormField label="E-mail" value={email} onChangeText={setEmail} placeholder="voce@email.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" /> : null}
        {mode === 'signUp' || mode === 'signIn' || params.mode === 'reset' ? <FormField label={mode === 'reset' ? 'Nova senha' : 'Senha'} value={password} onChangeText={setPassword} placeholder="Pelo menos 8 caracteres" secureTextEntry autoCapitalize="none" /> : null}
        <PrimaryButton label={mode === 'signIn' ? 'Entrar' : mode === 'signUp' ? 'Criar conta' : 'Salvar nova senha'} onPress={() => void submit()} loading={busy} disabled={!isConfigured || (mode === 'reset' ? !password : !email.trim())} />
        {mode === 'signIn' ? (
          <>
            <Pressable onPress={() => void sendReset()} style={styles.textButton}><Text style={styles.link}>Esqueci minha senha</Text></Pressable>
            {resetNotice ? <Text style={styles.notice}>{resetNotice}</Text> : null}
            <Pressable onPress={() => setMode('signUp')} style={styles.textButton}><Text style={styles.body}>Ainda não tem conta? <Text style={styles.link}>Criar conta</Text></Text></Pressable>
          </>
        ) : mode === 'signUp' ? (
          <Pressable onPress={() => setMode('signIn')} style={styles.textButton}><Text style={styles.body}>Já tem conta? <Text style={styles.link}>Entrar</Text></Text></Pressable>
        ) : null}
        {!isConfigured ? <Text style={styles.warning}>Configure URL e chave pública do Supabase para habilitar autenticação.</Text> : null}
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flexGrow: 1, backgroundColor: palette.background, justifyContent: 'center', padding: 22 },
  hero: { backgroundColor: palette.chrome, marginHorizontal: -22, marginTop: -30, paddingHorizontal: 24, paddingVertical: 42, borderBottomLeftRadius: 26, borderBottomRightRadius: 26 },
  brand: { color: palette.onChrome, fontSize: 18, fontWeight: '700', marginBottom: 26 },
  title: { color: palette.onChrome, fontSize: 25, fontWeight: '700' },
  description: { color: palette.selected, fontSize: 14, lineHeight: 20, marginTop: 9 },
  form: { paddingTop: 28, gap: 4 },
  textButton: { alignItems: 'center', padding: 10 },
  body: { color: palette.muted, fontSize: 14 },
  link: { color: palette.link, fontSize: 14, fontWeight: '700' },
  warning: { color: palette.warning, backgroundColor: palette.warningFill, padding: 13, borderRadius: 10, marginTop: 10, lineHeight: 19 },
  notice: { color: palette.accent, textAlign: 'center', lineHeight: 20 },
});
