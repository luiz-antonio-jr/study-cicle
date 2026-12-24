import { describe, expect, it } from 'vitest';
import type { PomodoroSnapshot } from '../domain/types';
import {
  getNavigationStepFromShortcut,
  isEditableTarget,
  isInteractiveControl,
  isPomodoroResetConfirmationNeeded,
  shouldHandlePomodoroResetShortcut,
  shouldHandlePomodoroSpaceShortcut,
} from './keyboard-shortcuts';

function makeSnapshot(overrides: Partial<PomodoroSnapshot> = {}): PomodoroSnapshot {
  return {
    mode: 'focus',
    isRunning: false,
    isOvertime: false,
    overtimeMs: 0,
    overtimeSeconds: 0,
    remainingMs: 25 * 60 * 1000,
    remainingSeconds: 25 * 60,
    totalDurationMs: 25 * 60 * 1000,
    progressRatio: 0,
    unsavedFocusSeconds: 0,
    sessionPomodoros: 0,
    config: {
      focusMin: 25,
      shortBreakMin: 5,
      longBreakMin: 15,
      soundEnabled: true,
      notificationsEnabled: true,
    },
    ...overrides,
  };
}

function dispatchKey(target: EventTarget, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

describe('isEditableTarget', () => {
  it('returns true for inputs, textareas, selects, and contenteditable elements', () => {
    const input = document.createElement('input');
    const textarea = document.createElement('textarea');
    const select = document.createElement('select');
    const editableHost = document.createElement('div');
    editableHost.setAttribute('contenteditable', 'true');
    const editableChild = document.createElement('span');
    editableHost.appendChild(editableChild);
    const plainDiv = document.createElement('div');

    expect(isEditableTarget(input)).toBe(true);
    expect(isEditableTarget(textarea)).toBe(true);
    expect(isEditableTarget(select)).toBe(true);
    expect(isEditableTarget(editableHost)).toBe(true);
    expect(isEditableTarget(editableChild)).toBe(true);
    expect(isEditableTarget(plainDiv)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});

describe('isInteractiveControl', () => {
  it('detects native and ARIA interactive controls including descendants', () => {
    const button = document.createElement('button');
    const icon = document.createElement('span');
    button.appendChild(icon);

    const anchorWithHref = document.createElement('a');
    anchorWithHref.href = '#test';
    const anchorWithoutHref = document.createElement('a');
    const summary = document.createElement('summary');
    const roleTab = document.createElement('div');
    roleTab.setAttribute('role', 'tab');
    const plainDiv = document.createElement('div');

    expect(isInteractiveControl(button)).toBe(true);
    expect(isInteractiveControl(icon)).toBe(true);
    expect(isInteractiveControl(anchorWithHref)).toBe(true);
    expect(isInteractiveControl(anchorWithoutHref)).toBe(false);
    expect(isInteractiveControl(summary)).toBe(true);
    expect(isInteractiveControl(roleTab)).toBe(true);
    expect(isInteractiveControl(plainDiv)).toBe(false);
  });
});

describe('shouldHandlePomodoroSpaceShortcut', () => {
  it('handles Space on non-interactive areas and on the toggle button itself', () => {
    const dialog = document.createElement('div');
    const toggleBtn = document.createElement('button');
    const toggleLabel = document.createElement('span');
    toggleBtn.appendChild(toggleLabel);
    dialog.appendChild(toggleBtn);

    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(dialog, { key: ' ', code: 'Space' }),
        toggleBtn,
      ),
    ).toBe(true);
    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(toggleBtn, { key: ' ', code: 'Space' }),
        toggleBtn,
      ),
    ).toBe(true);
    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(toggleLabel, { key: ' ', code: 'Space' }),
        toggleBtn,
      ),
    ).toBe(true);
  });

  it('ignores Space on inputs, other interactive controls, modifiers, repeat, composing, and prevented events', () => {
    const toggleBtn = document.createElement('button');
    const otherBtn = document.createElement('button');
    const summary = document.createElement('summary');
    const input = document.createElement('input');
    const div = document.createElement('div');

    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(otherBtn, { key: ' ', code: 'Space' }),
        toggleBtn,
      ),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(summary, { key: ' ', code: 'Space' }),
        toggleBtn,
      ),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(dispatchKey(input, { key: ' ', code: 'Space' }), toggleBtn),
    ).toBe(false);
    expect(shouldHandlePomodoroSpaceShortcut(dispatchKey(div, { key: 'Enter' }), toggleBtn)).toBe(
      false,
    );
    expect(
      shouldHandlePomodoroSpaceShortcut(dispatchKey(div, { key: ' ', repeat: true }), toggleBtn),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(dispatchKey(div, { key: ' ', ctrlKey: true }), toggleBtn),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(dispatchKey(div, { key: ' ', altKey: true }), toggleBtn),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(dispatchKey(div, { key: ' ', metaKey: true }), toggleBtn),
    ).toBe(false);
    expect(
      shouldHandlePomodoroSpaceShortcut(
        dispatchKey(div, { key: ' ', isComposing: true }),
        toggleBtn,
      ),
    ).toBe(false);

    const prevented = dispatchKey(div, { key: ' ', code: 'Space' });
    prevented.preventDefault();
    expect(shouldHandlePomodoroSpaceShortcut(prevented, toggleBtn)).toBe(false);
  });
});

describe('shouldHandlePomodoroResetShortcut', () => {
  it('handles lowercase and uppercase R on non-editable targets without modifiers', () => {
    const div = document.createElement('div');
    const input = document.createElement('input');

    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'r' }))).toBe(true);
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'R' }))).toBe(true);
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(input, { key: 'r' }))).toBe(false);
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'r', ctrlKey: true }))).toBe(
      false,
    );
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'r', metaKey: true }))).toBe(
      false,
    );
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'r', altKey: true }))).toBe(
      false,
    );
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'r', repeat: true }))).toBe(
      false,
    );
    expect(shouldHandlePomodoroResetShortcut(dispatchKey(div, { key: 'x' }))).toBe(false);
  });
});

describe('isPomodoroResetConfirmationNeeded', () => {
  it('requires confirmation only when running, in overtime, or partially elapsed', () => {
    expect(isPomodoroResetConfirmationNeeded(makeSnapshot())).toBe(false);
    expect(
      isPomodoroResetConfirmationNeeded(makeSnapshot({ progressRatio: 1, remainingMs: 0 })),
    ).toBe(false);
    expect(isPomodoroResetConfirmationNeeded(makeSnapshot({ isRunning: true }))).toBe(true);
    expect(isPomodoroResetConfirmationNeeded(makeSnapshot({ isOvertime: true }))).toBe(true);
    expect(
      isPomodoroResetConfirmationNeeded(
        makeSnapshot({ progressRatio: 0.25, remainingMs: 18 * 60 * 1000 }),
      ),
    ).toBe(true);
  });
});

describe('getNavigationStepFromShortcut', () => {
  it('maps Alt+1..4 to app steps and ignores invalid targets or modifiers', () => {
    const div = document.createElement('div');
    const input = document.createElement('input');

    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '1', altKey: true }))).toBe(
      'hours',
    );
    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '2', altKey: true }))).toBe(
      'subjects',
    );
    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '3', altKey: true }))).toBe(
      'dashboard',
    );
    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '4', altKey: true }))).toBe(
      'evolution',
    );
    expect(getNavigationStepFromShortcut(dispatchKey(div, { code: 'Digit3', altKey: true }))).toBe(
      'dashboard',
    );
    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '5', altKey: true }))).toBeNull();
    expect(getNavigationStepFromShortcut(dispatchKey(div, { key: '1' }))).toBeNull();
    expect(
      getNavigationStepFromShortcut(dispatchKey(div, { key: '1', altKey: true, shiftKey: true })),
    ).toBeNull();
    expect(
      getNavigationStepFromShortcut(dispatchKey(div, { key: '1', altKey: true, ctrlKey: true })),
    ).toBeNull();
    expect(
      getNavigationStepFromShortcut(dispatchKey(input, { key: '2', altKey: true })),
    ).toBeNull();
  });
});
