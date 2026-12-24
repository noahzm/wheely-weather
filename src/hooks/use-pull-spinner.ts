import { useState } from 'react';

import { useMinimumRefreshing } from './use-minimum-refreshing';

/**
 * Shows the pull-to-refresh spinner only for a refresh the rider pulled for.
 * Refreshes that start on their own (over the cached forecast at launch, on
 * resume, after a move) must not open it: React Native has to push the page
 * down itself to reveal UIRefreshControl, and during launch the page could stay
 * down after the refresh ended, leaving "Updated just now" stuck at the top.
 * The home sections dim during those instead.
 */
export function usePullSpinner(refreshing: boolean, refresh: () => void) {
  const [pulled, setPulled] = useState(false);
  // `refresh` raises `refreshing` in the same batch as `pulled`, so seeing one
  // without the other means the refresh ended, or had nothing to start.
  if (pulled && !refreshing) setPulled(false);

  const spinning = useMinimumRefreshing(pulled && refreshing);
  const onPull = () => {
    setPulled(true);
    refresh();
  };
  return { spinning, onPull };
}
