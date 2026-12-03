import type { WidgetPinnedPlace, WidgetSnapshot } from '@/services/widgetSnapshot';

/**
 * Hands the latest verdict to the home screen widget. Only iOS has a widget
 * (widgetStorage.ios.ts); web and Android drop it.
 */
export function publishWidgetSnapshot(_snapshot: WidgetSnapshot): void {
  // No widget on this platform.
}

/** Writes a snapshot for a pinned place so configurable widgets can pick it. */
export function publishWidgetPlaceSnapshot(_placeId: string, _snapshot: WidgetSnapshot): void {
  // No widget on this platform.
}

/** Writes the pinned-places list shown in the widget's Edit Widget picker. */
export function publishWidgetPinnedPlaces(_places: WidgetPinnedPlace[]): void {
  // No widget on this platform.
}
