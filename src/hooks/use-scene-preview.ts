import { useEffect } from 'react';

import type { Sky } from '@/domain/weather-codes';

/** Scrubbing the chart repaints the scene once it rests on an hour, not on each one passed. */
const SCENE_SETTLE_MS = 250;

/** The sky for an hour picked on the chart, tied to the place it was picked for. */
export interface ScenePreview {
  placeKey: string;
  sky: Sky;
  parked: boolean;
}

/** Reports the picked hour's scene once the chart settles, or null back on the opening hour. */
export function useScenePreviewReport(
  scene: { sky: Sky | null; parked: boolean } | null,
  placeKey: string,
  onScenePreview: (preview: ScenePreview | null) => void,
) {
  const sky = scene?.sky ?? null;
  const parked = scene?.parked ?? false;
  useEffect(() => {
    const timer = setTimeout(
      () => {
        onScenePreview(sky && { placeKey, sky, parked });
      },
      sky ? SCENE_SETTLE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [placeKey, sky, parked, onScenePreview]);
}
