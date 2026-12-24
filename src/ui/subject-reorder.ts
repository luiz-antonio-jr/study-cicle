import type { ReorderDirection } from '../domain/types';
import { createChevronDownIcon, createChevronUpIcon } from './icons';

export interface ReorderFocusTarget {
  readonly subjectId: string;
  readonly direction: ReorderDirection;
}

export interface ReorderButtonsOptions {
  subjectId: string;
  subjectName: string;
  index: number;
  total: number;
  onMove(subjectId: string, direction: ReorderDirection): void;
}

export interface DragReorderOptions {
  onReorder(fromIndex: number, toIndex: number): void;
  onCancel(): void;
}

const DRAGGING_BODY_CLASS = 'is-reordering-subjects';

export function createReorderButtons(options: ReorderButtonsOptions): HTMLDivElement {
  const { subjectId, subjectName, index, total, onMove } = options;

  const group = document.createElement('div');
  group.className = 'subject-reorder-group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', `Reordenar ${subjectName}`);

  const upBtn = document.createElement('button');
  upBtn.type = 'button';
  upBtn.className = 'reorder-btn';
  upBtn.setAttribute('data-reorder-subject-id', subjectId);
  upBtn.setAttribute('data-reorder-direction', 'up');
  upBtn.setAttribute('aria-label', `Mover ${subjectName} para cima`);
  upBtn.title = 'Mover para cima (Alt+↑)';
  upBtn.disabled = index <= 0;
  upBtn.appendChild(createChevronUpIcon());
  upBtn.addEventListener('click', () => {
    onMove(subjectId, 'up');
  });

  const downBtn = document.createElement('button');
  downBtn.type = 'button';
  downBtn.className = 'reorder-btn';
  downBtn.setAttribute('data-reorder-subject-id', subjectId);
  downBtn.setAttribute('data-reorder-direction', 'down');
  downBtn.setAttribute('aria-label', `Mover ${subjectName} para baixo`);
  downBtn.title = 'Mover para baixo (Alt+↓)';
  downBtn.disabled = index >= total - 1;
  downBtn.appendChild(createChevronDownIcon());
  downBtn.addEventListener('click', () => {
    onMove(subjectId, 'down');
  });

  group.appendChild(upBtn);
  group.appendChild(downBtn);

  return group;
}

export function handleReorderKeyboardShortcut(
  event: KeyboardEvent,
  subjectId: string,
  index: number,
  total: number,
  onMove: (subjectId: string, direction: ReorderDirection) => void,
): void {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return;
  }

  const target = event.target;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return;
  }

  if (event.key === 'ArrowUp' && index > 0) {
    event.preventDefault();
    onMove(subjectId, 'up');
  } else if (event.key === 'ArrowDown' && index < total - 1) {
    event.preventDefault();
    onMove(subjectId, 'down');
  }
}

function findReorderButton(
  container: HTMLElement,
  subjectId: string,
  direction: ReorderDirection,
): HTMLButtonElement | null {
  const buttons = container.querySelectorAll<HTMLButtonElement>('button[data-reorder-subject-id]');
  for (const btn of buttons) {
    if (
      btn.getAttribute('data-reorder-subject-id') === subjectId &&
      btn.getAttribute('data-reorder-direction') === direction
    ) {
      return btn;
    }
  }
  return null;
}

export function restoreReorderFocus(
  container: HTMLElement,
  target: ReorderFocusTarget | null,
): void {
  if (!target) {
    return;
  }

  let btn = findReorderButton(container, target.subjectId, target.direction);
  if (!btn || btn.disabled) {
    const opposite: ReorderDirection = target.direction === 'up' ? 'down' : 'up';
    const fallback = findReorderButton(container, target.subjectId, opposite);
    if (fallback && !fallback.disabled) {
      btn = fallback;
    }
  }

  if (!btn) {
    return;
  }

  const itemEl = btn.closest<HTMLElement>('[data-subject-id]');
  if (itemEl && typeof itemEl.scrollIntoView === 'function') {
    itemEl.scrollIntoView({ block: 'nearest' });
  }
  btn.focus({ preventScroll: true });
}

export function announceReorder(statusEl: HTMLElement, message: string): void {
  statusEl.textContent = '';
  statusEl.textContent = message;
}

function getListItems(listEl: HTMLElement): HTMLElement[] {
  return [...listEl.children].filter((child): child is HTMLElement =>
    child.hasAttribute('data-subject-id'),
  );
}

function computeDropSlot(
  listEl: HTMLElement,
  rows: readonly HTMLElement[],
  clientY: number,
): number {
  const listRect = listEl.getBoundingClientRect();
  const clampedY = Math.min(Math.max(clientY, listRect.top), listRect.bottom);
  const pointerOffset = clampedY - listRect.top - listEl.clientTop + listEl.scrollTop;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) {
      continue;
    }
    const midpoint = row.offsetTop + row.offsetHeight / 2;
    if (pointerOffset < midpoint) {
      return i;
    }
  }
  return rows.length;
}

function clearDropMarker(listEl: HTMLElement): void {
  listEl.removeAttribute('data-drop');
  listEl.style.removeProperty('--drop-x');
  listEl.style.removeProperty('--drop-y');
  listEl.style.removeProperty('--drop-w');
}

function updateDropMarker(
  listEl: HTMLElement,
  rows: readonly HTMLElement[],
  fromIndex: number,
  dropSlot: number,
): void {
  // Skip marker for no-op drops (same slot)
  if (dropSlot === fromIndex || dropSlot === fromIndex + 1) {
    clearDropMarker(listEl);
    return;
  }

  const listRect = listEl.getBoundingClientRect();
  const prevRow = dropSlot > 0 ? rows[dropSlot - 1] : undefined;
  const nextRow = dropSlot < rows.length ? rows[dropSlot] : undefined;

  let markerY = listRect.top;
  if (prevRow && nextRow) {
    const prevRect = prevRow.getBoundingClientRect();
    const nextRect = nextRow.getBoundingClientRect();
    markerY = (prevRect.bottom + nextRect.top) / 2;
  } else if (nextRow) {
    markerY = nextRow.getBoundingClientRect().top - 4;
  } else if (prevRow) {
    markerY = prevRow.getBoundingClientRect().bottom + 4;
  }

  listEl.setAttribute('data-drop', 'true');
  listEl.style.setProperty('--drop-x', `${Math.round(listRect.left)}px`);
  listEl.style.setProperty('--drop-y', `${Math.round(markerY)}px`);
  listEl.style.setProperty('--drop-w', `${Math.round(listRect.width)}px`);
}

export function bindVerticalListDragReorder(
  listEl: HTMLElement,
  signal: AbortSignal,
  options: DragReorderOptions,
): void {
  let activePointerId: number | null = null;
  let activeHandle: HTMLElement | null = null;
  let draggedRow: HTMLElement | null = null;
  let fromIndex = -1;
  let currentDropSlot = -1;
  let startY = 0;

  function cleanup(): void {
    if (draggedRow) {
      draggedRow.classList.remove('is-dragging');
      draggedRow.style.removeProperty('translate');
    }
    if (
      activeHandle &&
      activePointerId !== null &&
      typeof activeHandle.hasPointerCapture === 'function' &&
      activeHandle.hasPointerCapture(activePointerId) &&
      typeof activeHandle.releasePointerCapture === 'function'
    ) {
      try {
        activeHandle.releasePointerCapture(activePointerId);
      } catch {
        // Ignore if capture was already released by the browser
      }
    }
    clearDropMarker(listEl);
    document.body.classList.remove(DRAGGING_BODY_CLASS);
    activePointerId = null;
    activeHandle = null;
    draggedRow = null;
    fromIndex = -1;
    currentDropSlot = -1;
  }

  function finishDrag(shouldCommit: boolean): void {
    if (activePointerId === null || fromIndex === -1) {
      return;
    }
    const startIndex = fromIndex;
    const targetSlot = currentDropSlot;
    const rowsCount = getListItems(listEl).length;
    cleanup();

    if (!shouldCommit || targetSlot === -1) {
      return;
    }

    const toIndex = targetSlot > startIndex ? targetSlot - 1 : targetSlot;
    if (toIndex !== startIndex && toIndex >= 0 && toIndex < rowsCount) {
      options.onReorder(startIndex, toIndex);
    }
  }

  listEl.addEventListener(
    'pointerdown',
    (event) => {
      if (activePointerId !== null || event.button !== 0) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const handle = target.closest<HTMLElement>('.subject-drag-handle');
      if (!handle || handle.classList.contains('is-disabled')) {
        return;
      }
      const row = handle.closest<HTMLElement>('[data-subject-id]');
      if (!row || row.parentElement !== listEl) {
        return;
      }

      const rows = getListItems(listEl);
      if (rows.length <= 1) {
        return;
      }
      const index = rows.indexOf(row);
      if (index === -1) {
        return;
      }

      event.preventDefault();
      activePointerId = event.pointerId;
      activeHandle = handle;
      draggedRow = row;
      fromIndex = index;
      currentDropSlot = index;
      startY = event.clientY;

      row.classList.add('is-dragging');
      document.body.classList.add(DRAGGING_BODY_CLASS);

      if (typeof handle.setPointerCapture === 'function') {
        try {
          handle.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture may be unavailable in synthetic environments
        }
      }
    },
    { signal },
  );

  document.addEventListener(
    'pointermove',
    (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId || !draggedRow) {
        return;
      }
      const deltaY = event.clientY - startY;
      draggedRow.style.translate = `0 ${Math.round(deltaY)}px`;

      const rows = getListItems(listEl);
      currentDropSlot = computeDropSlot(listEl, rows, event.clientY);
      updateDropMarker(listEl, rows, fromIndex, currentDropSlot);
    },
    { signal },
  );

  document.addEventListener(
    'pointerup',
    (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId) {
        return;
      }
      finishDrag(true);
    },
    { signal },
  );

  document.addEventListener(
    'pointercancel',
    (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId) {
        return;
      }
      cleanup();
    },
    { signal },
  );

  listEl.addEventListener(
    'lostpointercapture',
    (event) => {
      if (activePointerId === null || event.pointerId !== activePointerId) {
        return;
      }
      cleanup();
    },
    { signal },
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (activePointerId === null || event.key !== 'Escape') {
        return;
      }
      event.preventDefault();
      cleanup();
      options.onCancel();
    },
    { signal },
  );

  signal.addEventListener('abort', cleanup, { once: true });
}
