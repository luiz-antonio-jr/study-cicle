import { describe, expect, it } from 'vitest';
import {
  addChecklistItem,
  CHECKLIST_ITEM_MAX_LENGTH,
  canIndentChecklistItem,
  canOutdentChecklistItem,
  createChecklistItemId,
  flattenSyllabusTopics,
  formatChecklistProgress,
  getChecklistDescendantIndices,
  getChecklistItemIndent,
  getChecklistItemState,
  getChecklistParentIndex,
  getChecklistSummary,
  indentChecklistItem,
  MAX_CHECKLIST_ID_LENGTH,
  MAX_CHECKLIST_INDENT,
  MAX_CHECKLIST_ITEMS,
  normalizeChecklistText,
  outdentChecklistItem,
  removeChecklistItem,
  sanitizeChecklist,
  sanitizeChecklistIndent,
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

  it('supports 300-character checklist items and optional indent 0|1|2 sanitization', () => {
    expect(CHECKLIST_ITEM_MAX_LENGTH).toBe(300);
    expect(MAX_CHECKLIST_INDENT).toBe(2);
    expect(sanitizeChecklistIndent(undefined)).toBe(0);
    expect(sanitizeChecklistIndent(0)).toBe(0);
    expect(sanitizeChecklistIndent(1)).toBe(1);
    expect(sanitizeChecklistIndent(2)).toBe(2);
    expect(sanitizeChecklistIndent(3)).toBe(0);
    expect(sanitizeChecklistIndent(-1)).toBe(0);
    expect(sanitizeChecklistIndent('1')).toBe(0);

    const longText = 'A'.repeat(280);
    const parent = sanitizeChecklistItem({ id: 'p', text: longText, done: false, indent: 0 }, 0);
    expect(parent).toEqual({
      id: 'p',
      text: longText,
      done: false,
      updatedAt: EPOCH_ISO,
    });
    expect(parent && 'indent' in parent).toBe(false);

    const child = sanitizeChecklistItem({ id: 'c', text: 'Subtópico', done: true, indent: 1 }, 1);
    expect(child).toEqual({
      id: 'c',
      text: 'Subtópico',
      done: true,
      updatedAt: EPOCH_ISO,
      indent: 1,
    });
    expect(getChecklistItemIndent(child ?? { indent: 0 })).toBe(1);
    expect(getChecklistItemIndent({ indent: undefined })).toBe(0);

    const grandChild = sanitizeChecklistItem(
      { id: 'gc', text: 'Sub-subtópico', done: false, indent: 2 },
      2,
    );
    expect(grandChild?.indent).toBe(2);
  });

  it('resolves descendants, parent index, and checked/unchecked/indeterminate states', () => {
    const items: ChecklistItem[] = [
      makeItem({ id: 'p1', text: '1. Pai', done: false }),
      makeItem({ id: 'c1', text: '1.1 Filho', done: true, indent: 1 }),
      makeItem({ id: 'gc1', text: '1.1.1 Neto A', done: true, indent: 2 }),
      makeItem({ id: 'gc2', text: '1.1.2 Neto B', done: false, indent: 2 }),
      makeItem({ id: 'c2', text: '1.2 Filho', done: false, indent: 1 }),
      makeItem({ id: 'p2', text: '2. Outro pai', done: false }),
    ];

    expect(getChecklistDescendantIndices(items, 0)).toEqual([1, 2, 3, 4]);
    expect(getChecklistDescendantIndices(items, 1)).toEqual([2, 3]);
    expect(getChecklistDescendantIndices(items, 2)).toEqual([]);
    expect(getChecklistDescendantIndices(items, 5)).toEqual([]);

    expect(getChecklistParentIndex(items, 0)).toBe(-1);
    expect(getChecklistParentIndex(items, 1)).toBe(0);
    expect(getChecklistParentIndex(items, 2)).toBe(1);
    expect(getChecklistParentIndex(items, 3)).toBe(1);
    expect(getChecklistParentIndex(items, 4)).toBe(0);
    expect(getChecklistParentIndex(items, 5)).toBe(-1);

    expect(getChecklistItemState(items, 0)).toBe('indeterminate');
    expect(getChecklistItemState(items, 1)).toBe('indeterminate');
    expect(getChecklistItemState(items, 2)).toBe('checked');
    expect(getChecklistItemState(items, 3)).toBe('unchecked');
    expect(getChecklistItemState(items, 4)).toBe('unchecked');
    expect(getChecklistItemState(items, 5)).toBe('unchecked');
  });

  it('cascades checkbox toggles between parents and descendants and preserves untouched timestamps', () => {
    const t1 = '2026-04-01T10:00:00.000Z';
    const t2 = '2026-04-01T11:00:00.000Z';
    const t3 = '2026-04-01T12:00:00.000Z';
    const t4 = '2026-04-01T13:00:00.000Z';

    const items: ChecklistItem[] = [
      makeItem({ id: 'p', text: 'Pai', done: false }),
      makeItem({ id: 'c1', text: 'Filho 1', done: false, indent: 1 }),
      makeItem({ id: 'c2', text: 'Filho 2', done: false, indent: 1 }),
      makeItem({ id: 'other', text: 'Outro', done: false }),
    ];

    // Check first child -> parent stays false (indeterminate)
    const step1 = toggleChecklistItem(items, 'c1', t1);
    expect(step1.map((i) => i.done)).toEqual([false, true, false, false]);
    expect(step1[0]?.updatedAt).toBe(EPOCH_ISO);
    expect(step1[1]?.updatedAt).toBe(t1);
    expect(step1[3]?.updatedAt).toBe(EPOCH_ISO);
    expect(getChecklistItemState(step1, 0)).toBe('indeterminate');

    // Toggle indeterminate parent -> checks parent and all remaining descendants
    const step2 = toggleChecklistItem(step1, 'p', t2);
    expect(step2.map((i) => i.done)).toEqual([true, true, true, false]);
    expect(step2[0]?.updatedAt).toBe(t2);
    expect(step2[1]?.updatedAt).toBe(t1); // already done, untouched
    expect(step2[2]?.updatedAt).toBe(t2);

    // Uncheck one child -> parent becomes false (indeterminate)
    const step3 = toggleChecklistItem(step2, 'c1', t3);
    expect(step3.map((i) => i.done)).toEqual([false, false, true, false]);
    expect(step3[0]?.updatedAt).toBe(t3);
    expect(getChecklistItemState(step3, 0)).toBe('indeterminate');

    // Re-check that child -> parent automatically becomes true again
    const step4 = toggleChecklistItem(step3, 'c1', t4);
    expect(step4.map((i) => i.done)).toEqual([true, true, true, false]);
    expect(getChecklistItemState(step4, 0)).toBe('checked');

    // Uncheck parent -> unchecks all descendants
    const step5 = toggleChecklistItem(step4, 'p', t4);
    expect(step5.map((i) => i.done)).toEqual([false, false, false, false]);
  });

  it('syncs ancestor done state when removing the only unchecked child', () => {
    const items: ChecklistItem[] = [
      makeItem({ id: 'p', text: 'Pai', done: false }),
      makeItem({ id: 'c1', text: 'Filho 1', done: true, indent: 1 }),
      makeItem({ id: 'c2', text: 'Filho 2', done: false, indent: 1 }),
    ];
    const next = removeChecklistItem(items, 'c2', '2026-04-02T00:00:00.000Z');
    expect(next.map((i) => ({ id: i.id, done: i.done }))).toEqual([
      { id: 'p', done: true },
      { id: 'c1', done: true },
    ]);
    expect(next[0]?.updatedAt).toBe('2026-04-02T00:00:00.000Z');
  });

  it('indents and outdents checklist items along with descendants respecting max depth 2', () => {
    const t = '2026-04-03T10:00:00.000Z';
    const items: ChecklistItem[] = [
      makeItem({ id: 'a', text: 'A', done: false }),
      makeItem({ id: 'b', text: 'B', done: false }),
      makeItem({ id: 'c', text: 'C', done: false, indent: 1 }),
    ];

    expect(canIndentChecklistItem(items, 0)).toBe(false);
    expect(canIndentChecklistItem(items, 1)).toBe(true);
    expect(canOutdentChecklistItem(items, 0)).toBe(false);
    expect(canOutdentChecklistItem(items, 2)).toBe(true);

    expect(indentChecklistItem(items, 'a', t)).toBeNull();
    expect(outdentChecklistItem(items, 'a', t)).toBeNull();

    // Indent B (with descendant C at indent 1) -> B becomes 1, C becomes 2
    const indented = indentChecklistItem(items, 'b', t);
    expect(indented).not.toBeNull();
    expect(indented?.map((i) => getChecklistItemIndent(i))).toEqual([0, 1, 2]);
    // C already at max depth 2 so indenting B again is blocked? Actually B can't indent further than A+1 = 1
    expect(indented && canIndentChecklistItem(indented, 1)).toBe(false);

    // Outdent B -> B back to 0 (omits indent property), C back to 1
    const outdented = indented ? outdentChecklistItem(indented, 'b', t) : null;
    expect(outdented?.map((i) => getChecklistItemIndent(i))).toEqual([0, 0, 1]);
    expect(outdented && 'indent' in (outdented[1] ?? {})).toBe(false);
  });

  it('flattens nested syllabus topic nodes up to indent 2 and enforces max length/count', () => {
    const result = flattenSyllabusTopics([
      '  1.  Introdução \n ao tema  ',
      {
        text: '2. Pai',
        subtopics: [
          '2.1 Filho',
          {
            text: '2.2 Filho com neto',
            subtopics: [
              '2.2.1 Neto',
              {
                text: '2.2.1.1 Muito profundo',
                subtopics: ['2.2.1.1.1 Nível extra'],
              },
            ],
          },
        ],
      },
      { text: '   ', subtopics: ['3.1 Filho de pai vazio'] },
    ]);

    expect(result.truncated).toBe(false);
    expect(result.topics.map((t) => ({ text: t.text, indent: t.indent }))).toEqual([
      { text: '1. Introdução ao tema', indent: 0 },
      { text: '2. Pai', indent: 0 },
      { text: '2.1 Filho', indent: 1 },
      { text: '2.2 Filho com neto', indent: 1 },
      { text: '2.2.1 Neto', indent: 2 },
      { text: '2.2.1.1 Muito profundo', indent: 2 },
      { text: '2.2.1.1.1 Nível extra', indent: 2 },
      { text: '3.1 Filho de pai vazio', indent: 1 },
    ]);

    const manyNodes = Array.from({ length: MAX_CHECKLIST_ITEMS + 10 }, (_, idx) => `Tópico ${idx}`);
    const capped = flattenSyllabusTopics(manyNodes);
    expect(capped.truncated).toBe(true);
    expect(capped.topics).toHaveLength(MAX_CHECKLIST_ITEMS);

    const longNode = flattenSyllabusTopics(['Z'.repeat(CHECKLIST_ITEM_MAX_LENGTH + 40)]);
    expect(longNode.topics[0]?.text).toHaveLength(CHECKLIST_ITEM_MAX_LENGTH);
  });
});
