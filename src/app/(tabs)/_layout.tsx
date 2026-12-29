import { usePalette } from '@/features/appearance/AppearanceProvider';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Tabs } from 'expo-router';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function Layout() {
  const palette = usePalette();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(8, insets.bottom);
  const tabHeight = 60 + bottomPadding + Math.ceil(Math.max(0, fontScale - 1) * 36);
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: palette.chrome },
      headerTintColor: palette.onChrome,
      headerTitleStyle: { fontWeight: '700' },
      tabBarActiveTintColor: palette.tabActive,
      tabBarInactiveTintColor: palette.tabInactive,
      tabBarStyle: { height: tabHeight, paddingBottom: bottomPadding, paddingTop: 5, backgroundColor: palette.tabBar, borderTopColor: palette.border },
      sceneStyle: { backgroundColor: palette.background },
    }}>
      <Tabs.Screen name="index" options={{
        title: 'Meu Cronograma',
        tabBarLabel: 'Home',
        tabBarIcon: ({ color }) => <FontAwesome size={18} name="home" color={color} />,
      }} />
      <Tabs.Screen name="tasks" options={{
        title: 'Atividades',
        tabBarIcon: ({ color }) => <FontAwesome size={18} name="calendar" color={color} />,
      }} />
      <Tabs.Screen name="subjects" options={{
        title: 'Disciplinas',
        tabBarIcon: ({ color }) => <FontAwesome size={18} name="book" color={color} />,
      }} />
      <Tabs.Screen name="config" options={{
        title: 'Configurações',
        tabBarIcon: ({ color }) => <FontAwesome size={18} name="gear" color={color} />,
      }} />
    </Tabs>
  );
}
