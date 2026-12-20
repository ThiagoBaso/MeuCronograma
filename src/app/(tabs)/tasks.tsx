import { userMessage } from '@/features/userMessage';
import { appAlert as Alert } from '@/features/alert';
import { usePalette, useThemedStyles } from '@/features/appearance/AppearanceProvider';
import { mixColor, readableColor } from '@/data/themeContrast';
import type { Palette } from '@/features/appearance/palette';
import Checkbox from 'expo-checkbox';
import { useFocusEffect } from 'expo-router';
import { FontAwesome } from '@react-native-vector-icons/fontawesome';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ColorOptions } from '@/components/ColorOptions';
import { ChoicePopup } from '@/components/ChoicePopup';
import { DateField } from '@/components/DateField';
import { EmptyState } from '@/components/EmptyState';
import { FormField } from '@/components/FormField';
import { PrimaryButton } from '@/components/PrimaryButton';
import { SelectField, SelectOptionList } from '@/components/SelectField';
import { TaskNotes } from '@/components/TaskNotes';
import { FREQUENCY_LABELS, RecurrenceOptions, type FrequencyChoice } from '@/components/RecurrenceOptions';
import { useSQLiteContext } from 'expo-sqlite';
import { deleteTask, listSubjects, listTasks, saveTask, setTaskCompleted } from '@/data/repositories';
import { formatDateDisplay, localDateKey, parseDateInput, toDateInput } from '@/data/time';
import { refreshRecurringTasks, saveRecurringTask, stopRecurringTask } from '@/data/recurringTasks';
import { dateFromKey } from '@/data/recurrence';
import { REMINDER_OFFSETS, reminderDate, type ReminderOffset } from '@/data/reminderTime';
import { formatTimeInput } from '@/data/timeInput';
import { reconcileReminders, requestExactReminderPermission, requestReminderPermission } from '@/features/reminders';
import { useTaskRefresh } from '@/features/useTaskRefresh';
import { useAuth } from '@/features/auth/AuthProvider';
import { SUBJECT_COLORS, type ColorId, type MissedPolicy, type SubjectWithSchedule, type TaskWithSubject } from '@/types/domain';

export default function TasksScreen() {
  const { ownerId, isReady } = useAuth();
  return <TaskSession key={JSON.stringify([ownerId, isReady])} />;
}

function TaskSession() {
  const palette = usePalette();
  const styles = useThemedStyles(createStyles);
  const db = useSQLiteContext();
  const { ownerId, isReady, isGuest, syncNow, syncStatus } = useAuth();
  const mounted = useRef(true);
  const focused = useRef(true);
  const session = useRef(0);
  const formVersion = useRef(0);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; session.current++; }; }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => {
      focused.current = false; session.current++;
      if (mounted.current) invalidateHistory();
      else historyRequest.current++;
    };
  }, []));
  function captureSession() {
    const version = session.current;
    return () => mounted.current && focused.current && session.current === version;
  }
  function captureFormSession() {
    const isCurrent = captureSession();
    const version = formVersion.current;
    return () => isCurrent() && formVersion.current === version;
  }
  const pendingCompletions = useRef(new Set<string>());
  const [completingIds, setCompletingIds] = useState(new Set<string>());
  const [tasks, setTasks] = useState<TaskWithSubject[]>([]);
  const [subjects, setSubjects] = useState<SubjectWithSchedule[]>([]);
  const [showCompleted, setShowCompleted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState<TaskWithSubject | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDateInput, setDueDateInput] = useState(toDateInput(new Date()));
  const [dueTimeInput, setDueTimeInput] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<ReminderOffset>(null);
  const [subjectId, setSubjectId] = useState('');
  const [colorId, setColorId] = useState<ColorId>('red');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [frequency, setFrequency] = useState<FrequencyChoice>('none');
  const [weekdays, setWeekdays] = useState<number[]>([new Date().getDay()]);
  const [endDateInput, setEndDateInput] = useState('');
  const [missedPolicy, setMissedPolicy] = useState<MissedPolicy>('carry');
  const [editScope, setEditScope] = useState<'only' | 'following'>('only');
  const [routineHistory, setRoutineHistory] = useState<TaskWithSubject[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequest = useRef(0);
  const historyBusy = useRef(false);
  useEffect(() => () => { historyRequest.current++; }, []);
  function invalidateHistory() {
    historyRequest.current++; historyBusy.current = false;
    setHistoryLoading(false); setHistoryError(null);
  }
  const [noteBusy, setNoteBusy] = useState(false);
  const [noteHasDraft, setNoteHasDraft] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [openChoice, setOpenChoice] = useState<'reminder' | 'frequency' | 'color' | null>(null);
  const formLocked = saving || noteBusy || Boolean(editing && completingIds.has(editing.id));
  const settingsSummary = [
    subjects.find((subject) => subject.id === subjectId)?.name ?? (subjectId ? editing?.subjectName : null) ?? 'Sem disciplina',
    dueDateInput.trim() || 'Sem data',
    frequency !== 'none' ? FREQUENCY_LABELS[frequency] : null,
  ].filter(Boolean).join(' · ');

  const reload = useCallback(async (isCurrent: () => boolean) => {
    if (!isReady || !ownerId) return;
    await refreshRecurringTasks(db, ownerId);
    const [nextTasks, nextSubjects] = await Promise.all([
      listTasks(db, ownerId, showCompleted ? 'history' : 'pending'), listSubjects(db, ownerId, 'all'),
    ]);
    if (!isCurrent()) return;
    setTasks(nextTasks);
    setSubjects(nextSubjects);
  }, [db, isReady, ownerId, showCompleted, syncStatus]);

  const refresh = useTaskRefresh(reload, { inline: true, ready: isReady && Boolean(ownerId), scope: `${ownerId}:${showCompleted}` });

  function openForm(task?: TaskWithSubject) {
    if (!focused.current || savingRef.current || (task && pendingCompletions.current.has(task.id))) return;
    formVersion.current++;
    invalidateHistory();
    setEditing(task ?? null);
    setTitle(task?.title ?? '');
    setDescription(task?.description ?? '');
    setDueDateInput(task ? (task.dueDate ? formatDateDisplay(task.dueDate) : '') : toDateInput(new Date()));
    setDueTimeInput(task?.dueTime ?? '');
    setReminderMinutes(task?.reminderMinutes ?? null);
    setSubjectId(task?.subjectId ?? '');
    setColorId(task?.colorId ?? 'red');
    setFrequency(task?.recurrence?.frequency ?? 'none');
    setWeekdays(task?.recurrence?.weekdays ?? [new Date().getDay()]);
    setEndDateInput(task?.recurrence?.endDate ? formatDateDisplay(task.recurrence.endDate) : '');
    setMissedPolicy(task?.recurrence?.missedPolicy ?? 'carry');
    setEditScope('only');
    setRoutineHistory(null);
    setNoteBusy(false);
    setNoteHasDraft(false);
    setSettingsExpanded(!task);
    setOpenChoice(null);
    setVisible(true);
  }

  async function save() {
    if (!ownerId || formLocked || savingRef.current || historyLoading || (editing && pendingCompletions.current.has(editing.id))) return;
    const isCurrent = captureSession();
    if (!isCurrent()) return;
    if (noteHasDraft) { Alert.alert('Anotação em edição', 'Salve a anotação ou cancele a edição antes de salvar a atividade.'); return; }
    const dueDate = dueDateInput.trim() ? parseDateInput(dueDateInput) : null;
    const dueTime = dueTimeInput.trim() || null;
    if (!title.trim()) { Alert.alert('Falta o título', 'Informe o nome da atividade.'); return; }
    if (dueDateInput.trim() && !dueDate) { setSettingsExpanded(true); Alert.alert('Data inválida', 'Informe a data no formato DD/MM/AAAA ou deixe em branco.'); return; }
    if (dueTime && (!dueDate || !/^([01]\d|2[0-3]):[0-5]\d$/.test(dueTime))) {
      setSettingsExpanded(true);
      Alert.alert('Horário inválido', 'Para definir um horário, informe uma data e use o formato HH:MM.'); return;
    }
    if (reminderMinutes !== null && (!dueDate || !dueTime)) {
      setSettingsExpanded(true); Alert.alert('Falta data ou horário', 'Informe a data e o horário para ativar o lembrete.'); return;
    }
    try { reminderDate(dueDate, dueTime, reminderMinutes); }
    catch (error) { setSettingsExpanded(true); Alert.alert('Horário inválido', userMessage(error, 'Confira o horário.')); return; }

    savingRef.current = true; setSaving(true); setOpenChoice(null);
    try {
      const input = {
        id: editing?.id, title, description, dueDate, dueTime, reminderMinutes, subjectId: subjectId || null, colorId,
        completed: editing?.completed ?? false,
      };
      if (frequency === 'none') await saveTask(db, ownerId, input);
      else {
        if (!dueDate) throw new Error('Informe a data inicial da atividade recorrente.');
        const endDate = endDateInput.trim() ? parseDateInput(endDateInput) : null;
        if ((!editing?.seriesId || editScope === 'following') && endDateInput.trim() && !endDate) {
          throw new Error('Informe a data final no formato DD/MM/AAAA ou deixe em branco.');
        }
        const keepAnchor = editing?.recurrence?.frequency === frequency && editing.occurrenceDate === dueDate;
        await saveRecurringTask(db, ownerId, input, {
          frequency, weekdays, startDate: dueDate, endDate,
          anchorDate: keepAnchor ? editing.recurrence!.anchorDate : dueDate, missedPolicy,
        }, editScope);
      }
      if (!isCurrent()) return;
      if (reminderMinutes !== null) {
        let permission: Awaited<ReturnType<typeof requestReminderPermission>> | null = null;
        try { permission = await requestReminderPermission(ownerId); }
        catch { if (isCurrent()) Alert.alert('Não foi possível verificar as notificações', 'A atividade foi salva, mas não foi possível solicitar ou conferir a permissão de notificações. Tente novamente ao editar o lembrete ou confira as configurações do aparelho.'); }
        if (!isCurrent()) return;
        if (permission === 'denied') Alert.alert('Notificações desativadas', 'A atividade foi salva, mas os lembretes só poderão ser exibidos após você permitir as notificações nas configurações do aparelho.');
        if (permission === 'approximate') Alert.alert('Permitir lembretes no horário', 'Para maior precisão, permita alarmes e lembretes nas configurações do Android. Sem essa permissão, os avisos podem atrasar.', [
          { text: 'Agora não', style: 'cancel' },
          { text: 'Abrir configurações', onPress: () => { if (isCurrent()) void requestExactReminderPermission().catch((error) => { if (isCurrent()) showError(error); }); } },
        ]);
        if (permission !== null && permission !== 'denied') await reconcileReminders(db, ownerId).catch(() => {
          if (isCurrent()) Alert.alert('Não foi possível programar o lembrete', 'A atividade foi salva. Abra novamente o aplicativo e confira as permissões de notificações.');
        });
      }
      if (!isCurrent()) return;
      setVisible(false);
      await refresh.retry();
      if (isCurrent()) void syncNow().catch(() => undefined);
    } catch (error) {
      if (isCurrent()) {
        setSettingsExpanded(true);
        Alert.alert('Não foi possível salvar', userMessage(error, 'Tente novamente.'));
      }
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  async function runTaskChange(taskId: string, action: () => Promise<unknown>, isCurrent: () => boolean, errorTitle: string) {
    if (!isCurrent() || savingRef.current || pendingCompletions.current.has(taskId)) return;
    savingRef.current = true; setSaving(true); invalidateHistory();
    try {
      await action();
      if (!isCurrent()) return;
      formVersion.current++;
      setVisible(false);
      void syncNow().catch(() => undefined);
      await refresh.retry();
    } catch (error) {
      if (isCurrent()) Alert.alert(errorTitle, userMessage(error, 'Tente novamente.'));
    } finally {
      savingRef.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  function remove(task: TaskWithSubject) {
    const isCurrent = captureFormSession();
    if (!isCurrent() || formLocked || savingRef.current || pendingCompletions.current.has(task.id)) return;
    if (noteHasDraft) { Alert.alert('Anotação em edição', 'Salve a anotação ou cancele a edição antes de remover a atividade.'); return; }
    if (task.seriesId) {
      Alert.alert('Cancelar ocorrência?', 'Somente esta ocorrência será removida. As outras datas e o histórico continuam disponíveis.', [
        { text: 'Voltar', style: 'cancel' },
        { text: 'Cancelar ocorrência', style: 'destructive', onPress: () => {
          void runTaskChange(task.id, () => stopRecurringTask(db, ownerId, task.id, 'only'), isCurrent, 'Não foi possível cancelar a ocorrência');
        } },
      ]);
      return;
    }
    const description = isGuest ? 'Ela será removida deste aparelho.' : syncStatus === 'offline'
      ? 'Ela será removida deste aparelho. A exclusão será enviada à sua conta quando houver conexão.'
      : 'Ela será removida deste aparelho. A exclusão será enviada à sua conta na próxima sincronização.';
    Alert.alert('Excluir atividade?', description, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => {
        void runTaskChange(task.id, () => deleteTask(db, ownerId, task.id), isCurrent, 'Não foi possível excluir');
      } },
    ]);
  }

  async function toggle(task: TaskWithSubject, completed: boolean) {
    if (pendingCompletions.current.has(task.id) || savingRef.current) return;
    const isCurrent = captureSession();
    if (!isCurrent()) return;
    pendingCompletions.current.add(task.id);
    setCompletingIds(new Set(pendingCompletions.current));
    try {
      await setTaskCompleted(db, ownerId, task.id, completed);
      if (!isCurrent()) return;
      void syncNow().catch(() => undefined);
      await refresh.retry();
    } catch (error) { if (isCurrent()) showError(error); }
    finally {
      pendingCompletions.current.delete(task.id);
      if (mounted.current) setCompletingIds(new Set(pendingCompletions.current));
    }
  }

  function showError(error: unknown) {
    Alert.alert('Não foi possível atualizar', userMessage(error, 'Tente novamente.'));
  }

  function stopFollowing(task: TaskWithSubject) {
    const isCurrent = captureFormSession();
    if (!isCurrent() || formLocked || savingRef.current || pendingCompletions.current.has(task.id)) return;
    if (noteHasDraft) { Alert.alert('Anotação em edição', 'Salve a anotação ou cancele a edição antes de encerrar a repetição.'); return; }
    Alert.alert('Encerrar repetição?', 'As próximas ocorrências pendentes serão canceladas a partir da ocorrência escolhida ou de hoje, se ela já passou. Conclusões e ocorrências anteriores serão preservadas.', [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Encerrar', onPress: () => {
        void runTaskChange(task.id, () => stopRecurringTask(db, ownerId, task.id, 'following'), isCurrent, 'Não foi possível encerrar a repetição');
      } },
    ]);
  }

  async function openHistory() {
    if (!focused.current || !visible || !editing?.recurrenceRootId || formLocked || historyBusy.current) return;
    if (noteHasDraft) { Alert.alert('Anotação em edição', 'Salve a anotação ou cancele a edição antes de abrir o histórico.'); return; }
    const request = ++historyRequest.current;
    const rootId = editing.recurrenceRootId;
    historyBusy.current = true; setHistoryLoading(true); setHistoryError(null);
    try {
      const all = await listTasks(db, ownerId);
      if (request !== historyRequest.current) return;
      setRoutineHistory(all.filter((task) => task.recurrenceRootId === rootId &&
        ((task.occurrenceDate ?? '') <= localDateKey() || task.completed || task.status === 'cancelled'))
        .sort((a, b) => (b.occurrenceDate ?? '').localeCompare(a.occurrenceDate ?? '')));
    } catch { if (request === historyRequest.current) setHistoryError('Não foi possível carregar o histórico da rotina. Tente novamente.'); }
    finally { if (request === historyRequest.current) { historyBusy.current = false; setHistoryLoading(false); } }
  }

  function closeForm() {
    if (formLocked) return;
    formVersion.current++;
    invalidateHistory();
    if (routineHistory) { setRoutineHistory(null); return; }
    if (noteHasDraft) {
      const isCurrent = captureFormSession();
      Alert.alert('Descartar anotação não salva?', 'O texto em edição ainda não foi salvo.', [
        { text: 'Continuar escrevendo', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => {
          if (!isCurrent() || savingRef.current) return;
          formVersion.current++;
          setVisible(false);
        } },
      ]);
    } else setVisible(false);
  }

  return (
    <View style={styles.screen}>
      <View style={styles.summary}>
        <View>
          <Text style={styles.summaryTitle}>Status geral</Text>
          {refresh.loaded || !refresh.error ? (
            <Text style={styles.summaryText}>{refresh.loaded ? `${tasks.length} ${tasks.length === 1 ? 'atividade' : 'atividades'} ${showCompleted ? 'no histórico' : tasks.length === 1 ? 'pendente' : 'pendentes'}` : 'Carregando atividades'}</Text>
          ) : (
            <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.summaryText}>Não foi possível carregar as atividades</Text>
          )}
        </View>
        <View style={styles.summaryIcon}><FontAwesome name="list-alt" size={22} color={palette.danger} /></View>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {refresh.error && <View>
          {refresh.loaded && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={styles.description}>Não foi possível atualizar as atividades.</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente"
            accessibilityState={{ busy: refresh.loading, disabled: refresh.loading }} disabled={refresh.loading}
            onPress={refresh.retryIfIdle} style={styles.retryAction}>
            <Text style={refresh.loading ? styles.description : styles.secondaryText}>
              {refresh.loading && !refresh.loaded ? 'Tentando novamente…' : 'Tentar novamente'}
            </Text>
          </Pressable>
        </View>}
        {refresh.loaded && refresh.loading && <Text accessibilityLiveRegion="polite" style={styles.description}>Atualizando atividades…</Text>}
        {!refresh.loaded && !refresh.error ? <ActivityIndicator accessibilityLabel="Carregando atividades" color={palette.accent} /> :
        !refresh.loaded ? null : tasks.length === 0 ? (
          <View>
          <EmptyState
            title={showCompleted ? 'Nenhuma atividade no histórico' : 'Nenhuma atividade por enquanto'}
            description={showCompleted ? 'Conclusões, ocorrências não concluídas e atividades canceladas com anotações ficam aqui.' : 'Adicione uma atividade para acompanhar seus prazos.'}
          />
          {!showCompleted && <Pressable accessibilityRole="button" disabled={!isReady}
            onPress={() => openForm()} style={styles.emptyAction}>
            <FontAwesome name="plus" size={14} color={palette.secondary} />
            <Text style={styles.secondaryText}>Criar atividade</Text>
          </Pressable>}
          </View>
        ) : tasks.map((task) => {
          const subjectColor = SUBJECT_COLORS.find((color) => color.id === task.subjectColorId)?.value ?? palette.accent;
          const tagColor = mixColor(palette.surface, subjectColor, 0.14);
          const taskColor = SUBJECT_COLORS.find((color) => color.id === task.colorId)?.value ?? palette.accent;
          return (
            <View key={task.id} style={styles.card}>
              <View style={[styles.accent, { backgroundColor: taskColor }]} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Editar atividade ${task.title}`} disabled={completingIds.has(task.id) || saving}
                accessibilityState={{ disabled: completingIds.has(task.id) || saving, busy: completingIds.has(task.id) }} style={styles.cardBody} onPress={() => openForm(task)}>
                <View style={[styles.subjectTag, { backgroundColor: tagColor }]}>
                  <Text style={[styles.subjectText, { color: readableColor(subjectColor, tagColor) }]} numberOfLines={1}>{task.subjectName}{task.subjectArchivedAt ? ' · Arquivada' : ''}</Text>
                </View>
                <Text style={[styles.taskTitle, task.completed && styles.completedTitle]}>{task.title}</Text>
                {task.description ? <Text style={styles.description} numberOfLines={2}>{task.description}</Text> : null}
                <Text style={styles.date}><FontAwesome name="calendar-o" size={13} color={palette.muted} />  {task.dueDate ? formatDateDisplay(task.dueDate) : 'Sem data'}{task.dueTime ? ` · ${task.dueTime}` : ''}</Text>
                {completingIds.has(task.id) && <Text accessibilityLiveRegion="polite" style={styles.description}>Atualizando atividade…</Text>}
                {task.recurrence && <Text style={styles.description}><FontAwesome name="repeat" size={11} /> {FREQUENCY_LABELS[task.recurrence.frequency]}</Text>}
                {task.status === 'missed' && <Text style={styles.missed}>Não concluída</Text>}
                {task.status === 'cancelled' && <Text style={styles.description}>Cancelada · anotações preservadas</Text>}
              </Pressable>
              {task.status !== 'cancelled' && <Checkbox
                accessibilityLabel={`${task.completed ? 'Reabrir' : 'Concluir'} ${task.title}`}
                disabled={completingIds.has(task.id) || saving}
                accessibilityState={{ busy: completingIds.has(task.id), disabled: completingIds.has(task.id) || saving }}
                value={task.completed}
                onValueChange={(value) => void toggle(task, value)}
                color={task.completed ? palette.success : undefined}
                style={styles.checkbox}
              />}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable style={styles.secondaryButton} onPress={() => { refresh.reset(); setShowCompleted((value) => !value); }}>
          <Text style={styles.secondaryText}>{showCompleted ? 'Ver pendentes' : 'Ver histórico'}</Text>
        </Pressable>
        <Pressable accessibilityLabel="Adicionar atividade" disabled={!isReady} style={[styles.addButton, !isReady && { opacity: 0.55 }]} onPress={() => openForm()}>
          <FontAwesome name="plus" size={18} color={palette.onPrimary} />
        </Pressable>
      </View>

      <Modal visible={visible} animationType="slide" onRequestClose={closeForm}>
        <KeyboardAvoidingView style={styles.modal} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView edges={['top']} style={styles.headerSafe}><View style={styles.modalHeader}>
            <Pressable disabled={formLocked} onPress={closeForm} style={styles.headerAction}><Text style={styles.cancel}>Voltar</Text></Pressable>
            <Text numberOfLines={1} style={styles.modalTitle}>{routineHistory ? 'Histórico da rotina' : editing?.status === 'cancelled' ? 'Histórico da atividade' : editing ? 'Editar atividade' : 'Adicionar atividade'}</Text>
            {editing && editing.status !== 'cancelled' && !routineHistory ? <Pressable disabled={formLocked} style={styles.headerAction} accessibilityLabel={editing.seriesId ? 'Cancelar ocorrência' : 'Excluir atividade'} onPress={() => remove(editing)}><FontAwesome name="trash-o" size={21} color={palette.onChrome} /></Pressable> : <View style={{ width: 44 }} />}
          </View></SafeAreaView>
          <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            {routineHistory ? <>
              {routineHistory.length === 0 && <EmptyState title="Sem ocorrências anteriores" description="O andamento desta rotina ficará disponível aqui." />}
              {routineHistory.map((task) => <View key={task.id} style={styles.historyCard}>
                <Text style={styles.taskTitle}>{task.title}</Text>
                <Text style={styles.date}>{task.dueDate ? formatDateDisplay(task.dueDate) : 'Sem data'}{task.dueTime ? ` · ${task.dueTime}` : ''}</Text>
                <Text style={task.status === 'missed' ? styles.missed : styles.description}>
                  {task.status === 'completed' ? 'Concluída' : task.status === 'missed' ? 'Não concluída' : task.status === 'cancelled' ? 'Cancelada' : 'Pendente'}
                </Text>
                {task.completedAt && <Text style={styles.description}>Concluída em {new Date(task.completedAt).toLocaleString('pt-BR')}</Text>}
              </View>)}
              {visible && editing?.recurrenceRootId && <TaskNotes key={`routine:${editing.recurrenceRootId}`} rootId={editing.recurrenceRootId} />}
            </> : editing?.status === 'cancelled' ? <>
              <Text style={styles.taskTitle}>{editing.title}</Text>
              <Text style={styles.description}>Esta atividade foi cancelada. Suas anotações continuam disponíveis para consulta.</Text>
              {visible && <TaskNotes key={editing.id} taskId={editing.id} readOnly />}
              {editing.recurrenceRootId && <Pressable style={styles.secondaryButton} onPress={() => void openHistory()}>
                <Text style={styles.secondaryText}>Ver histórico da rotina</Text>
              </Pressable>}
            </> : <>
            <FormField label="Título" accessibilityLabel="Título da atividade" editable={!formLocked} value={title} onChangeText={(value) => { if (!savingRef.current) setTitle(value); }}
              placeholder="Título da atividade..." returnKeyType="next" style={styles.titleInput} />
            <FormField label="Descrição (opcional)" accessibilityLabel="Descrição da atividade" editable={!formLocked} value={description}
              onChangeText={(value) => { if (!savingRef.current) setDescription(value); }} placeholder="Adicione uma descrição..." multiline style={styles.descriptionInput} />
            <Pressable accessibilityRole="button" accessibilityLabel="Configurações da atividade"
              accessibilityHint="Disciplina, data, horário, repetição e tema"
              accessibilityState={{ expanded: settingsExpanded, disabled: formLocked }}
              disabled={formLocked} onPress={() => setSettingsExpanded((value) => !value)} style={styles.settingsBar}>
              <FontAwesome name="sliders" size={17} color={palette.accent} />
              <View style={styles.settingsLabel}>
                <Text style={styles.settingsTitle}>Configurações</Text>
                <Text style={styles.settingsSummary} numberOfLines={1}>{settingsSummary}</Text>
              </View>
              <FontAwesome name={settingsExpanded ? 'angle-up' : 'angle-down'} size={20} color={palette.muted} />
            </Pressable>
            {settingsExpanded && <View style={styles.settingsContent}>
            {editing?.seriesId && <>
              <Text style={styles.label}>Aplicar alterações a</Text>
              <View style={styles.subjectChoices}>
                {(['only', 'following'] as const).filter((scope) => scope === 'only' || (!editing.completed &&
                  (editing.occurrenceDate ?? '') >= localDateKey() && (editing.dueDate ?? '') >= localDateKey())).map((scope) => (
                  <Pressable key={scope} disabled={formLocked} accessibilityRole="radio" accessibilityState={{ selected: editScope === scope, disabled: formLocked }}
                    onPress={() => { setEditScope(scope); setOpenChoice(null); }} style={[styles.subjectChoice, editScope === scope && styles.subjectChoiceSelected]}>
                    <Text style={[styles.subjectChoiceText, editScope === scope && styles.subjectChoiceTextSelected]}>{scope === 'only' ? 'Somente esta' : 'Esta e as próximas'}</Text>
                  </Pressable>
                ))}
              </View>
            </>}
            <SelectField label="Disciplina (opcional)" disabled={formLocked} value={subjectId} onChange={setSubjectId} options={[
              { value: '', label: 'Sem disciplina' },
              ...subjects.filter((subject) => !subject.archivedAt || subject.id === editing?.subjectId)
                .map((subject) => ({ value: subject.id, label: `${subject.name}${subject.archivedAt ? ' · Arquivada' : ''}` })),
            ]} />
            <View style={styles.dateTimeRow}>
            <View style={styles.dateColumn}>
            <DateField
              disabled={formLocked}
              label={frequency === 'none' ? 'Data' : editing?.seriesId && editScope === 'only' ? 'Data da ocorrência' : 'Data inicial'}
              value={dueDateInput}
              onChangeText={setDueDateInput}
            />
            </View>
            <View style={styles.timeColumn}>
            <FormField label="Horário" editable={!formLocked} value={dueTimeInput} onChangeText={(value) => { if (!savingRef.current) setDueTimeInput(formatTimeInput(value)); }}
              placeholder="HH:MM" keyboardType="number-pad" maxLength={5} />
            </View>
            </View>
            {dueDateInput && frequency === 'none' ? <Pressable disabled={formLocked} accessibilityRole="button" onPress={() => { if (!savingRef.current) { setDueDateInput(''); setDueTimeInput(''); } }} style={styles.clearDate}>
              <Text style={styles.clearDateText}>Deixar sem data</Text>
            </Pressable> : null}
            <View style={styles.compactRow}>
              <View style={styles.compactField}>
                <Text style={styles.compactLabel}>Lembrete</Text>
                <Pressable disabled={formLocked} accessibilityRole="button" accessibilityLabel="Lembrete" accessibilityState={{ expanded: openChoice === 'reminder', disabled: formLocked }}
                  onPress={() => { Keyboard.dismiss(); setOpenChoice(openChoice === 'reminder' ? null : 'reminder'); }} style={styles.compactControl}>
                  <Text numberOfLines={2} style={styles.compactValue}>{reminderMinutes === null ? 'Desativado' : reminderMinutes === 0 ? 'No horário' : reminderMinutes === 60 ? '1 hora antes' : `${reminderMinutes} min antes`}</Text>
                  <FontAwesome name={openChoice === 'reminder' ? 'angle-up' : 'angle-down'} size={16} color={palette.muted} />
                </Pressable>
              </View>
              <View style={styles.compactField}>
                <Text style={styles.compactLabel}>Repetição</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Repetição"
                  accessibilityState={{ expanded: openChoice === 'frequency', disabled: Boolean(formLocked || (editing?.seriesId && editScope === 'only') || editing?.completed) }}
                  disabled={Boolean(formLocked || (editing?.seriesId && editScope === 'only') || editing?.completed)}
                  onPress={() => { Keyboard.dismiss(); setOpenChoice(openChoice === 'frequency' ? null : 'frequency'); }} style={styles.compactControl}>
                  <Text numberOfLines={2} style={styles.compactValue}>{FREQUENCY_LABELS[frequency]}</Text>
                  <FontAwesome name={openChoice === 'frequency' ? 'angle-up' : 'angle-down'} size={16} color={palette.muted} />
                </Pressable>
              </View>
              <View style={styles.compactField}>
                <Text style={styles.compactLabel}>Cor</Text>
                <Pressable disabled={formLocked} accessibilityRole="button" accessibilityLabel="Escolher cor da atividade"
                  accessibilityState={{ expanded: openChoice === 'color', disabled: formLocked }} onPress={() => { Keyboard.dismiss(); setOpenChoice(openChoice === 'color' ? null : 'color'); }} style={styles.compactControl}>
                  <View style={[styles.colorDot, { backgroundColor: SUBJECT_COLORS.find((color) => color.id === colorId)?.value }]} />
                  <FontAwesome name={openChoice === 'color' ? 'angle-up' : 'angle-down'} size={16} color={palette.muted} />
                </Pressable>
              </View>
            </View>
            {openChoice === 'reminder' && !formLocked && <ChoicePopup title="Lembrete" onClose={() => setOpenChoice(null)}><SelectOptionList
              value={reminderMinutes === null ? 'off' : String(reminderMinutes)}
              onChange={(value) => { setReminderMinutes(value === 'off' ? null : Number(value) as ReminderOffset); setOpenChoice(null); }}
              options={REMINDER_OFFSETS.map((offset) => ({ value: offset === null ? 'off' : String(offset),
                label: offset === null ? 'Desativado' : offset === 0 ? 'No horário' : offset === 60 ? '1 hora antes' : `${offset} min antes` }))} /></ChoicePopup>}
            {openChoice === 'frequency' && !formLocked && <ChoicePopup title="Repetição" onClose={() => setOpenChoice(null)}><SelectOptionList value={frequency}
              options={(Object.keys(FREQUENCY_LABELS) as FrequencyChoice[]).filter((value) => !editing?.seriesId || value !== 'none')
                .map((value) => ({ value, label: FREQUENCY_LABELS[value] }))}
              onChange={(value) => { setFrequency(value); setOpenChoice(null);
                if (value === 'weekly' && weekdays.length === 0) {
                  const date = parseDateInput(dueDateInput);
                  setWeekdays([date ? dateFromKey(date).getDay() : new Date().getDay()]);
                }
              }} /></ChoicePopup>}
            {openChoice === 'color' && !formLocked && <ChoicePopup title="Cor da atividade" onClose={() => setOpenChoice(null)}><ColorOptions value={colorId} onChange={(value) => { setColorId(value); setOpenChoice(null); }} /></ChoicePopup>}
            {Platform.OS === 'web' && reminderMinutes !== null && <Text style={styles.reminderHint}>Os lembretes são exibidos no aplicativo do celular.</Text>}
            {Platform.OS !== 'web' && reminderMinutes !== null && frequency !== 'none' && <Text style={styles.reminderHint}>Abra o aplicativo periodicamente para renovar os lembretes das próximas ocorrências.</Text>}
            {(!editing?.seriesId || editScope === 'following') && !editing?.completed && <RecurrenceOptions
              disabled={formLocked}
              frequency={frequency} weekdays={weekdays} onWeekdaysChange={setWeekdays} endDate={endDateInput}
              onEndDateChange={setEndDateInput} missedPolicy={missedPolicy} onMissedPolicyChange={setMissedPolicy} />}
            {editing?.seriesId && <Pressable disabled={formLocked} style={styles.clearDate} onPress={() => stopFollowing(editing)}>
              <Text style={styles.missed}>Encerrar próximas repetições</Text>
            </Pressable>}
            </View>}
            {visible && <TaskNotes key={editing?.id ?? 'new'} taskId={editing?.id} disabled={saving}
              onBusyChange={setNoteBusy} onDraftChange={setNoteHasDraft} />}
            {historyLoading && <Text accessibilityLiveRegion="polite" style={styles.description}>Carregando histórico da rotina…</Text>}
            {historyError && <Text accessibilityRole="alert" style={styles.missed}>{historyError}</Text>}
            {editing?.seriesId && <Pressable accessibilityRole="button" accessibilityLabel="Ver histórico da rotina" accessibilityState={{ busy: historyLoading, disabled: formLocked || historyLoading }} disabled={formLocked || historyLoading} style={styles.historyLink} onPress={() => void openHistory()}>
              <FontAwesome name="history" size={15} color={palette.secondary} /><Text style={styles.clearDateText}>Ver histórico da rotina</Text>
            </Pressable>}
            </>}
          </ScrollView>
          {!routineHistory && editing?.status !== 'cancelled' && <SafeAreaView edges={['bottom']} style={styles.saveFooter}>
            <PrimaryButton label={editing ? 'Salvar alterações' : 'Salvar atividade'} onPress={() => void save()} loading={saving} disabled={noteBusy || historyLoading} />
          </SafeAreaView>}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (palette: Palette) => StyleSheet.create({
  screen: { flex: 1, padding: 16, backgroundColor: palette.background, gap: 12 },
  summary: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, borderRadius: 14, paddingHorizontal: 18, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', elevation: 1 },
  summaryTitle: { color: palette.text, fontSize: 15 },
  summaryText: { color: palette.accent, fontSize: 16, marginTop: 3 },
  summaryIcon: { width: 46, height: 46, borderRadius: 23, backgroundColor: palette.dangerFill, alignItems: 'center', justifyContent: 'center' },
  list: { gap: 12, paddingBottom: 8 },
  emptyAction: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 8 },
  card: { minHeight: 112, flexDirection: 'row', backgroundColor: palette.card, borderRadius: 13, borderWidth: 1, borderColor: palette.border, overflow: 'hidden', elevation: 1 },
  accent: { width: 7 },
  cardBody: { flex: 1, padding: 14, paddingRight: 58, gap: 5 },
  subjectTag: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  subjectText: { fontWeight: '600', fontSize: 14 },
  taskTitle: { color: palette.text, fontSize: 16, fontWeight: '600' },
  completedTitle: { textDecorationLine: 'line-through', color: palette.completed },
  description: { color: palette.muted, fontSize: 13 },
  date: { color: palette.muted, fontSize: 14, marginTop: 3 },
  checkbox: { position: 'absolute', top: 17, right: 16 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 7, paddingBottom: 4 },
  secondaryButton: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: palette.secondary, fontSize: 15, fontWeight: '600' },
  retryAction: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  addButton: { width: 52, height: 52, borderRadius: 16, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center', elevation: 2 },
  modal: { flex: 1, backgroundColor: palette.background },
  headerSafe: { backgroundColor: palette.chrome },
  modalHeader: { minHeight: 58, backgroundColor: palette.chrome, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { flex: 1, textAlign: 'center', color: palette.onChrome, fontSize: 17, fontWeight: '700' },
  headerAction: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancel: { color: palette.onChrome, fontSize: 14 },
  form: { padding: 16, paddingBottom: 24 },
  titleInput: { fontSize: 17, fontWeight: '600', minHeight: 46 },
  descriptionInput: { fontSize: 15, lineHeight: 21, minHeight: 76 },
  settingsBar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, backgroundColor: palette.raised },
  settingsLabel: { flex: 1, gap: 3 },
  settingsTitle: { color: palette.text, fontSize: 14, fontWeight: '600' },
  settingsSummary: { color: palette.muted, fontSize: 12 },
  settingsContent: { paddingTop: 16, paddingBottom: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  saveFooter: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, backgroundColor: palette.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
  label: { color: palette.text, fontSize: 14, fontWeight: '600', marginBottom: 8 },
  subjectChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  subjectChoice: { maxWidth: '100%', borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: palette.surface },
  subjectChoiceSelected: { borderColor: palette.control, backgroundColor: palette.selected },
  subjectChoiceText: { color: palette.text, fontSize: 13 },
  subjectChoiceTextSelected: { color: palette.selectedText, fontWeight: '700' },
  dateTimeRow: { flexDirection: 'row', gap: 12 },
  dateColumn: { flex: 1.25, minWidth: 0 },
  timeColumn: { flex: 1, minWidth: 0 },
  compactRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  compactField: { flex: 1, minWidth: 0, gap: 6 },
  compactLabel: { color: palette.text, fontSize: 13, fontWeight: '600' },
  compactControl: { minHeight: 48, paddingHorizontal: 9, borderWidth: 1, borderColor: palette.inputBorder, borderRadius: 12,
    backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  compactValue: { color: palette.text, fontSize: 12, flex: 1 },
  colorDot: { width: 26, height: 26, borderRadius: 13 },
  reminderHint: { color: palette.muted, fontSize: 12, marginBottom: 12 },
  clearDate: { alignSelf: 'flex-start', paddingVertical: 8, marginBottom: 10 },
  clearDateText: { color: palette.secondary, fontSize: 13, fontWeight: '600' },
  missed: { color: palette.danger, fontSize: 13 },
  historyLink: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start', marginTop: 6 },
  historyCard: { padding: 14, borderRadius: 12, backgroundColor: palette.card, gap: 6, marginBottom: 10 },
});
