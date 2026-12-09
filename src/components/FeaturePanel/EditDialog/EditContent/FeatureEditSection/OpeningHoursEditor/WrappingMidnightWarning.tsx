import React from 'react';
import OpeningHours from 'opening_hours';
import { Alert } from '@mui/material';
import { t } from '../../../../../../services/intl';
import { useCurrentItem } from '../../../context/EditContext';
import { hasWrappingMidnightWarning } from '../../../../renderers/openingHours/complex';

export const isWrappingMidnightOverwritten = (value: string | undefined) => {
  if (!value) {
    return false;
  }
  try {
    return hasWrappingMidnightWarning(new OpeningHours(value, null));
  } catch {
    return false;
  }
};

export const WrappingMidnightWarning = () => {
  const { tags } = useCurrentItem();

  if (!isWrappingMidnightOverwritten(tags.opening_hours)) {
    return null;
  }

  return (
    <Alert severity="warning" sx={{ mb: 1 }}>
      {t('opening_hours.editor.wrapping_midnight_warning')}
    </Alert>
  );
};
