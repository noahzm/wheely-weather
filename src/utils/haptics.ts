// Thin, fire-and-forget wrappers around expo-haptics. Haptics are a polish layer:
// failures (e.g. unsupported on web) are swallowed so callers never need to await
// or guard.
import * as Haptics from 'expo-haptics';

function ignore() {
  // Swallow rejections; haptics are best-effort.
}

/** Light selection tick — for buttons, rows, and segmented controls. */
export function selectionFeedback() {
  Haptics.selectionAsync().catch(ignore);
}

/** One thump, for the verdict card landing. */
export function verdictFeedback() {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(ignore);
}
