import type { PomodoroSnapshot, StepName } from '../domain/types';

const INTERACTIVE_SELECTOR =
  'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"], [role="switch"]';

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  return target.isContentEditable || target.closest('[contenteditable="true"]') !== null;
}

export function isInteractiveControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.closest(INTERACTIVE_SELECTOR) !== null;
}

export function shouldHandlePomodoroSpaceShortcut(
  event: KeyboardEvent,
  toggleButton: HTMLElement,
): boolean {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return false;
  }
  if (event.key !== ' ' && event.code !== 'Space') {
    return false;
  }
  if (isEditableTarget(event.target)) {
    return false;
  }
  if (isInteractiveControl(event.target)) {
    return (
      event.target === toggleButton ||
      (event.target instanceof Node && toggleButton.contains(event.target))
    );
  }
  return true;
}

export function shouldHandlePomodoroResetShortcut(event: KeyboardEvent): boolean {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey
  ) {
    return false;
  }
  if (isEditableTarget(event.target)) {
    return false;
  }
  return event.key.toLowerCase() === 'r';
}

export function isPomodoroResetConfirmationNeeded(snap: PomodoroSnapshot): boolean {
  return snap.isRunning || snap.isOvertime || (snap.progressRatio > 0 && snap.remainingMs > 0);
}

export function getNavigationStepFromShortcut(event: KeyboardEvent): StepName | null {
  if (
    event.defaultPrevented ||
    event.isComposing ||
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    isEditableTarget(event.target)
  ) {
    return null;
  }

  if (event.key === '1' || event.code === 'Digit1') {
    return 'hours';
  }
  if (event.key === '2' || event.code === 'Digit2') {
    return 'subjects';
  }
  if (event.key === '3' || event.code === 'Digit3') {
    return 'dashboard';
  }
  if (event.key === '4' || event.code === 'Digit4') {
    return 'evolution';
  }
  return null;
}
