import { Alert, Platform, type AlertButton, type AlertOptions } from 'react-native';

// Browser dialogs support one confirmation and an optional cancel action.
// Never execute a destructive action when a browser dialog is unavailable.
export const appAlert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    if (Platform.OS !== 'web') {
      if (options) return Alert.alert(title, message, buttons, options);
      return Alert.alert(title, message, buttons);
    }
    if (typeof window === 'undefined') return;
    const text = [title, message].filter(Boolean).join('\n\n');
    const actions = buttons?.filter((button) => button.style !== 'cancel') ?? [];
    const cancel = buttons?.find((button) => button.style === 'cancel');
    if (cancel || actions.length > 1) {
      // Existing call sites use at most one non-cancel action.
      if (actions.length > 1) throw new Error('O navegador não oferece esta seleção.');
      if (window.confirm(text)) actions[0]?.onPress?.();
      else cancel?.onPress?.();
    } else {
      window.alert(text);
      actions[0]?.onPress?.();
    }
  },
};

export function confirmTaskCompletion(title: string, confirm: () => void, cancel: () => void) {
  appAlert.alert('Concluir atividade?', `Marcar “${title}” como concluída?`, [
    { text: 'Cancelar', style: 'cancel', onPress: cancel },
    { text: 'Concluir', onPress: confirm },
  ], { cancelable: false });
}
