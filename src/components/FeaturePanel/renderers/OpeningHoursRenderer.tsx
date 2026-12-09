import React from 'react';
import styled from '@emotion/styled';
import AccessTime from '@mui/icons-material/AccessTime';
import { Alert } from '@mui/material';
import { useToggleState } from '../../helpers';
import { t } from '../../../services/intl';
import { ToggleButton } from '../helpers/ToggleButton';
import { parseOpeningHours } from './openingHours';
import { SimpleOpeningHoursTable } from './openingHours/types';
import { useFeatureContext } from '../../utils/FeatureContext';
import { Status } from './openingHours/complex';

const Table = styled.table`
  margin: 1em;

  th {
    width: 100px;
    text-align: left;
    font-weight: normal;
    vertical-align: baseline;
  }
`;

const StatusText = styled.span<{ status: Status }>`
  color: ${({ status }) => {
    switch (status) {
      case 'opened':
        return '#4caf50'; // green
      case 'closed':
        return '#f44336'; // red
      case 'opens-soon':
        return '#ff9800'; // orange
      case 'closes-soon':
        return '#ffc107'; // amber/yellow
      case 'maybe':
        return '#9e9e9e'; // grey
      default:
        return 'inherit';
    }
  }};
`;

// const weekDays = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
const weekDays = t('opening_hours.days_su_mo_tu_we_th_fr_sa').split('|');

const formatTimes = (times: string[]) =>
  times.length ? times.map((x) => x.replace(/:00/g, '')).join(', ') : '-';

const formatDescription = (
  status: Status,
  days: SimpleOpeningHoursTable,
  maybe: boolean,
) => {
  const timesByDay = Object.values(days);
  const day = new Date().getDay();
  const today = timesByDay[day];
  const todayTime = formatTimes(today);
  const isOpenedToday = today.length;

  switch (status) {
    case 'opened':
      return {
        statusText: t('opening_hours.open', { todayTime: '' }).trim(),
        time: todayTime,
      };
    case 'closed':
      return isOpenedToday
        ? {
            statusText: t('opening_hours.closed_now'),
            timeSeparator: ' - ',
            time: maybe
              ? t('opening_hours.maybe_open_today', { todayTime })
              : t('opening_hours.opens', { todayTime }),
          }
        : { statusText: t('opening_hours.today_closed'), time: null };
    case 'opens-soon':
      return isOpenedToday
        ? {
            statusText: t('opening_hours.opens_soon_today', {
              todayTime: '',
            }).trim(),
            time: todayTime,
          }
        : { statusText: t('opening_hours.opens_soon'), time: null };
    case 'closes-soon':
      return { statusText: t('opening_hours.closes_soon'), time: null };
    case 'maybe':
      return isOpenedToday
        ? {
            statusText: t('opening_hours.maybe_open_today', {
              todayTime: '',
            }).trim(),
            time: todayTime,
          }
        : { statusText: t('opening_hours.maybe_open'), time: null };
  }
};

type DayRow = { day: string; times: string[]; reasons: string[] };

const getDaysStartingToday = (
  daysTable: SimpleOpeningHoursTable,
  maybeReasonsByDay: SimpleOpeningHoursTable,
  currentDay: number,
): DayRow[] => {
  const { ph, ...days } = daysTable;
  const { ph: _, ...dayReasons } = maybeReasonsByDay;
  const timesByDay = Object.values(days).map((times, idx) => ({
    times,
    day: weekDays[idx],
    reasons: Object.values(dayReasons)[idx],
  }));

  return [...timesByDay.slice(currentDay), ...timesByDay.slice(0, currentDay)];
};

const WrappingMidnightWarning = ({ value }: { value: string }) => (
  <Alert severity="warning">
    {t('opening_hours.wrapping_midnight_warning')}
    <br />
    {value}
  </Alert>
);

const OpeningHoursTable = ({ days }: { days: DayRow[] }) => (
  <Table>
    <tbody>
      {days.map(({ day, times, reasons }) => (
        <tr key={day}>
          <th>{day}</th>
          <td>
            {formatTimes(times)}
            {reasons.length > 0 && ` (${reasons.join(' or ')})`}
          </td>
        </tr>
      ))}
    </tbody>
  </Table>
);

export const OpeningHoursRenderer = ({ v }) => {
  const [isExpanded, toggle] = useToggleState(false);

  const { countryCode, center } = useFeatureContext().feature;

  const openingHours = parseOpeningHours(v, center, {
    country_code: countryCode,
    state: '',
  });
  if (!openingHours) return null;

  const {
    daysTable,
    maybeReasonsByDay,
    status,
    maybe,
    maybeReasons,
    hasWrappingMidnightWarning,
  } = openingHours;

  const currentDay = new Date().getDay();
  const daysStartingToday = getDaysStartingToday(
    daysTable,
    maybeReasonsByDay,
    currentDay,
  );

  const description = formatDescription(status, daysTable, maybe);

  return (
    <>
      <AccessTime fontSize="small" />
      <div suppressHydrationWarning>
        <StatusText status={status}>{description.statusText}</StatusText>
        {description.time &&
          `${description.timeSeparator ?? ' '}${description.time}`}
        {maybeReasons.length > 0 && (
          <>
            <br />({maybeReasons.join(' or ')})
          </>
        )}
        <ToggleButton onClick={toggle} isShown={isExpanded} />
        {isExpanded && <OpeningHoursTable days={daysStartingToday} />}
        {isExpanded && hasWrappingMidnightWarning && (
          <WrappingMidnightWarning value={v} />
        )}
      </div>
    </>
  );
};
