function nextTargetIndex(actionName: string, selectedIdx: number, maxIndex: number): number {
  if (actionName === 'increment') return Math.min(selectedIdx + 1, maxIndex);
  if (actionName === 'decrement') return Math.max(selectedIdx - 1, 0);
  return selectedIdx;
}

export function makeChartAccessibilityAction(
  selectedIdx: number,
  maxIndex: number,
  scrollToIndex: (idx: number) => void,
) {
  return (event: { nativeEvent: { actionName: string } }) => {
    const targetIdx = nextTargetIndex(event.nativeEvent.actionName, selectedIdx, maxIndex);
    if (targetIdx !== selectedIdx) {
      scrollToIndex(targetIdx);
    }
  };
}

interface WebKeyDownEvent {
  key: string;
  preventDefault: () => void;
}

export function makeChartWebKeyDown(
  selectedIdx: number,
  maxIndex: number,
  scrollToIndex: (idx: number) => void,
) {
  return (event: WebKeyDownEvent) => {
    let targetIdx: number | null = null;
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp': {
        targetIdx = nextTargetIndex('increment', selectedIdx, maxIndex);
        break;
      }
      case 'ArrowLeft':
      case 'ArrowDown': {
        targetIdx = nextTargetIndex('decrement', selectedIdx, maxIndex);
        break;
      }
      case 'Home': {
        targetIdx = 0;
        break;
      }
      case 'End': {
        targetIdx = maxIndex;
        break;
      }
      default: {
        return;
      }
    }
    event.preventDefault();
    if (targetIdx !== selectedIdx) scrollToIndex(targetIdx);
  };
}

export function chartAccessibilityText(
  hourLabelText: string,
  conditionLabel: string,
  selectedReason: string | null,
): string {
  return selectedReason
    ? `${hourLabelText}, ${conditionLabel}, ${selectedReason}`
    : `${hourLabelText}, ${conditionLabel}`;
}
