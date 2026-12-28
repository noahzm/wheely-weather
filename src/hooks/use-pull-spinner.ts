import { useState } from 'react';

import { useMinimumRefreshing } from './use-minimum-refreshing';

/**
 * Shows the pull-to-refresh spinner only for a refresh the rider pulled for.
 * Refreshes that start on their own (over the cached forecast at launch, on
 * resume, after a move) must not open it: React Native has to push the page
 * down itself to reveal UIRefreshControl, and during launch the page could stay
 * down after the refresh ended, leaving "Updated just now" stuck at the top.
 * The home sections dim during those instead.
 *
 * `fromPull` is true while the forecast on screen is one a pull fetched. A
 * refresh can look the same as before, so the iOS pull test checks this.
 */
export function usePullSpinner(refreshing: boolean, refresh: () => void, lastUpdated?: Date) {
  const [pulled, setPulled] = useState(false);
  const [replacing, setReplacing] = useState<Date>();
  const [pulledUpdate, setPulledUpdate] = useState<Date>();
  // `refresh` raises `refreshing` in the same batch as `pulled`, so seeing one
  // without the other means the refresh ended, or had nothing to start.
  if (pulled && !refreshing) {
    setPulled(false);
    if (lastUpdated !== replacing) setPulledUpdate(lastUpdated);
  }

  const spinning = useMinimumRefreshing(pulled && refreshing);
  const onPull = () => {
    setPulled(true);
    setReplacing(lastUpdated);
    refresh();
  };
  const fromPull = lastUpdated !== undefined && lastUpdated === pulledUpdate;
  return { spinning, onPull, fromPull };
}
