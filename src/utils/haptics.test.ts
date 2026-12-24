import { beforeEach, describe, expect, it, vi } from 'vitest';

const haptics = vi.hoisted(() => ({
  ImpactFeedbackStyle: { Medium: 'medium' },
  selectionAsync: vi.fn<() => Promise<void>>(),
  impactAsync: vi.fn<(style: string) => Promise<void>>(),
}));

vi.mock('expo-haptics', () => haptics);

const { selectionFeedback, verdictFeedback } = await import('./haptics');

beforeEach(() => {
  vi.resetAllMocks();
  haptics.selectionAsync.mockResolvedValue();
  haptics.impactAsync.mockResolvedValue();
});

describe('haptics', () => {
  it('triggers selection and verdict haptics and swallows unsupported-platform rejections', () => {
    selectionFeedback();
    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);

    verdictFeedback();
    expect(haptics.impactAsync).toHaveBeenCalledExactlyOnceWith('medium');

    haptics.selectionAsync.mockRejectedValueOnce(new Error('not supported'));
    haptics.impactAsync.mockRejectedValueOnce(new Error('not supported'));
    expect(() => {
      selectionFeedback();
    }).not.toThrow();
    expect(() => {
      verdictFeedback();
    }).not.toThrow();
  });
});
