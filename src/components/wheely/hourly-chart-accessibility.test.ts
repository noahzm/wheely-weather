import { describe, expect, it, vi } from 'vitest';
import {
  chartAccessibilityText,
  makeChartAccessibilityAction,
  makeChartWebKeyDown,
} from './hourly-chart-accessibility';

describe('hourly chart accessibility', () => {
  it('keeps VoiceOver adjustments inside the forecast', () => {
    const scroll = vi.fn();
    const action = makeChartAccessibilityAction(0, 5, scroll);
    for (const actionName of ['decrement', 'activate', 'increment']) {
      action({ nativeEvent: { actionName } });
    }
    expect(scroll.mock.calls).toEqual([[1]]);
  });

  it('handles navigation keys and leaves other browser shortcuts alone', () => {
    const scroll = vi.fn();
    const handle = makeChartWebKeyDown(2, 5, scroll);
    const preventDefault = vi.fn();
    for (const key of ['Home', 'ArrowLeft', 'ArrowUp', 'End', 'Tab']) {
      handle({ key, preventDefault });
    }
    expect(scroll.mock.calls).toEqual([[0], [1], [3], [5]]);
    expect(preventDefault).toHaveBeenCalledTimes(4);
  });

  it('only announces a reason when there is one', () => {
    expect(chartAccessibilityText('Now', 'Good', null)).toBe('Now, Good');
    expect(chartAccessibilityText('3 PM', 'Bad', 'Ice')).toBe('3 PM, Bad, Ice');
  });
});
