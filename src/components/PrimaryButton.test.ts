import { createElement } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { PrimaryButton } from './PrimaryButton';

it('keeps its accessible name and reports busy while preventing repeated submissions', async () => {
  const submit = jest.fn();
  const view = await render(createElement(PrimaryButton, { label: 'Salvar atividade', onPress: submit, loading: true }));
  const button = screen.getByRole('button', { name: 'Salvar atividade' });
  expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  await fireEvent.press(button);
  expect(submit).not.toHaveBeenCalled();
  await view.rerender(createElement(PrimaryButton, { label: 'Salvar atividade', onPress: submit }));
  await fireEvent.press(screen.getByRole('button', { name: 'Salvar atividade' }));
  expect(submit).toHaveBeenCalledTimes(1);
});
