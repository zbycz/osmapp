import { parseComplexOpeningHours } from '../complex';
import { intl } from '../../../../../services/intl';
import { SimpleOpeningHoursTable } from '../types';

const PRAGUE = [14.4208, 50.088] as [number, number];
const ADDRESS = { country_code: 'cz', state: '' };

const setUp = (lang: string, isImperial = false) => {
  intl.lang = lang;
  window.localStorage.setItem('userSettings', JSON.stringify({ isImperial }));
};

const daysTable = (value: string): SimpleOpeningHoursTable =>
  parseComplexOpeningHours(value, PRAGUE, ADDRESS).daysTable;

describe('parseComplexOpeningHours', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2024-05-01T10:00:00Z')); // Wednesday
    setUp('en');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders midnight at the end of an interval as 24:00', () => {
    expect(daysTable('Mo-Su 09:00-00:00').mo).toEqual(['09:00-24:00']);
    expect(daysTable('Mo-Su 09:00-24:00').mo).toEqual(['09:00-24:00']);
  });

  it('keeps midnight at the beginning of an interval as 00:00', () => {
    expect(daysTable('Mo-Su 00:00-06:00').mo).toEqual(['00:00-06:00']);
    expect(daysTable('Mo-Su 00:00-01:00,19:00-24:00').fr).toEqual([
      '19:00-01:00',
    ]);
  });

  it('renders the whole day as a single translation', () => {
    expect(daysTable('24/7').mo).toEqual(['opening_hours.all_day']);
    expect(daysTable('Mo-Su 00:00-24:00').mo).toEqual([
      'opening_hours.all_day',
    ]);
  });

  it('does not touch times which are close to midnight', () => {
    expect(daysTable('Mo-Su 11:00-24:30').mo).toEqual(['11:00-00:30']);
    expect(daysTable('Mo-Su 11:00-23:59').mo).toEqual(['11:00-23:59']);
  });

  it('uses the local time format', () => {
    setUp('cs');
    expect(daysTable('Mo-Su 09:00-00:00').mo).toEqual(['9:00-24:00']);

    setUp('en', true);
    expect(daysTable('Mo-Su 09:00-00:00').mo).toEqual(['9:00 AM-12:00 AM']);
  });

  it('does not cut off an interval at the end of the displayed week', () => {
    // the last day of the week window used to be truncated at midnight
    expect(daysTable('Mo-Su 19:00-01:00').tu).toEqual(['19:00-01:00']);
    expect(daysTable('Mo-Su 19:00-01:00').th).toEqual(['19:00-01:00']);
  });

  it('keeps time wrapping midnight when the next day has its own rule', () => {
    const value =
      'Mo-Th 16:00-00:00; Fr 16:00-01:00; Sa 12:00-01:00; Su 12:00-23:00';

    expect(daysTable(value)).toEqual({
      su: ['12:00-23:00'],
      mo: ['16:00-24:00'],
      tu: ['16:00-24:00'],
      we: ['16:00-24:00'],
      th: ['16:00-24:00'],
      fr: ['16:00-01:00'],
      sa: ['12:00-01:00'],
      ph: [],
    });
  });

  it('still lets a next day rule overwrite the previous rule', () => {
    const table = daysTable('Mo-Sa 18:00-02:00; Su 10:00-14:00');

    expect(table.sa).toEqual(['18:00-02:00']);
    expect(table.su).toEqual(['10:00-14:00']);
    expect(table.mo).toEqual(['18:00-02:00']);
  });

  it('shows a maybe status while inside an unknown interval', () => {
    jest.setSystemTime(new Date('2024-05-01T12:00:00Z')); // Wednesday, inside

    const result = parseComplexOpeningHours(
      'Tu-Sa 11:00-17:00 "Bookings by email only"',
      PRAGUE,
      ADDRESS,
    );

    expect(result.daysTable.tu).toEqual(['11:00-17:00']);
    expect(result.daysTable.sa).toEqual(['11:00-17:00']);
    expect(result.maybeReasonsByDay.tu).toEqual(['Bookings by email only']);
    expect(result.maybeReasonsByDay.mo).toEqual([]);
    expect(result.status).toBe('maybe');
    expect(result.maybe).toBe(true);
    expect(result.maybeReasons).toEqual(['Bookings by email only']);
  });

  it('shows closed outside an unknown interval', () => {
    // Wednesday 10:00 UTC — before the maybe interval starts
    const result = parseComplexOpeningHours(
      'Tu-Sa 11:00-17:00 "Bookings by email only"',
      PRAGUE,
      ADDRESS,
    );

    expect(result.status).toBe('closed');
    expect(result.maybe).toBe(true);
    expect(result.maybeReasons).toEqual(['Bookings by email only']);
  });

  it('keeps the known status when there is a known interval', () => {
    const result = parseComplexOpeningHours(
      'We 10:00-17:00; Sa "by appointment"',
      PRAGUE,
      ADDRESS,
    );

    expect(result.status).toBe('opened');
    expect(result.maybe).toBe(false);
    expect(result.daysTable.sa).toEqual(['opening_hours.all_day']);
    expect(result.maybeReasonsByDay.sa).toEqual(['by appointment']);
    expect(result.maybeReasons).toEqual(['by appointment']);
  });
});
