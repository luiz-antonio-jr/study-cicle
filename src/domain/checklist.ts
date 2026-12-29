import { createEntityId, EPOCH_ISO, normalizeIsoTimestamp } from './ids';
import type { ChecklistItem, ChecklistSummary } from './types';

export const CHECKLIST_ITEM_MAX_LENGTH = 160;
export const MAX_CHECKLIST_ITEMS = 200;
export const MAX_CHECKLIST_ID_LENGTH = 64;

export function createChecklistItemId(): string {
  return createEntityId('chk');
}

export function normalizeChecklistText(raw: string): string {
  return raw.trim().slice(0, CHECKLIST_ITEM_MAX_LENGTH);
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

  return { id, text, done, updatedAt };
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
  const updatedAt = normalizeIsoTimestamp(nowIso);
  return items.map((item) =>
    item.id === itemId ? { ...item, done: !item.done, updatedAt } : item,
  );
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
): ChecklistItem[] {
  return items.filter((item) => item.id !== itemId);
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
