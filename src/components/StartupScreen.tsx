import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

export function StartupScreen({ onReady }: { onReady: () => void }) {
  const { width, height } = useWindowDimensions();
  const iconSize = Math.min(27, Math.max(16, width * 0.064));
  const titleSize = Math.min(32, Math.max(20, width * 0.08));
  const welcomeSize = Math.min(17, Math.max(11, width * 0.044));
  return <View style={StyleSheet.absoluteFill} onLayout={onReady} accessibilityLabel="Meu Cronograma. Carregando aplicativo.">
    <LinearGradient colors={['#1C4986', '#12335F', '#061321']} locations={[0.15, 0.5, 1]} style={styles.background}>
      <StatusBar hidden />
      <View style={[styles.brand, { transform: [{ translateY: -Math.min(22, height * 0.026) }] }]}>
        <FontAwesome name="calendar" size={iconSize} color="#FFFFFF" />
        <Text style={[styles.title, { fontSize: titleSize, marginTop: Math.min(22, width * 0.05) }]}>Meu Cronograma</Text>
        <Text style={[styles.welcome, { fontSize: welcomeSize, marginTop: Math.min(7, width * 0.025) }]}>Seja bem-vindo</Text>
      </View>
    </LinearGradient>
  </View>;
}

const styles = StyleSheet.create({
  background: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  brand: { alignItems: 'center' },
  title: { color: '#FFFFFF', fontWeight: '700', textAlign: 'center' },
  welcome: { color: '#FFFFFF', fontWeight: '500', textAlign: 'center' },
});
