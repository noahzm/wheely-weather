import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useGlobalSearchParams } from 'expo-router';

import { holidayOn, isHoliday, type Holiday } from '@/utils/holidays';

/**
 * The holiday the cat is dressed for, if today is one. A mock scenario can name one
 * to try it early (`?mock=ride&holiday=newyear`).
 */
export function useHoliday(isMock: boolean): Holiday | null {
  const { holiday } = useGlobalSearchParams<{ holiday?: string }>();
  // Tab navigation drops query params, so hold on to it like the mock scenario.
  const [preview, setPreview] = useState<Holiday | null>(null);
  if (isHoliday(holiday) && holiday !== preview) setPreview(holiday);

  const [today, setToday] = useState(() => holidayOn(new Date()));
  useEffect(() => {
    // The app can sleep through midnight, so look at the date again when it wakes.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday(holidayOn(new Date()));
    });
    return () => {
      subscription.remove();
    };
  }, []);
  return (isMock ? preview : null) ?? today;
}
