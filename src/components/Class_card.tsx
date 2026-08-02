import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { StyleSheet, Text, View } from "react-native";

type ClassCardProps = {
    showTask?: boolean;
    materia: string
    horario: string
    horarioF: string
    sala?: string
    cor?: string
    prof?: string
};

export default function Class_card({ showTask = false, materia, horario, horarioF, sala, cor , prof}: ClassCardProps) {
    return (
        <View style={styles.container}>
            <View style={styles.timeColumn}>
                <Text style={styles.timeText}>
                    {horario}
                </Text>
                <Text style={styles.timeText}>
                    {horarioF}
                </Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.content}>
                <Text style={styles.subjectName}>
                    {materia}
                </Text>

                <View style={styles.infoRow}>
                    <View style={styles.classroom}>
                        <FontAwesome size={12} name="building-o" color='#99BDFF' />
                        <Text style={styles.classroomText}>
                            {sala ? sala : '?'}
                        </Text>
                    </View>
                    <Text style={styles.profText}>Prof. {prof}</Text>
                </View>
                    
                {showTask ? (
                    <View style={styles.taskView}>
                        <FontAwesome size={15} name="building-o" color='#005DB7' />
                        <Text style={styles.taskText}>
                            Trabalho de Pesquisa
                        </Text>
                    </View>
                ) : null}
            </View>

        </View>
    )
}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        alignSelf: 'stretch',
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        borderLeftColor: '#1C6EA4',
        borderRadius: 8,
        borderLeftWidth: 8,
        overflow: 'hidden',
    },
    timeColumn: {
        justifyContent: 'space-around',
        alignItems: 'center',
        paddingVertical: 16,
        paddingHorizontal: 8,
    },
    timeText: {
        width: 64,
        textAlign: 'center',
        marginLeft: 5,
    },
    divider: {
        width: 1,
        height: '70%',
        backgroundColor: '#00000023',
        alignSelf: 'center',
    },
    content: {
        flex: 1,
        padding: 16,
        minWidth: 0,
    },
    subjectName: {
        fontSize: 18,
        fontWeight: 500,
        flexShrink: 1,
        flexWrap: 'wrap',
        marginBottom: 6,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        minWidth: 0,
    },
    classroom: {
        flexDirection: 'row',
        backgroundColor: '#1A4B8C',
        width: 52,
        height: '100%',
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 2,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 5,
    },
    classroomText: {
        fontSize: 12,
        fontWeight: 500,
        color: '#99BDFF',
    },
    profText: {
        marginLeft: 10,
        color: '#84878b',
        fontSize: 12,
        fontWeight: 500,
        flex: 1,
        flexShrink: 1,
        flexWrap: 'wrap',
    },
    taskView: {
        flexDirection: 'row',
        padding: 12,
        marginTop: 15,
        alignItems: 'center',
        backgroundColor: '#F2F4F7',
        borderRadius: 8,
        borderColor: '#e0e3e65d',
        borderWidth: 1,
    },
    taskText: {
        fontSize: 14,
        fontWeight: 400,
        color: '#434750',
        marginLeft: 8,
    }
})