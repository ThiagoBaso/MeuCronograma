import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import Checkbox from 'expo-checkbox';
import { StyleSheet, Text, View } from "react-native";
import { Task } from '../types/task';

interface TaskCardProps {
    task: Task;
}

export default function Class_card({ task }: TaskCardProps) {

    //const [isChecked, setChecked] = useState(false);

    return (
        <View style={styles.container}>
            <Text style={{ fontSize: 18, fontWeight: 500 }}>
                {task.titulo}
            </Text>
            <Text style={{ fontSize: 16 }}>
                {task.descricao}
            </Text>
            <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
                <FontAwesome size={14} name="calendar-o" color='#99BDFF' />
                <Text style={{ fontSize: 14 }}>
                    {task.dataEntrega}
                </Text>
            </View>

            <Checkbox
                style={styles.checkbox}
                value={task.concluida}
                onValueChange={(value) => {
                    // Handle checkbox change if needed
                }}
                color={task.concluida ? '#1C6EA4' : undefined}
            />

        </View>
    )
}

const styles = StyleSheet.create({
    container: {
        width: '90%',
        height: 'auto',
        justifyContent: 'center',
        //alignItems: 'center',
        backgroundColor: '#FFFFFF',
        gap: 5,
        flexDirection: 'column',
        borderLeftColor: '#1C6EA4',
        borderRadius: 8,
        borderLeftWidth: 8,
        padding: 16,
        alignSelf: 'center'
    },
    checkbox: {
        margin: 8,
        position:'absolute',
        top:16,
        right:16,
    }
})