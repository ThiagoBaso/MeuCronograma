import { Alert, Platform } from 'react-native';
import { appAlert } from './alert';

it('uses the native alert on a device', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const action = jest.fn();
  appAlert.alert('Excluir?', 'Confirme.', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', onPress: action }]);
  expect(alert).toHaveBeenCalledWith('Excluir?', 'Confirme.', expect.any(Array));
  expect(action).not.toHaveBeenCalled();
  alert.mockRestore();
});

it('only executes the confirmed action in the browser', () => {
  const previousPlatform = Platform.OS;
  const previousWindow = globalThis.window;
  const confirm = jest.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { confirm, alert: jest.fn() } });
  try {
    const action = jest.fn();
    const buttons = [{ text: 'Cancelar', style: 'cancel' as const }, { text: 'Excluir', onPress: action }];
    appAlert.alert('Excluir?', 'Confirme.', buttons);
    expect(action).not.toHaveBeenCalled();
    appAlert.alert('Excluir?', 'Confirme.', buttons);
    expect(action).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: previousPlatform });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: previousWindow });
  }
});
