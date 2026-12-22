import { useEffect } from 'react';

import type { Sky } from '@/domain/weather-codes';
import { sceneKind, type SceneKind } from '@/utils/homeScene';

/** Scrubbing the chart repaints the scene once it rests on an hour, not on each one passed. */
const SCENE_SETTLE_MS = 250;

/** The scene for an hour picked on the chart, tied to the place it was picked for. */
export interface ScenePreview {
  placeKey: string;
  scene: SceneKind;
  parked: boolean;
}

/** Reports the picked hour's scene once the chart settles, or null back on the opening hour. */
export function useScenePreviewReport(
  scene: { sky: Sky | null; parked: boolean; dark: boolean } | null,
  placeKey: string,
  onScenePreview: (preview: ScenePreview | null) => void,
) {
  const kind = scene?.sky ? sceneKind(scene.sky, scene.dark) : null;
  const parked = scene?.parked ?? false;
  useEffect(() => {
    const timer = setTimeout(
      () => {
        onScenePreview(kind && { placeKey, scene: kind, parked });
      },
      kind ? SCENE_SETTLE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [placeKey, kind, parked, onScenePreview]);
}
