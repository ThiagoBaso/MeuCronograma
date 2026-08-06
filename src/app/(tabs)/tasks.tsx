import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Task_card from '../../components/Task_card';
import { TASKS_MOCK } from '../../mocks/tasks';
import { Task } from '../../types/task';


export default function Index() {

    const renderItem = ({ item }: { item: Task }) => (
        <Task_card task={item}/>
    );

    return (
        <View style={styles.container}>
            <View style={styles.status}>
                <View style={{ gap: 5 }}>
                    <Text style={{ fontSize: 16, color: '#434750', fontWeight: 500 }}>
                        Status Geral
                    </Text>
                    <Text style={{ fontSize: 16, color: '#1A4B8C' }}>
                        {TASKS_MOCK.filter(t => !t.concluida).length} atividades pendentes
                    </Text>
                </View>
                <View style={styles.icom}>
                    <FontAwesome size={38} name="book" color='#710008' />
                </View>
            </View>

            <FlatList
                showsVerticalScrollIndicator={false}
                data={TASKS_MOCK}
                renderItem={renderItem}
                keyExtractor={(item) => item.id}
                style={styles.task_list}
                contentContainerStyle={{gap:12}}
            />

            <View style={{flexDirection:'row', width:'90%', justifyContent:'space-between'}}>
                <TouchableOpacity style={{borderColor:'#C3C6D2', borderWidth:1, paddingVertical:12, paddingHorizontal:20, borderRadius:12}}>
                    <Text style={{color:'#005DB7', fontSize: 16}}>Ver Concluidas</Text>
                </TouchableOpacity>
                <TouchableOpacity style={{backgroundColor:'#005DB7', paddingVertical:12, paddingHorizontal:20, borderRadius:16}}>
                    <Text style={{color:'#ffffff', fontSize: 22}}>+</Text>
                </TouchableOpacity>
            </View>

        </View>
    )
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        //justifyContent: 'space-evenly',
        alignItems: 'center',
        margin: 15,
        gap: 15,
    },
    status: {
        backgroundColor: '#FFFFFF',
        width: '90%',
        flexDirection: 'row',
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'space-between'
    },
    icom: {
        backgroundColor: '#FFDAD6', padding: 0, borderRadius: 100, width: 60, height: 60, alignItems: 'center', justifyContent: 'center'
    },
    task_list: {
        width: '100%',
        maxHeight: '100%',
        //alignItems:'center',
        //justifyContent: 'center',
        gap: 12,
        overflow: 'scroll'
    }
})