import { isWrappingMidnightOverwritten } from '../WrappingMidnightWarning';

jest.mock('../../../../context/EditContext', () => ({}));

describe('isWrappingMidnightOverwritten', () => {
  test.each([
    ['Fr 16:00-01:00; Sa 12:00-01:00', true],
    ['Fr 16:00-01:00, Sa 12:00-01:00', false],
    ['Mo-Fr 09:00-17:00; Sa 10:00-12:00', false],
    ['invalid value', false],
    ['', false],
    [undefined, false],
  ])('%s => %s', (value, expected) => {
    expect(isWrappingMidnightOverwritten(value)).toBe(expected);
  });
});
