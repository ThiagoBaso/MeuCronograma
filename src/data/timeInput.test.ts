import { formatTimeInput } from './timeInput';

it('formats partial, complete and pasted times without blocking deletion', () => {
  expect(['', '1', '12', '123', '1234', '12:34'].map(formatTimeInput))
    .toEqual(['', '1', '12', '12:3', '12:34', '12:34']);
  expect(formatTimeInput('12:3')).toBe('12:3');
  expect(formatTimeInput('12:')).toBe('12');
  expect(formatTimeInput('12:345')).toBe('12:34');
});
