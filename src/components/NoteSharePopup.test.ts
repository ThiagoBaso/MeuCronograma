import { createElement } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { NoteSharePopup } from './NoteSharePopup';

jest.mock('@react-native-vector-icons/fontawesome', () => ({ FontAwesome: () => null }));

it.each([['pdf', 'Enviar como PDF'], ['package', 'Enviar cópia editável']] as const)('identifies the busy %s action and blocks another export', async (format, label) => {
  let finish!: () => void;
  const onShare = jest.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const onClose = jest.fn();
  await render(createElement(NoteSharePopup, { onShare, onClose }));
  await fireEvent.press(screen.getByRole('button', { name: label }));
  expect(screen.getByRole('button', { name: label }).props.accessibilityState).toEqual({ busy: true, disabled: true });
  expect(screen.getByText('Preparando arquivo…').props.accessibilityLiveRegion).toBe('polite');
  const other = format === 'pdf' ? 'Enviar cópia editável' : 'Enviar como PDF';
  expect(screen.getByRole('button', { name: other }).props.accessibilityState).toEqual({ busy: false, disabled: true });
  await fireEvent.press(screen.getByRole('button', { name: other }));
  expect(onShare).toHaveBeenCalledTimes(1);
  expect(onShare).toHaveBeenCalledWith(format, false);
  await act(async () => { finish(); });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('announces failure and re-enables sharing without closing the popup', async () => {
  const onClose = jest.fn();
  await render(createElement(NoteSharePopup, { onClose, onShare: jest.fn(async () => { throw new Error('internal failure'); }) }));
  await fireEvent.press(screen.getByRole('button', { name: 'Enviar como PDF' }));
  expect(screen.getByRole('alert').props.accessibilityLiveRegion).toBe('assertive');
  expect(screen.getByRole('button', { name: 'Enviar como PDF' }).props.accessibilityState).toEqual({ busy: false, disabled: false });
  expect(onClose).not.toHaveBeenCalled();
});
