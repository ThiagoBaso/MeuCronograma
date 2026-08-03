import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Class_card from '../../components/Class_card';
import { HORARIOS_MOCK } from '../../mocks/horarios';
import { MATERIAS_MOCK } from '../../mocks/materias';
import { AulaDoDia, getAulasDoDia } from '../../utils/getAulasDoDia';



export default function Index() {

    const [dataAtual, setDataAtual] = useState(new Date());
    const [aulas, setAulas] = useState<AulaDoDia[]>([])

    const router = useRouter();

    const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
    const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

    function formatarCabecalho(data: Date): string {
    const diaSemana = DIAS_SEMANA[data.getDay()];
    const dia = data.getDate();
    const mes = MESES[data.getMonth()];

    return `${diaSemana}, ${dia} ${mes}`;
    }

    useEffect(() => {
        setAulas(getAulasDoDia(dataAtual, HORARIOS_MOCK, MATERIAS_MOCK))
    }, [dataAtual])

    return (
        <View style={styles.container}>
            <View style={styles.day_bar}>
                <TouchableOpacity style={styles.btnDay} onPress={() => setDataAtual(new Date(dataAtual.setDate(dataAtual.getDate() - 1)))}>
                    <FontAwesome size={28} name="angle-left" color='#434750' />
                </TouchableOpacity>
                <Text style={{ fontSize: 18, fontWeight: 500, color:'#00346D' }}>{formatarCabecalho(dataAtual)}</Text>
                <TouchableOpacity style={styles.btnDay} onPress={() => setDataAtual(new Date(dataAtual.setDate(dataAtual.getDate() + 1)))}>
                    <FontAwesome size={28} name="angle-right" color='#434750' />
                </TouchableOpacity>
            </View>

            <FlatList
                showsVerticalScrollIndicator={false}
                style={styles.task_list}
                contentContainerStyle={styles.listContent}
                data={aulas}
                keyExtractor={(item, index) => `${item.horarioId}-${index}`}
                ItemSeparatorComponent={() => <View style={styles.separator} />}
                renderItem={({ item }) => (
                  <Pressable onPress={() => router.push(`/notes/${item.materiaId}`)}>
                    <Class_card showTask={item.materiaId==='3'} materia={item.materiaNome} horario={item.horaInicio} horarioF={item.horaFim} sala={item.sala } cor={item.cor} prof={item.prof}/>
                  </Pressable>  
                )}
            />
        </View>
    )
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        //justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#F2F4F7',
        gap: 15
    },
    day_bar: {
        width: '90%',
        height: 60,
        alignItems: 'center',
        justifyContent: 'space-around',
        backgroundColor: '#FFFFFF',
        marginTop: 15,
        borderRadius: 8,
        flexDirection: 'row'
    },
    btnDay: {
        //backgroundColor:'red',
        paddingVertical:13,
        paddingHorizontal:40
        //height:'100%',
        //width:100
    },
    subjects_list: {
        width: '90%',
        height: 'auto',
        alignItems: 'center',
        justifyContent: 'center',
        //backgroundColor: '#FFFFFF' 
        gap: 12
    },
        task_list: {
        width: '90%',
        flex: 1,
        marginTop: 10
    },
    listContent: {
        paddingBottom: 16,
    },
    separator: {
        height: 12,
    }
})