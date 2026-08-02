import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Task_card from '../../components/Task_card';

const DATA = [
  { id: '1', title: 'First Item' },
  { id: '2', title: 'Second Item' },
  { id: '3', title: 'Third Item' },
  { id: '4', title: 'First Item' },
  { id: '5', title: 'Second Item' },
  { id: '6', title: 'Third Item' },
  { id: '7', title: 'First Item' },
  { id: '8', title: 'Second Item' },
  { id: '9', title: 'Third Item' },
];

export default function Index() {

    const renderItem = ({ item }: { item: { title: string } }) => (
        <Task_card/>
    );

    return (
        <View style={styles.container}>
            <View style={styles.status}>
                <View style={{ gap: 5 }}>
                    <Text style={{ fontSize: 16, color: '#434750', fontWeight: 500 }}>
                        Status Geral
                    </Text>
                    <Text style={{ fontSize: 16, color: '#1A4B8C' }}>
                        6 atividades pendentes
                    </Text>
                </View>
                <View style={styles.icom}>
                    <FontAwesome size={38} name="book" color='#710008' />
                </View>
            </View>

            <FlatList
                showsVerticalScrollIndicator={false}
                data={DATA}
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