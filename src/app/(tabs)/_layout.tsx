import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { Tabs } from "expo-router";


export default function Layout() {
    return (
        <Tabs screenOptions={{
            // Changes the top header background color
            headerStyle: {
                backgroundColor: '#1A4B8C',
            },
            // Changes the top header title and button text color
            headerTintColor: '#ffffff',
            // Changes active/inactive bottom icon tints
            tabBarActiveTintColor: '#1A4B8C',
        }}>
            <Tabs.Screen
                name="index"
                options={{
                    title: 'Home',
                    tabBarIcon: ({ color }) => <FontAwesome size={18} name="home" color={color} />,
                }}
            />
            <Tabs.Screen
                name="tasks"
                options={{
                    title: 'Atividades',
                    tabBarIcon: ({ color }) => <FontAwesome size={18} name="file" color={color} />,
                }}
            />
            <Tabs.Screen
                name="subjects"
                options={{
                    title: 'Disciplinas',
                    tabBarIcon: ({ color }) => <FontAwesome size={18} name="book" color={color} />,
                }}
            />
            <Tabs.Screen
                name="config"
                options={{
                    title: 'Configurações',
                    tabBarIcon: ({ color }) => <FontAwesome size={18} name="gear" color={color} />,
                }}
            />
        </Tabs>
    )
}