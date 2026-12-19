import { appAlert as Alert } from '@/features/alert';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { onLocalDataChange } from '@/data/localTransaction';
import { useAuth } from '@/features/auth/AuthProvider';
import { reconcileReminders, remindersNeedPermission, requestExactReminderPermission, requestReminderPermission } from '@/features/reminders';

export function ReminderProvider() {
  const db = useSQLiteContext();
  const { ownerId, isReady, syncStatus } = useAuth();
  const reportedFailure = useRef(false);
  const warnedOwner = useRef('');
  useEffect(() => {
    if (!isReady || !ownerId) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void reconcileReminders(db, ownerId).then(async () => {
          reportedFailure.current = false;
          if (warnedOwner.current !== ownerId && await remindersNeedPermission(db, ownerId) && active) {
            warnedOwner.current = ownerId;
            Alert.alert('Ative as notificações', 'Existem lembretes salvos neste aparelho, mas as notificações estão desativadas.', [
              { text: 'Agora não', style: 'cancel' },
              { text: 'Ativar', onPress: () => { void requestReminderPermission(ownerId).then((result) => {
                if (result === 'approximate') Alert.alert('Permitir lembretes no horário', 'Para maior precisão, permita alarmes e lembretes nas configurações do Android.', [
                  { text: 'Agora não', style: 'cancel' },
                  { text: 'Abrir configurações', onPress: () => { void requestExactReminderPermission(); } },
                ]);
                if (result === 'denied') Alert.alert('Notificações desativadas', 'Permita as notificações do MeuCronograma nas configurações do aparelho.');
                else refresh();
              }).catch(() => Alert.alert('Não foi possível ativar', 'Confira as permissões de notificações nas configurações do aparelho.')); } },
            ]);
          }
        }).catch(() => {
          if (active && !reportedFailure.current) {
            reportedFailure.current = true;
            Alert.alert('Não foi possível atualizar os lembretes', 'Suas atividades continuam salvas. Confira as permissões de notificações e abra o aplicativo novamente.');
          }
        });
      }, 300);
    };
    refresh();
    const unsubscribe = onLocalDataChange(refresh);
    const app = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    const periodic = setInterval(refresh, 60 * 60 * 1000);
    return () => { active = false; clearTimeout(timer); clearInterval(periodic); unsubscribe(); app.remove(); };
  }, [db, isReady, ownerId, syncStatus]);
  return null;
}
