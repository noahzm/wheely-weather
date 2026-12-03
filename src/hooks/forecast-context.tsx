import { createContext, useContext, useState, type ReactNode } from 'react';
import { useGlobalSearchParams } from 'expo-router';

import { isMockScenario } from '@/services/mockWeather';

import { useWidgetSync } from './forecast/use-widget-sync';
import { useWeatherForecast } from './use-weather-forecast';

// ---------- types ----------
// Mirror the return type of useWeatherForecast.
type ForecastContextValue = ReturnType<typeof useWeatherForecast>;

// ---------- context ----------
const ForecastContext = createContext<ForecastContextValue | null>(null);

// ---------- provider ----------

/**
 * Provides centralized forecast state and actions to the component tree,
 * latching any mock scenario in query parameters across tab navigations.
 */
export function ForecastProvider({ children }: Readonly<{ children: ReactNode }>) {
  const params = useGlobalSearchParams<{ mock?: string }>();
  const paramMock = isMockScenario(params.mock) ? params.mock : null;
  // Tab navigation drops query params, so latch the last seen scenario for the session.
  const [latchedMock, setLatchedMock] = useState(paramMock);
  if (paramMock && paramMock !== latchedMock) setLatchedMock(paramMock);
  const forecast = useWeatherForecast(paramMock ?? latchedMock);
  useWidgetSync(forecast.snapshot, forecast.savedLocation, forecast.pinnedLocations);
  return <ForecastContext.Provider value={forecast}>{children}</ForecastContext.Provider>;
}

// ---------- consumer ----------
/**
 * Hook to consume the current forecast state and mutators from `ForecastProvider`.
 * Must be called within a `<ForecastProvider>`.
 */
export function useForecast(): ForecastContextValue {
  const ctx = useContext(ForecastContext);
  if (!ctx) throw new Error('useForecast must be used inside <ForecastProvider>');
  return ctx;
}
