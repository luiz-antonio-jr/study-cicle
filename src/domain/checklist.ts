import { createEntityId, EPOCH_ISO, normalizeIsoTimestamp } from './ids';
import type {
  ChecklistIndent,
  ChecklistItem,
  ChecklistItemVisualState,
  ChecklistSummary,
  SyllabusPreviewTopic,
  SyllabusTopicNode,
} from './types';

export const CHECKLIST_ITEM_MAX_LENGTH = 300;
export const MAX_CHECKLIST_ITEMS = 200;
export const MAX_CHECKLIST_ID_LENGTH = 64;
export const MAX_CHECKLIST_INDENT: ChecklistIndent = 2;

export function createChecklistItemId(): string {
  return createEntityId('chk');
}

export function normalizeChecklistText(raw: string): string {
  return raw.trim().slice(0, CHECKLIST_ITEM_MAX_LENGTH);
}

export function normalizeSyllabusTopicText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, CHECKLIST_ITEM_MAX_LENGTH);
}

export function sanitizeChecklistIndent(raw: unknown): ChecklistIndent {
  if (raw === 2) {
    return 2;
  }
  if (raw === 1) {
    return 1;
  }
  return 0;
}

export function getChecklistItemIndent(item: Pick<ChecklistItem, 'indent'>): ChecklistIndent {
  return sanitizeChecklistIndent(item.indent);
}

function withIndent(item: ChecklistItem, indent: ChecklistIndent): ChecklistItem {
  if (indent === 0) {
    if (!('indent' in item)) {
      return item;
    }
    const { indent: _removed, ...rest } = item;
    return rest;
  }
  if (item.indent === indent) {
    return item;
  }
  return { ...item, indent };
}

export function sanitizeChecklistItem(raw: unknown, index: number): ChecklistItem | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.text !== 'string') {
    return null;
  }
  const text = normalizeChecklistText(record.text);
  if (!text) {
    return null;
  }
  const rawId =
    typeof record.id === 'string' ? record.id.trim().slice(0, MAX_CHECKLIST_ID_LENGTH) : '';
  const id = rawId || `chk-${Date.now()}-${index}`;
  const done = typeof record.done === 'boolean' ? record.done : false;
  const updatedAt = normalizeIsoTimestamp(record.updatedAt, EPOCH_ISO);
  const indent = sanitizeChecklistIndent(record.indent);

  return indent > 0 ? { id, text, done, updatedAt, indent } : { id, text, done, updatedAt };
}

export function sanitizeChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const items: ChecklistItem[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < raw.length && items.length < MAX_CHECKLIST_ITEMS; i += 1) {
    const sanitized = sanitizeChecklistItem(raw[i], i);
    if (!sanitized) {
      continue;
    }
    let uniqueId = sanitized.id;
    let suffix = i;
    while (usedIds.has(uniqueId)) {
      uniqueId = `${sanitized.id}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(uniqueId);
    items.push(uniqueId === sanitized.id ? sanitized : { ...sanitized, id: uniqueId });
  }

  return items;
}

export function getChecklistDescendantIndices(
  items: readonly ChecklistItem[],
  index: number,
): number[] {
  const target = items[index];
  if (!target) {
    return [];
  }
  const baseIndent = getChecklistItemIndent(target);
  const descendants: number[] = [];
  for (let i = index + 1; i < items.length; i += 1) {
    const candidate = items[i];
    if (!candidate || getChecklistItemIndent(candidate) <= baseIndent) {
      break;
    }
    descendants.push(i);
  }
  return descendants;
}

export function getChecklistParentIndex(items: readonly ChecklistItem[], index: number): number {
  const target = items[index];
  if (!target || index <= 0) {
    return -1;
  }
  const targetIndent = getChecklistItemIndent(target);
  if (targetIndent === 0) {
    return -1;
  }
  for (let i = index - 1; i >= 0; i -= 1) {
    const candidate = items[i];
    if (candidate && getChecklistItemIndent(candidate) < targetIndent) {
      return i;
    }
  }
  return -1;
}

export function getChecklistItemState(
  items: readonly ChecklistItem[],
  index: number,
): ChecklistItemVisualState {
  const target = items[index];
  if (!target) {
    return 'unchecked';
  }
  const descendants = getChecklistDescendantIndices(items, index);
  if (descendants.length === 0) {
    return target.done ? 'checked' : 'unchecked';
  }
  let doneCount = 0;
  for (const descIndex of descendants) {
    if (items[descIndex]?.done) {
      doneCount += 1;
    }
  }
  if (doneCount === 0) {
    return 'unchecked';
  }
  if (doneCount === descendants.length) {
    return 'checked';
  }
  return 'indeterminate';
}

function syncChecklistAncestors(items: ChecklistItem[], updatedAt: string): ChecklistItem[] {
  const next = items;
  for (let i = next.length - 1; i >= 0; i -= 1) {
    const item = next[i];
    if (!item) {
      continue;
    }
    const descendants = getChecklistDescendantIndices(next, i);
    if (descendants.length === 0) {
      continue;
    }
    const allDone = descendants.every((descIndex) => next[descIndex]?.done === true);
    if (item.done !== allDone) {
      next[i] = { ...item, done: allDone, updatedAt };
    }
  }
  return next;
}

export function addChecklistItem(
  items: readonly ChecklistItem[],
  rawText: string,
  id?: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] | null {
  if (items.length >= MAX_CHECKLIST_ITEMS) {
    return null;
  }
  const text = normalizeChecklistText(rawText);
  if (!text) {
    return null;
  }
  return [
    ...items,
    {
      id: id ?? createChecklistItemId(),
      text,
      done: false,
      updatedAt: normalizeIsoTimestamp(nowIso),
    },
  ];
}

export function toggleChecklistItem(
  items: readonly ChecklistItem[],
  itemId: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] {
  const index = items.findIndex((item) => item.id === itemId);
  const target = items[index];
  if (!target || index === -1) {
    return [...items];
  }

  const updatedAt = normalizeIsoTimestamp(nowIso);
  const currentState = getChecklistItemState(items, index);
  const nextDone = currentState !== 'checked';
  const descendants = getChecklistDescendantIndices(items, index);
  const affected = new Set<number>([index, ...descendants]);

  const next = items.map((item, idx) => {
    if (!affected.has(idx) || item.done === nextDone) {
      return item;
    }
    return { ...item, done: nextDone, updatedAt };
  });

  return syncChecklistAncestors(next, updatedAt);
}

export function updateChecklistItemText(
  items: readonly ChecklistItem[],
  itemId: string,
  rawText: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] | null {
  const text = normalizeChecklistText(rawText);
  if (!text) {
    return null;
  }
  const exists = items.some((item) => item.id === itemId);
  if (!exists) {
    return null;
  }
  const updatedAt = normalizeIsoTimestamp(nowIso);
  return items.map((item) => (item.id === itemId ? { ...item, text, updatedAt } : item));
}

export function removeChecklistItem(
  items: readonly ChecklistItem[],
  itemId: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] {
  const next = items.filter((item) => item.id !== itemId);
  if (next.length === items.length) {
    return next;
  }
  return syncChecklistAncestors(next, normalizeIsoTimestamp(nowIso));
}

export function canIndentChecklistItem(items: readonly ChecklistItem[], index: number): boolean {
  const target = items[index];
  if (!target || index <= 0) {
    return false;
  }
  const prev = items[index - 1];
  if (!prev) {
    return false;
  }
  const maxAllowed = Math.min(MAX_CHECKLIST_INDENT, getChecklistItemIndent(prev) + 1);
  return getChecklistItemIndent(target) < maxAllowed;
}

export function canOutdentChecklistItem(items: readonly ChecklistItem[], index: number): boolean {
  const target = items[index];
  if (!target) {
    return false;
  }
  return getChecklistItemIndent(target) > 0;
}

export function indentChecklistItem(
  items: readonly ChecklistItem[],
  itemId: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] | null {
  const index = items.findIndex((item) => item.id === itemId);
  if (index === -1 || !canIndentChecklistItem(items, index)) {
    return null;
  }
  const updatedAt = normalizeIsoTimestamp(nowIso);
  const descendants = getChecklistDescendantIndices(items, index);
  const affected = new Set<number>([index, ...descendants]);

  const next = items.map((item, idx) => {
    if (!affected.has(idx)) {
      return item;
    }
    const currentIndent = getChecklistItemIndent(item);
    const nextIndent = Math.min(MAX_CHECKLIST_INDENT, currentIndent + 1) as ChecklistIndent;
    if (nextIndent === currentIndent) {
      return item;
    }
    return withIndent({ ...item, updatedAt }, nextIndent);
  });

  return syncChecklistAncestors(next, updatedAt);
}

export function outdentChecklistItem(
  items: readonly ChecklistItem[],
  itemId: string,
  nowIso: string = new Date().toISOString(),
): ChecklistItem[] | null {
  const index = items.findIndex((item) => item.id === itemId);
  if (index === -1 || !canOutdentChecklistItem(items, index)) {
    return null;
  }
  const updatedAt = normalizeIsoTimestamp(nowIso);
  const descendants = getChecklistDescendantIndices(items, index);
  const affected = new Set<number>([index, ...descendants]);

  const next = items.map((item, idx) => {
    if (!affected.has(idx)) {
      return item;
    }
    const currentIndent = getChecklistItemIndent(item);
    const nextIndent = Math.max(0, currentIndent - 1) as ChecklistIndent;
    if (nextIndent === currentIndent) {
      return item;
    }
    return withIndent({ ...item, updatedAt }, nextIndent);
  });

  return syncChecklistAncestors(next, updatedAt);
}

export function flattenSyllabusTopics(
  nodes: readonly SyllabusTopicNode[],
  options: { maxItems?: number } = {},
): { topics: SyllabusPreviewTopic[]; truncated: boolean } {
  const maxItems = options.maxItems ?? MAX_CHECKLIST_ITEMS;
  const topics: SyllabusPreviewTopic[] = [];
  let truncated = false;

  const visit = (node: unknown, depth: number): void => {
    if (topics.length >= maxItems) {
      truncated = true;
      return;
    }
    const indent = Math.min(MAX_CHECKLIST_INDENT, Math.max(0, depth)) as ChecklistIndent;
    if (typeof node === 'string') {
      const text = normalizeSyllabusTopicText(node);
      if (!text) {
        return;
      }
      topics.push({
        id: createEntityId('top'),
        text,
        indent,
      });
      return;
    }
    if (!node || typeof node !== 'object') {
      return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.text === 'string') {
      const text = normalizeSyllabusTopicText(record.text);
      if (text) {
        topics.push({
          id: createEntityId('top'),
          text,
          indent,
        });
      }
    }
    if (Array.isArray(record.subtopics)) {
      for (const child of record.subtopics) {
        if (topics.length >= maxItems) {
          truncated = true;
          return;
        }
        visit(child, depth + 1);
      }
    }
  };

  for (const node of nodes) {
    if (topics.length >= maxItems) {
      truncated = true;
      break;
    }
    visit(node, 0);
  }

  return { topics, truncated };
}

export function getChecklistSummary(items: readonly ChecklistItem[]): ChecklistSummary {
  let completed = 0;
  for (const item of items) {
    if (item.done) {
      completed += 1;
    }
  }
  return { total: items.length, completed };
}

export function formatChecklistProgress(summary: ChecklistSummary): string {
  if (summary.total === 0) {
    return '0 itens';
  }
  const noun = summary.total === 1 ? 'item' : 'itens';
  return `${summary.completed}/${summary.total} ${noun}`;
}
