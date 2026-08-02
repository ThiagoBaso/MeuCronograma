import { Stack } from 'expo-router';

export default function Layout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="notes/[id]"
        options={{
          title: "Anotaçoes",
          headerShown: true,
          headerStyle: {
            backgroundColor: '#1A4B8C',
          },
          headerTintColor: '#ffffff',
        }}
      />
    </Stack>
  );
}
