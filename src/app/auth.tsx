import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { useThemedStyles } from '@/features/appearance/AppearanceProvider';
import { usePalette } from '@/features/appearance/AppearanceProvider';
import type { Palette } from '@/features/appearance/palette';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useAuth } from '@/features/auth/AuthProvider';

type Mode = 'signIn' | 'signUp' | 'reset';
type AuthOperation = Mode | 'recovery';
const operationMessages: Record<AuthOperation, string> = {
  signIn: 'Entrando…', signUp: 'Criando conta…', reset: 'Atualizando senha…', recovery: 'Solicitando recuperação…',
};

export default function AuthScreen() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { signIn, signUp, requestPasswordReset, finishPasswordReset, isConfigured } = useAuth();
  const [mode, setMode] = useState<Mode>(params.mode === 'reset' ? 'reset' : 'signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [operation, setOperation] = useState<AuthOperation | null>(null);
  const busy = operation !== null;
  const [resetNotice, setResetNotice] = useState('');
  const focusScope = useRef<object | null>(null);
  const request = useRef<object | null>(null);
  useFocusEffect(useCallback(() => {
    focusScope.current = {};
    request.current = null;
    setOperation(null);
    return () => { focusScope.current = null; request.current = null; };
  }, []));

  function canRequest() { return Boolean(focusScope.current && !request.current && isConfigured); }
  function beginRequest(kind: AuthOperation) {
    const scope = focusScope.current;
    const token = {};
    request.current = token;
    setOperation(kind);
    setResetNotice('');
    return () => focusScope.current === scope && request.current === token;
  }
  function finishRequest(current: () => boolean) {
    if (!current()) return;
    request.current = null;
    setOperation(null);
  }

  const titles: Record<Mode, string> = {
    signIn: 'Entre na sua conta', signUp: 'Crie sua conta', reset: 'Nova senha',
  };
  function validateEmail() {
    const value = email.trim();
    if (!value || value.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      Alert.alert('Confira seu e-mail', 'Informe um endereço válido, como voce@exemplo.com.');
      return false;
    }
    return true;
  }

  async function submit() {
    if (!canRequest() || (mode !== 'reset' && !validateEmail())) return;
    const current = beginRequest(mode);
    try {
      if (mode === 'signIn') {
        await signIn(email, password);
        if (!current()) return;
        router.replace('/(tabs)/config');
      } else if (mode === 'signUp') {
        if (password.length < 8) {
          Alert.alert('Senha curta', 'Use pelo menos 8 caracteres.');
          return;
        }
        const needsConfirmation = await signUp(email, password);
        if (!current()) return;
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
        if (!current()) return;
        Alert.alert('Senha atualizada', 'Você já pode continuar usando sua conta.');
        router.replace('/(tabs)/config');
      }
    } catch (error) {
      if (current()) Alert.alert('Não foi possível continuar', userMessage(error, 'Confira os dados e tente novamente.'));
    } finally {
      finishRequest(current);
    }
  }

  async function sendReset() {
    if (!canRequest()) return;
    if (!email.trim()) {
      Alert.alert('Informe seu e-mail', 'Digite o e-mail da sua conta para solicitar a recuperação.');
      return;
    }
    if (!validateEmail()) return;
    const current = beginRequest('recovery');
    try {
      await requestPasswordReset(email);
      if (!current()) return;
      setResetNotice('Se houver uma conta para este e-mail, você receberá um link para redefinir sua senha. Confira também a pasta de spam.');
    } catch (error) {
      if (current()) Alert.alert('Não foi possível enviar', userMessage(error, 'Tente novamente.'));
    } finally { finishRequest(current); }
  }

  return (
    <ScrollView style={styles.viewport} contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.content}>
        <View style={styles.brandRow}>
          <View style={styles.brandIcon}><FontAwesome name="calendar-check-o" size={20} color={palette.accent} /></View>
          <Text style={styles.brand}>Meu Cronograma</Text>
        </View>
        <View style={styles.intro}>
          <Text style={styles.title}>{titles[mode]}</Text>
          <Text style={styles.description}>{mode === 'reset'
            ? 'Escolha uma nova senha para sua conta.'
            : 'Acesse seus horários, atividades e anotações nos seus aparelhos.'}</Text>
        </View>
        {mode !== 'reset' && <View style={styles.tabs}>
          {(['signIn', 'signUp'] as const).map((item) => <Pressable key={item} accessibilityRole="tab"
            accessibilityState={{ selected: mode === item, disabled: busy }} disabled={busy}
            onPress={() => { if (!focusScope.current || request.current) return; setMode(item); setResetNotice(''); }} style={[styles.tab, mode === item && styles.activeTab]}>
            <Text style={[styles.tabText, mode === item && styles.activeTabText]}>{item === 'signIn' ? 'Entrar' : 'Criar conta'}</Text>
          </Pressable>)}
        </View>}
        <View style={styles.form}>
          {mode !== 'reset' && <FormField label="E-mail" accessibilityLabel="E-mail" value={email} onChangeText={(value) => {
            if (request.current) return;
            if (value !== email) setResetNotice('');
            setEmail(value);
          }} editable={!busy}
            placeholder="voce@email.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" />}
          <FormField label={mode === 'reset' ? 'Nova senha' : 'Senha'} accessibilityLabel={mode === 'reset' ? 'Nova senha' : 'Senha'}
            value={password} onChangeText={setPassword} editable={!busy} placeholder={mode === 'signIn' ? 'Digite sua senha' : 'Pelo menos 8 caracteres'}
            secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'} />
          {mode === 'signIn' && <Pressable accessibilityRole="button" accessibilityLabel="Esqueci minha senha"
            accessibilityState={{ disabled: busy || !isConfigured, busy: operation === 'recovery' }}
            disabled={busy || !isConfigured} onPress={() => void sendReset()} style={styles.forgot}>
            <Text style={styles.link}>Esqueci minha senha</Text>
          </Pressable>}
          {resetNotice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{resetNotice}</Text> : null}
          {operation && <Text accessibilityLiveRegion="polite" style={styles.progress}>{operationMessages[operation]}</Text>}
          <PrimaryButton label={mode === 'signIn' ? 'Entrar' : mode === 'signUp' ? 'Criar conta' : 'Salvar nova senha'}
            onPress={() => void submit()} loading={busy && operation !== 'recovery'} disabled={busy || !isConfigured || (mode === 'reset' ? !password : !email.trim())} />
          {!isConfigured ? <Text accessibilityLiveRegion="polite" style={styles.warning}>O acesso à conta está indisponível. Você pode continuar usando o app offline, sem entrar em uma conta.</Text> : null}
        </View>
      </View>
    </ScrollView>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  viewport: { flex: 1, backgroundColor: palette.background },
  screen: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  content: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 32 },
  brandIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: palette.selected, alignItems: 'center', justifyContent: 'center' },
  brand: { color: palette.text, fontSize: 16, fontWeight: '700' },
  intro: { gap: 8, marginBottom: 24 },
  title: { color: palette.text, fontSize: 26, lineHeight: 33, fontWeight: '700' },
  description: { color: palette.muted, fontSize: 15, lineHeight: 22 },
  tabs: { flexDirection: 'row', backgroundColor: palette.raised, borderRadius: 11, padding: 4, marginBottom: 24 },
  tab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: palette.surface, borderColor: palette.border, borderWidth: 1 },
  tabText: { color: palette.muted, fontSize: 14, fontWeight: '600' },
  activeTabText: { color: palette.text },
  form: { gap: 2 },
  progress: { color: palette.muted, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  forgot: { alignSelf: 'flex-end', minHeight: 38, justifyContent: 'center', marginTop: -8, marginBottom: 8 },
  link: { color: palette.link, fontSize: 14, fontWeight: '600' },
  warning: { color: palette.warning, backgroundColor: palette.warningFill, padding: 13, borderRadius: 10, marginTop: 14, lineHeight: 19 },
  notice: { color: palette.text, backgroundColor: palette.selected, padding: 12, borderRadius: 10, lineHeight: 20, marginBottom: 12 },
});
