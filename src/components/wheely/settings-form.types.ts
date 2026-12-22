import type { ReactNode } from 'react';

import type { Appearance, ExposureLevel, RideDuration, TempUnitPreference } from '@/types/settings';
import type { HomeBaseline } from '@/types/weather';

export {
  APPEARANCE_LABELS,
  APPEARANCE_VALUES,
  TEMP_UNIT_LABELS,
  TEMP_UNIT_VALUES,
  RIDE_DURATION_LABELS,
  RIDE_DURATION_VALUES,
  EXPOSURE_LABELS,
  EXPOSURE_VALUES,
  type ExposureLevel,
  type RideDuration,
} from '@/types/settings';

/** The published policy (public/privacy.html); App Review 5.1.1 wants it linked in the app. */
export const PRIVACY_POLICY_URL = 'https://wheelyweather.app/privacy';

export interface SettingsFormProps {
  appearance: Appearance;
  onAppearanceChange: (value: Appearance) => void;
  tempUnit: TempUnitPreference;
  onTempUnitChange: (value: TempUnitPreference) => void;
  rideDuration: RideDuration;
  onRideDurationChange: (value: RideDuration) => void;
  nightRiding: boolean;
  onNightRidingChange: (value: boolean) => void;
  // Required, not optional: the settings screen always supplies these, so an
  // optional prop would convert a wiring break into a silently missing control
  // plus a default-exposure fallback that disagrees with the live forecast.
  exposureLevel: ExposureLevel;
  onExposureChange: (level: ExposureLevel) => void;
  homeBaseline: HomeBaseline | null;
  /** Label of the rider's saved home location, or null when unset. */
  homeLabel: string | null;
  /** Label of the place turning home climate on would use, or null when none. */
  activeLabel: string | null;
  /** True when home was auto-assigned from a search, so the rider is told. */
  homeAutoFromSearch: boolean;
  /** Opens location search, where home is set, to pick a different one. */
  onChangeHome: () => void;
  /** True when there is an active location that can be saved as home. */
  canSetHome: boolean;
  /** Save the current active location as the acclimatization home. */
  onSetHome: () => void;
  /** Clear the home location (verdict reverts to reference defaults). */
  onClearHome: () => void;
  /** Web: the large title, rendered inside the scroll so it can collapse. */
  webHeader?: ReactNode;
}
