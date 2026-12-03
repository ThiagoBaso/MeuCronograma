import { SUBJECT_COLORS } from './domain';

describe('activity color options', () => {
  it('exposes the six stable palette identifiers used by local and remote storage', () => {
    expect(SUBJECT_COLORS.map((color) => color.id)).toEqual([
      'red', 'blue', 'purple', 'yellow', 'green', 'orange',
    ]);
  });
});
