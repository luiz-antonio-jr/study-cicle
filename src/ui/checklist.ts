import {
  CHECKLIST_ITEM_MAX_LENGTH,
  canIndentChecklistItem,
  canOutdentChecklistItem,
  formatChecklistProgress,
  getChecklistItemIndent,
  getChecklistItemState,
  getChecklistSummary,
  MAX_CHECKLIST_ITEMS,
} from '../domain/checklist';
import type { ChecklistItem } from '../domain/types';
import {
  createCheckIcon,
  createCloseIcon,
  createIndentIcon,
  createOutdentIcon,
  createPencilIcon,
  createPlusIcon,
  createTrashIcon,
} from './icons';

export interface ChecklistCallbacks {
  onAdd(subjectId: string, text: string): boolean;
  onToggle(subjectId: string, itemId: string): void;
  onEdit(subjectId: string, itemId: string, text: string): boolean;
  onRemove(subjectId: string, itemId: string): void;
  onIndent?(subjectId: string, itemId: string): boolean;
  onOutdent?(subjectId: string, itemId: string): boolean;
}

export type ChecklistFocusTarget =
  | { kind: 'add-input'; subjectId: string; idPrefix: string }
  | { kind: 'checkbox'; subjectId: string; itemId: string; idPrefix: string }
  | { kind: 'edit-input'; subjectId: string; itemId: string; idPrefix: string }
  | { kind: 'edit-button'; subjectId: string; itemId: string; idPrefix: string }
  | { kind: 'indent-button'; subjectId: string; itemId: string; idPrefix: string }
  | { kind: 'outdent-button'; subjectId: string; itemId: string; idPrefix: string }
  | { kind: 'summary'; subjectId: string; idPrefix: string };

export interface ChecklistViewOptions {
  subjectId: string;
  subjectName: string;
  items: readonly ChecklistItem[];
  idPrefix: string;
  isOpen: boolean;
  editingItemId: string | null;
  variant: 'card' | 'pomo';
  onToggleOpen(subjectId: string, open: boolean): void;
  onStartEdit(subjectId: string, itemId: string): void;
  onCancelEdit(subjectId: string, itemId: string): void;
  callbacks: ChecklistCallbacks;
}

function toDomIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function getSummaryId(idPrefix: string, subjectId: string): string {
  return `${idPrefix}-chk-summary-${toDomIdPart(subjectId)}`;
}

function getCheckboxId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-box-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getEditButtonId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-edit-btn-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getIndentButtonId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-indent-btn-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getOutdentButtonId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-outdent-btn-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getEditInputId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-edit-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getEditErrorId(idPrefix: string, subjectId: string, itemId: string): string {
  return `${idPrefix}-chk-edit-err-${toDomIdPart(subjectId)}-${toDomIdPart(itemId)}`;
}

function getAddInputId(idPrefix: string, subjectId: string): string {
  return `${idPrefix}-chk-add-${toDomIdPart(subjectId)}`;
}

function getAddErrorId(idPrefix: string, subjectId: string): string {
  return `${idPrefix}-chk-add-err-${toDomIdPart(subjectId)}`;
}

export function getNextFocusAfterRemoval(
  items: readonly ChecklistItem[],
  removedItemId: string,
  subjectId: string,
  idPrefix: string,
): ChecklistFocusTarget {
  const index = items.findIndex((item) => item.id === removedItemId);
  if (index === -1) {
    return { kind: 'add-input', subjectId, idPrefix };
  }
  const nextItem = items[index + 1] ?? items[index - 1];
  if (nextItem) {
    return { kind: 'checkbox', subjectId, itemId: nextItem.id, idPrefix };
  }
  return { kind: 'add-input', subjectId, idPrefix };
}

function setFieldError(input: HTMLInputElement, errorEl: HTMLElement, message: string): void {
  if (!message) {
    errorEl.textContent = '';
    errorEl.classList.add('hidden');
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-describedby');
    return;
  }
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', errorEl.id);
}

export function createSubjectChecklistElement(options: ChecklistViewOptions): HTMLDetailsElement {
  const { subjectId, subjectName, items, idPrefix, isOpen, editingItemId, variant, callbacks } =
    options;
  const summary = getChecklistSummary(items);

  const details = document.createElement('details');
  details.className = `subject-checklist subject-checklist--${variant}`;
  details.setAttribute('data-subject-checklist', subjectId);
  details.open = isOpen;

  const summaryEl = document.createElement('summary');
  summaryEl.className = 'subject-checklist-summary';
  summaryEl.id = getSummaryId(idPrefix, subjectId);

  const titleEl = document.createElement('span');
  titleEl.className = 'subject-checklist-title';
  titleEl.textContent = 'Tópicos e tarefas';

  const countEl = document.createElement('span');
  countEl.className = 'subject-checklist-count';
  if (summary.total > 0 && summary.completed === summary.total) {
    countEl.classList.add('all-done');
  }
  countEl.textContent = formatChecklistProgress(summary);

  summaryEl.appendChild(titleEl);
  summaryEl.appendChild(countEl);
  details.appendChild(summaryEl);

  details.addEventListener('toggle', () => {
    options.onToggleOpen(subjectId, details.open);
  });

  const body = document.createElement('div');
  body.className = 'subject-checklist-body';

  if (items.length === 0) {
    const emptyEl = document.createElement('p');
    emptyEl.className = 'checklist-empty';
    emptyEl.textContent = 'Nenhuma tarefa adicionada ainda.';
    body.appendChild(emptyEl);
  } else {
    const groupEl = document.createElement('div');
    groupEl.className = 'checklist-items';
    groupEl.setAttribute('role', 'group');
    groupEl.setAttribute('aria-label', `Tarefas de ${subjectName}`);

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item) {
        continue;
      }
      const indent = getChecklistItemIndent(item);
      const allowIndent = canIndentChecklistItem(items, index);
      const allowOutdent = canOutdentChecklistItem(items, index);

      if (editingItemId === item.id) {
        const editForm = document.createElement('form');
        editForm.className = 'checklist-edit-form';
        editForm.setAttribute('data-checklist-item-id', item.id);
        editForm.setAttribute('data-indent', String(indent));
        editForm.noValidate = true;

        const editRow = document.createElement('div');
        editRow.className = 'checklist-edit-row';

        const editInputId = getEditInputId(idPrefix, subjectId, item.id);
        const editErrorId = getEditErrorId(idPrefix, subjectId, item.id);

        const editLabel = document.createElement('label');
        editLabel.className = 'visually-hidden';
        editLabel.htmlFor = editInputId;
        editLabel.textContent = 'Editar tarefa';

        const editInput = document.createElement('input');
        editInput.type = 'text';
        editInput.id = editInputId;
        editInput.className = 'checklist-input checklist-edit-input';
        editInput.maxLength = CHECKLIST_ITEM_MAX_LENGTH;
        editInput.autocomplete = 'off';
        editInput.value = item.text;

        const editActions = document.createElement('div');
        editActions.className = 'checklist-item-actions';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'checklist-action-btn confirm';
        saveBtn.setAttribute('aria-label', 'Salvar edição');
        saveBtn.title = 'Salvar';
        saveBtn.appendChild(createCheckIcon());

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'checklist-action-btn';
        cancelBtn.setAttribute('data-checklist-action', 'cancel-edit');
        cancelBtn.setAttribute('aria-label', 'Cancelar edição');
        cancelBtn.title = 'Cancelar';
        cancelBtn.appendChild(createCloseIcon());
        cancelBtn.addEventListener('click', () => {
          options.onCancelEdit(subjectId, item.id);
        });

        editActions.appendChild(saveBtn);
        editActions.appendChild(cancelBtn);

        editRow.appendChild(editLabel);
        editRow.appendChild(editInput);
        editRow.appendChild(editActions);

        const editError = document.createElement('p');
        editError.id = editErrorId;
        editError.className = 'checklist-error hidden';
        editError.setAttribute('role', 'alert');

        editInput.addEventListener('input', () => {
          if (!editError.classList.contains('hidden')) {
            setFieldError(editInput, editError, '');
          }
        });

        editInput.addEventListener('keydown', (event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            options.onCancelEdit(subjectId, item.id);
            return;
          }
          if (event.key === 'Tab') {
            if (event.shiftKey) {
              if (allowOutdent && callbacks.onOutdent) {
                event.preventDefault();
                const trimmed = editInput.value.trim();
                if (trimmed && trimmed !== item.text) {
                  callbacks.onEdit(subjectId, item.id, trimmed);
                }
                callbacks.onOutdent(subjectId, item.id);
              }
            } else if (allowIndent && callbacks.onIndent) {
              event.preventDefault();
              const trimmed = editInput.value.trim();
              if (trimmed && trimmed !== item.text) {
                callbacks.onEdit(subjectId, item.id, trimmed);
              }
              callbacks.onIndent(subjectId, item.id);
            }
          }
        });

        editForm.addEventListener('submit', (event) => {
          event.preventDefault();
          const saved = callbacks.onEdit(subjectId, item.id, editInput.value);
          if (!saved) {
            setFieldError(editInput, editError, 'O texto da tarefa não pode ficar vazio.');
            editInput.focus();
          }
        });

        editForm.appendChild(editRow);
        editForm.appendChild(editError);
        groupEl.appendChild(editForm);
        continue;
      }

      const visualState = getChecklistItemState(items, index);
      const isDone = visualState === 'checked';
      const isIndeterminate = visualState === 'indeterminate';

      const row = document.createElement('div');
      row.className = `checklist-item${isDone ? ' is-done' : ''}${isIndeterminate ? ' is-indeterminate' : ''}`;
      row.setAttribute('data-checklist-item-id', item.id);
      row.setAttribute('data-indent', String(indent));

      const main = document.createElement('div');
      main.className = 'checklist-item-main';

      const checkboxId = getCheckboxId(idPrefix, subjectId, item.id);

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.id = checkboxId;
      checkbox.className = 'checklist-checkbox';
      checkbox.checked = isDone;
      checkbox.indeterminate = isIndeterminate;
      checkbox.addEventListener('change', () => {
        callbacks.onToggle(subjectId, item.id);
      });
      checkbox.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' && allowIndent && callbacks.onIndent) {
          event.preventDefault();
          callbacks.onIndent(subjectId, item.id);
        } else if (event.key === 'ArrowLeft' && allowOutdent && callbacks.onOutdent) {
          event.preventDefault();
          callbacks.onOutdent(subjectId, item.id);
        }
      });

      const label = document.createElement('label');
      label.className = 'checklist-item-label';
      label.htmlFor = checkboxId;
      label.textContent = item.text;

      main.appendChild(checkbox);
      main.appendChild(label);

      const actions = document.createElement('div');
      actions.className = 'checklist-item-actions';

      if (callbacks.onOutdent) {
        const outdentBtn = document.createElement('button');
        outdentBtn.type = 'button';
        outdentBtn.id = getOutdentButtonId(idPrefix, subjectId, item.id);
        outdentBtn.className = 'checklist-action-btn';
        outdentBtn.setAttribute('data-checklist-action', 'outdent');
        outdentBtn.setAttribute('data-item-id', item.id);
        outdentBtn.setAttribute('aria-label', `Diminuir recuo de: ${item.text}`);
        outdentBtn.title = 'Diminuir recuo (Shift+Tab ao editar)';
        outdentBtn.disabled = !allowOutdent;
        outdentBtn.appendChild(createOutdentIcon());
        outdentBtn.addEventListener('click', () => {
          callbacks.onOutdent?.(subjectId, item.id);
        });
        actions.appendChild(outdentBtn);
      }

      if (callbacks.onIndent) {
        const indentBtn = document.createElement('button');
        indentBtn.type = 'button';
        indentBtn.id = getIndentButtonId(idPrefix, subjectId, item.id);
        indentBtn.className = 'checklist-action-btn';
        indentBtn.setAttribute('data-checklist-action', 'indent');
        indentBtn.setAttribute('data-item-id', item.id);
        indentBtn.setAttribute('aria-label', `Aumentar recuo de: ${item.text}`);
        indentBtn.title = 'Aumentar recuo (Tab ao editar)';
        indentBtn.disabled = !allowIndent;
        indentBtn.appendChild(createIndentIcon());
        indentBtn.addEventListener('click', () => {
          callbacks.onIndent?.(subjectId, item.id);
        });
        actions.appendChild(indentBtn);
      }

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.id = getEditButtonId(idPrefix, subjectId, item.id);
      editBtn.className = 'checklist-action-btn';
      editBtn.setAttribute('data-checklist-action', 'edit');
      editBtn.setAttribute('data-item-id', item.id);
      editBtn.setAttribute('aria-label', `Editar tarefa: ${item.text}`);
      editBtn.title = 'Editar tarefa';
      editBtn.appendChild(createPencilIcon());
      editBtn.addEventListener('click', () => {
        options.onStartEdit(subjectId, item.id);
      });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'checklist-action-btn danger';
      removeBtn.setAttribute('data-checklist-action', 'remove');
      removeBtn.setAttribute('data-item-id', item.id);
      removeBtn.setAttribute('aria-label', `Remover tarefa: ${item.text}`);
      removeBtn.title = 'Remover tarefa';
      removeBtn.appendChild(createTrashIcon());
      removeBtn.addEventListener('click', () => {
        callbacks.onRemove(subjectId, item.id);
      });

      actions.appendChild(editBtn);
      actions.appendChild(removeBtn);

      row.appendChild(main);
      row.appendChild(actions);
      groupEl.appendChild(row);
    }

    body.appendChild(groupEl);
  }

  const addForm = document.createElement('form');
  addForm.className = 'checklist-add-form';
  addForm.noValidate = true;

  const addRow = document.createElement('div');
  addRow.className = 'checklist-add-row';

  const addInputId = getAddInputId(idPrefix, subjectId);
  const addErrorId = getAddErrorId(idPrefix, subjectId);

  const addLabel = document.createElement('label');
  addLabel.className = 'visually-hidden';
  addLabel.htmlFor = addInputId;
  addLabel.textContent = `Nova tarefa para ${subjectName}`;

  const addInput = document.createElement('input');
  addInput.type = 'text';
  addInput.id = addInputId;
  addInput.className = 'checklist-input checklist-add-input';
  addInput.placeholder = 'Adicionar tópico ou tarefa...';
  addInput.maxLength = CHECKLIST_ITEM_MAX_LENGTH;
  addInput.autocomplete = 'off';

  const addBtn = document.createElement('button');
  addBtn.type = 'submit';
  addBtn.className = 'btn btn-sm checklist-add-btn';
  addBtn.setAttribute('aria-label', `Adicionar tarefa em ${subjectName}`);
  addBtn.title = 'Adicionar tarefa';
  addBtn.appendChild(createPlusIcon());
  const addBtnText = document.createElement('span');
  addBtnText.textContent = 'Adicionar';
  addBtn.appendChild(addBtnText);

  addRow.appendChild(addLabel);
  addRow.appendChild(addInput);
  addRow.appendChild(addBtn);

  const addError = document.createElement('p');
  addError.id = addErrorId;
  addError.className = 'checklist-error hidden';
  addError.setAttribute('role', 'alert');

  addInput.addEventListener('input', () => {
    if (!addError.classList.contains('hidden')) {
      setFieldError(addInput, addError, '');
    }
  });

  addForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const added = callbacks.onAdd(subjectId, addInput.value);
    if (!added) {
      const errorMessage =
        items.length >= MAX_CHECKLIST_ITEMS && addInput.value.trim().length > 0
          ? `Você atingiu o limite máximo de ${MAX_CHECKLIST_ITEMS} tarefas nesta matéria.`
          : 'Digite uma tarefa antes de adicionar.';
      setFieldError(addInput, addError, errorMessage);
      addInput.focus();
    }
  });

  addForm.appendChild(addRow);
  addForm.appendChild(addError);
  body.appendChild(addForm);

  details.appendChild(body);
  return details;
}

export function restoreChecklistFocus(
  container: ParentNode,
  target: ChecklistFocusTarget | null | undefined,
): void {
  if (!target) {
    return;
  }
  let targetId = '';
  switch (target.kind) {
    case 'add-input':
      targetId = getAddInputId(target.idPrefix, target.subjectId);
      break;
    case 'checkbox':
      targetId = getCheckboxId(target.idPrefix, target.subjectId, target.itemId);
      break;
    case 'edit-input':
      targetId = getEditInputId(target.idPrefix, target.subjectId, target.itemId);
      break;
    case 'edit-button':
      targetId = getEditButtonId(target.idPrefix, target.subjectId, target.itemId);
      break;
    case 'indent-button':
      targetId = getIndentButtonId(target.idPrefix, target.subjectId, target.itemId);
      break;
    case 'outdent-button':
      targetId = getOutdentButtonId(target.idPrefix, target.subjectId, target.itemId);
      break;
    case 'summary':
      targetId = getSummaryId(target.idPrefix, target.subjectId);
      break;
  }

  const element = container.querySelector(`#${CSS.escape(targetId)}`);
  if (element instanceof HTMLElement) {
    if (element instanceof HTMLButtonElement && element.disabled) {
      if (target.kind === 'indent-button' || target.kind === 'outdent-button') {
        const fallbackId =
          target.kind === 'indent-button'
            ? getOutdentButtonId(target.idPrefix, target.subjectId, target.itemId)
            : getIndentButtonId(target.idPrefix, target.subjectId, target.itemId);
        const fallback = container.querySelector(`#${CSS.escape(fallbackId)}`);
        if (
          fallback instanceof HTMLElement &&
          !(fallback instanceof HTMLButtonElement && fallback.disabled)
        ) {
          fallback.focus();
          return;
        }
        const editFallback = container.querySelector(
          `#${CSS.escape(getEditButtonId(target.idPrefix, target.subjectId, target.itemId))}`,
        );
        if (editFallback instanceof HTMLElement) {
          editFallback.focus();
        }
      }
      return;
    }
    element.focus();
    if (target.kind === 'edit-input' && element instanceof HTMLInputElement) {
      element.select();
    }
  }
}
