import type { ReorderDirection } from '../domain/types';
import { createGripVerticalIcon } from './icons';

export interface ReorderFocusTarget {
  readonly subjectId: string;
}

export interface DragHandleOptions {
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

export function createDragHandleButton(options: DragHandleOptions): HTMLButtonElement {
  const { subjectId, subjectName, index, total, onMove } = options;

  const handleBtn = document.createElement('button');
  handleBtn.type = 'button';
  handleBtn.className = 'subject-drag-handle';
  handleBtn.setAttribute('data-reorder-handle-id', subjectId);
  handleBtn.setAttribute(
    'aria-label',
    `Reordenar ${subjectName}. Arraste ou use as setas para cima e para baixo`,
  );
  handleBtn.title = 'Arrastar para reordenar (ou use ↑/↓ com foco)';
  handleBtn.disabled = total <= 1;
  handleBtn.appendChild(createGripVerticalIcon());

  handleBtn.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if ((event.key === 'ArrowUp' || event.key === 'ArrowLeft') && index > 0) {
      event.preventDefault();
      event.stopPropagation();
      onMove(subjectId, 'up');
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowRight') && index < total - 1) {
      event.preventDefault();
      event.stopPropagation();
      onMove(subjectId, 'down');
    }
  });

  return handleBtn;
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

function findDragHandleButton(container: HTMLElement, subjectId: string): HTMLButtonElement | null {
  const buttons = container.querySelectorAll<HTMLButtonElement>('button[data-reorder-handle-id]');
  for (const btn of buttons) {
    if (btn.getAttribute('data-reorder-handle-id') === subjectId) {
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

  const btn = findDragHandleButton(container, target.subjectId);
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
      if (!(handle instanceof HTMLButtonElement) || handle.disabled) {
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

function clearGridDropTargets(gridEl: HTMLElement): void {
  for (const card of getListItems(gridEl)) {
    card.removeAttribute('data-drop-target');
  }
}

function computeGridTargetIndex(
  cards: readonly HTMLElement[],
  clientX: number,
  clientY: number,
): number {
  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    if (!card) {
      continue;
    }
    const rect = card.getBoundingClientRect();
    if (
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    ) {
      return i;
    }
  }

  let bestIndex = -1;
  let bestDistSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    if (!card) {
      continue;
    }
    const rect = card.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestIndex = i;
    }
  }
  return bestIndex;
}

export function bindGridDragReorder(
  gridEl: HTMLElement,
  signal: AbortSignal,
  options: DragReorderOptions,
): void {
  let activePointerId: number | null = null;
  let activeHandle: HTMLButtonElement | null = null;
  let draggedCard: HTMLElement | null = null;
  let fromIndex = -1;
  let targetIndex = -1;
  let startX = 0;
  let startY = 0;

  function cleanup(): void {
    if (draggedCard) {
      draggedCard.classList.remove('is-dragging');
      draggedCard.style.removeProperty('translate');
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
    clearGridDropTargets(gridEl);
    document.body.classList.remove(DRAGGING_BODY_CLASS);
    activePointerId = null;
    activeHandle = null;
    draggedCard = null;
    fromIndex = -1;
    targetIndex = -1;
  }

  function finishDrag(shouldCommit: boolean): void {
    if (activePointerId === null || fromIndex === -1) {
      return;
    }
    const startIndex = fromIndex;
    const finalTarget = targetIndex;
    const cardsCount = getListItems(gridEl).length;
    cleanup();

    if (
      shouldCommit &&
      finalTarget !== -1 &&
      finalTarget !== startIndex &&
      finalTarget >= 0 &&
      finalTarget < cardsCount
    ) {
      options.onReorder(startIndex, finalTarget);
    }
  }

  gridEl.addEventListener(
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
      if (!(handle instanceof HTMLButtonElement) || handle.disabled) {
        return;
      }
      const card = handle.closest<HTMLElement>('[data-subject-id]');
      if (!card || card.parentElement !== gridEl) {
        return;
      }

      const cards = getListItems(gridEl);
      if (cards.length <= 1) {
        return;
      }
      const index = cards.indexOf(card);
      if (index === -1) {
        return;
      }

      event.preventDefault();
      activePointerId = event.pointerId;
      activeHandle = handle;
      draggedCard = card;
      fromIndex = index;
      targetIndex = index;
      startX = event.clientX;
      startY = event.clientY;

      card.classList.add('is-dragging');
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
      if (activePointerId === null || event.pointerId !== activePointerId || !draggedCard) {
        return;
      }
      const deltaX = event.clientX - startX;
      const deltaY = event.clientY - startY;
      draggedCard.style.translate = `${Math.round(deltaX)}px ${Math.round(deltaY)}px`;

      const cards = getListItems(gridEl);
      targetIndex = computeGridTargetIndex(cards, event.clientX, event.clientY);
      clearGridDropTargets(gridEl);
      if (targetIndex !== -1 && targetIndex !== fromIndex) {
        cards[targetIndex]?.setAttribute('data-drop-target', 'true');
      }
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

  gridEl.addEventListener(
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
