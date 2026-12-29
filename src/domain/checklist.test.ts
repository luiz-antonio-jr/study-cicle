import { describe, expect, it } from 'vitest';
import {
  addChecklistItem,
  CHECKLIST_ITEM_MAX_LENGTH,
  createChecklistItemId,
  formatChecklistProgress,
  getChecklistSummary,
  MAX_CHECKLIST_ID_LENGTH,
  MAX_CHECKLIST_ITEMS,
  normalizeChecklistText,
  removeChecklistItem,
  sanitizeChecklist,
  sanitizeChecklistItem,
  toggleChecklistItem,
  updateChecklistItemText,
} from './checklist';
import { EPOCH_ISO } from './ids';
import type { ChecklistItem } from './types';

function makeItem(
  overrides: Partial<ChecklistItem> & Pick<ChecklistItem, 'id' | 'text'>,
): ChecklistItem {
  return {
    done: false,
    updatedAt: EPOCH_ISO,
    ...overrides,
  };
}

describe('checklist domain helpers', () => {
  it('generates unique prefixed checklist item ids', () => {
    const first = createChecklistItemId();
    const second = createChecklistItemId();
    expect(first).toMatch(/^chk-/);
    expect(second).toMatch(/^chk-/);
    expect(first).not.toBe(second);
  });

  it('normalizes checklist text by trimming and truncating to max length', () => {
    expect(normalizeChecklistText('  Capítulo 1  ')).toBe('Capítulo 1');
    expect(normalizeChecklistText('   ')).toBe('');
    const oversized = `  ${'X'.repeat(CHECKLIST_ITEM_MAX_LENGTH + 25)}  `;
    expect(normalizeChecklistText(oversized)).toHaveLength(CHECKLIST_ITEM_MAX_LENGTH);
  });

  it('sanitizes individual checklist items and rejects invalid entries', () => {
    expect(sanitizeChecklistItem(null, 0)).toBeNull();
    expect(sanitizeChecklistItem('text', 0)).toBeNull();
    expect(sanitizeChecklistItem({ id: 'a', text: '   ', done: true }, 0)).toBeNull();
    expect(sanitizeChecklistItem({ id: 'a', text: 123, done: false }, 0)).toBeNull();

    const valid = sanitizeChecklistItem(
      { id: '  item-1  ', text: '  Revisar aula 2  ', done: true },
      0,
    );
    expect(valid).toEqual({
      id: 'item-1',
      text: 'Revisar aula 2',
      done: true,
      updatedAt: EPOCH_ISO,
    });

    const fallback = sanitizeChecklistItem(
      { id: '   ', text: 'Lista de exercícios', done: 'yes' },
      3,
    );
    expect(fallback?.id).toMatch(/^chk-\d+-3$/);
    expect(fallback?.text).toBe('Lista de exercícios');
    expect(fallback?.done).toBe(false);
  });

  it('sanitizes checklist arrays, drops invalid entries, and deduplicates ids', () => {
    expect(sanitizeChecklist(null)).toEqual([]);
    expect(sanitizeChecklist('invalid')).toEqual([]);

    const sanitized = sanitizeChecklist([
      { id: 'dup', text: 'Primeiro', done: false },
      null,
      { id: 'dup', text: 'Segundo', done: true },
      { id: 'dup-2', text: 'Terceiro', done: false },
      { id: 'dup', text: 'Quarto', done: false },
      { id: 'blank', text: '   ', done: false },
    ]);

    expect(sanitized).toHaveLength(4);
    expect(sanitized.map((item) => item.text)).toEqual([
      'Primeiro',
      'Segundo',
      'Terceiro',
      'Quarto',
    ]);
    const ids = new Set(sanitized.map((item) => item.id));
    expect(ids.size).toBe(4);
    expect(sanitized[0]?.id).toBe('dup');
    expect(sanitized[1]?.done).toBe(true);
  });

  it('adds items immutably and rejects empty text', () => {
    const original: ChecklistItem[] = [makeItem({ id: 'c1', text: 'Aula 1' })];
    expect(addChecklistItem(original, '   ')).toBeNull();

    const next = addChecklistItem(original, '  Aula 2  ', 'c2', '2026-01-01T12:00:00.000Z');
    expect(next).toEqual([
      { id: 'c1', text: 'Aula 1', done: false, updatedAt: EPOCH_ISO },
      { id: 'c2', text: 'Aula 2', done: false, updatedAt: '2026-01-01T12:00:00.000Z' },
    ]);
    expect(original).toHaveLength(1);
    expect(next).not.toBe(original);
  });

  it('toggles completion immutably and ignores unknown ids', () => {
    const original = [
      makeItem({ id: 'c1', text: 'Tópico 1', done: false }),
      makeItem({ id: 'c2', text: 'Tópico 2', done: true }),
    ];

    const toggled = toggleChecklistItem(original, 'c1', '2026-01-02T00:00:00.000Z');
    expect(toggled).toEqual([
      { id: 'c1', text: 'Tópico 1', done: true, updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'c2', text: 'Tópico 2', done: true, updatedAt: EPOCH_ISO },
    ]);
    expect(original[0]?.done).toBe(false);

    const unchanged = toggleChecklistItem(original, 'missing');
    expect(unchanged).toEqual(original);
    expect(unchanged).not.toBe(original);
  });

  it('updates item text immutably and returns null on empty text or unknown id', () => {
    const original = [
      makeItem({ id: 'c1', text: 'Capítulo 1', done: false }),
      makeItem({ id: 'c2', text: 'Capítulo 2', done: true }),
    ];

    expect(updateChecklistItemText(original, 'c1', '   ')).toBeNull();
    expect(updateChecklistItemText(original, 'missing', 'Novo texto')).toBeNull();

    const updated = updateChecklistItemText(
      original,
      'c1',
      '  Capítulo 1 (revisão)  ',
      '2026-01-03T00:00:00.000Z',
    );
    expect(updated).toEqual([
      {
        id: 'c1',
        text: 'Capítulo 1 (revisão)',
        done: false,
        updatedAt: '2026-01-03T00:00:00.000Z',
      },
      { id: 'c2', text: 'Capítulo 2', done: true, updatedAt: EPOCH_ISO },
    ]);
    expect(original[0]?.text).toBe('Capítulo 1');
  });

  it('removes items immutably', () => {
    const original = [makeItem({ id: 'c1', text: 'A' }), makeItem({ id: 'c2', text: 'B' })];

    const removed = removeChecklistItem(original, 'c1');
    expect(removed).toEqual([{ id: 'c2', text: 'B', done: false, updatedAt: EPOCH_ISO }]);
    expect(original).toHaveLength(2);
    expect(removeChecklistItem(original, 'missing')).toEqual(original);
  });

  it('caps checklist length and truncates oversized ids during sanitization', () => {
    const oversizedId = 'i'.repeat(MAX_CHECKLIST_ID_LENGTH + 30);
    const single = sanitizeChecklistItem({ id: oversizedId, text: 'Item', done: false }, 0);
    expect(single?.id).toHaveLength(MAX_CHECKLIST_ID_LENGTH);

    const overflow = Array.from({ length: MAX_CHECKLIST_ITEMS + 25 }, (_, idx) => ({
      id: `item-${idx}`,
      text: `Tarefa ${idx}`,
      done: false,
    }));
    const capped = sanitizeChecklist(overflow);
    expect(capped).toHaveLength(MAX_CHECKLIST_ITEMS);
    expect(capped[0]?.id).toBe('item-0');
    expect(capped[capped.length - 1]?.id).toBe(`item-${MAX_CHECKLIST_ITEMS - 1}`);

    expect(addChecklistItem(capped, 'Extra item beyond cap')).toBeNull();
  });

  it('computes summary counts and formats progress in Brazilian Portuguese', () => {
    expect(getChecklistSummary([])).toEqual({ total: 0, completed: 0 });
    expect(formatChecklistProgress({ total: 0, completed: 0 })).toBe('0 itens');

    const one = getChecklistSummary([makeItem({ id: '1', text: 'A', done: false })]);
    expect(one).toEqual({ total: 1, completed: 0 });
    expect(formatChecklistProgress(one)).toBe('0/1 item');

    const oneDone = getChecklistSummary([makeItem({ id: '1', text: 'A', done: true })]);
    expect(formatChecklistProgress(oneDone)).toBe('1/1 item');

    const many = getChecklistSummary([
      makeItem({ id: '1', text: 'A', done: true }),
      makeItem({ id: '2', text: 'B', done: false }),
      makeItem({ id: '3', text: 'C', done: true }),
      makeItem({ id: '4', text: 'D', done: true }),
      makeItem({ id: '5', text: 'E', done: false }),
    ]);
    expect(many).toEqual({ total: 5, completed: 3 });
    expect(formatChecklistProgress(many)).toBe('3/5 itens');
  });
});
