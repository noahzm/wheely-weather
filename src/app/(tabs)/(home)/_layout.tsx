import { Platform } from 'react-native';
import { Slot, Stack } from 'expo-router';

import { useForecast } from '@/hooks/forecast-context';
import { useResolvedTempUnit } from '@/hooks/settings-context';
import { useWheelyColors } from '@/hooks/use-theme';

import { largeTitleStackOptions } from '@/utils/large-title-stack-options';
import { homeTitle, resolveHomeCity } from '@/utils/locationTitle';
import { formatTemperature } from '@/utils/temperature';

export default function HomeTabLayout() {
  const c = useWheelyColors();
  const forecast = useForecast();
  const isMock = Boolean(forecast.snapshot?.mockScenario);
  const tempUnit = useResolvedTempUnit();
  const weather = forecast.snapshot?.weather;
  const temperature = weather ? formatTemperature(weather.temperature, tempUnit) : null;
  // Temperature and city only: the native header title is a string, so the "following your
  // device" arrow lives in `CurrentLocationBadge` just below it.
  const title =
    homeTitle(
      resolveHomeCity(forecast.savedLocation?.name, forecast.snapshot?.location, isMock),
      temperature,
    ) || 'Set location';

  // Web: no stack, so the screen sits in the document flow and the page
  // itself scrolls (Safari's toolbar collapse, pull to refresh).
  if (Platform.OS === 'web') {
    return <Slot />;
  }

  return (
    <Stack screenOptions={largeTitleStackOptions(c, title)}>
      <Stack.Screen name="index" />
    </Stack>
  );
}
