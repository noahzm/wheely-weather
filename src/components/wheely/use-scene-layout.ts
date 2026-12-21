import { useState } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Spacing } from '@/constants/theme';

const isWeb = Platform.OS === 'web';

/**
 * Lines the home backdrop up with the page. `offset` is how far the web city
 * heading pushes the content column below where native starts it (native
 * draws the title in its large-title bar instead), so the scene can sit under
 * the heading; always 0 on native. `groundTop` is where the verdict card's
 * block starts in the scroll content, so the hills stay below whatever sits
 * above the card (the location line, the pinned places, the web title); null
 * until it has been laid out.
 */
export function useSceneLayout(
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void,
) {
  const [contentTop, setContentTop] = useState(0);
  const [sectionsTop, setSectionsTop] = useState<number | null>(null);
  const groundTop = sectionsTop == null ? null : contentTop + sectionsTop;
  const [offscreen, setOffscreen] = useState(false);
  return {
    offset: isWeb ? Math.max(0, contentTop - Spacing.three) : 0,
    groundTop,
    offscreen,
    // Native already tracks this scroll for the large title. On web the
    // document scrolls instead, so the scene observes its own viewport.
    onScroll: isWeb
      ? undefined
      : (event: NativeSyntheticEvent<NativeScrollEvent>) => {
          onScroll?.(event);
          const pastScene = groundTop != null && event.nativeEvent.contentOffset.y >= groundTop;
          if (pastScene !== offscreen) setOffscreen(pastScene);
        },
    onContentLayout: (event: LayoutChangeEvent) => {
      setContentTop(event.nativeEvent.layout.y);
    },
    onSectionsLayout: (event: LayoutChangeEvent) => {
      setSectionsTop(event.nativeEvent.layout.y);
    },
  };
}
