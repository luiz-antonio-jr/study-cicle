import { getColorLabel, SUBJECT_COLOR_OPTIONS } from '../domain/cycle';
import { createSmallCheckIcon } from './icons';

export function renderAddColorPicker(
  container: HTMLElement,
  selectedColor: string,
  onSelect: (hex: string) => void,
): void {
  const normalizedSelected = selectedColor.toLowerCase();
  container.textContent = '';

  for (const option of SUBJECT_COLOR_OPTIONS) {
    const isSelected = option.hex.toLowerCase() === normalizedSelected;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `color-swatch-btn${isSelected ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('data-color', option.hex);
    btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    btn.setAttribute('aria-label', `Cor ${option.label}`);
    btn.title = option.label;
    btn.style.backgroundColor = option.hex;

    if (isSelected) {
      btn.appendChild(createSmallCheckIcon());
    }

    btn.addEventListener('click', () => {
      onSelect(option.hex);
    });

    container.appendChild(btn);
  }
}

export interface SubjectColorTriggerOptions {
  subjectId: string;
  subjectName: string;
  currentColor: string;
  isOpen: boolean;
  onToggle(subjectId: string): void;
}

export function createSubjectColorTrigger(options: SubjectColorTriggerOptions): HTMLButtonElement {
  const colorLabel = getColorLabel(options.currentColor);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'subject-color-btn';
  btn.setAttribute('data-color-trigger', options.subjectId);
  btn.setAttribute('aria-expanded', options.isOpen ? 'true' : 'false');
  btn.setAttribute('aria-label', `Alterar cor de ${options.subjectName}`);
  btn.title = `Alterar cor (${colorLabel})`;

  const dot = document.createElement('span');
  dot.className = 'subject-dot';
  dot.style.backgroundColor = options.currentColor;
  btn.appendChild(dot);

  btn.addEventListener('click', () => {
    options.onToggle(options.subjectId);
  });

  return btn;
}

export interface SubjectColorTrayOptions {
  subjectId: string;
  subjectName: string;
  currentColor: string;
  onSelectColor(subjectId: string, hex: string): void;
}

export function createSubjectColorTray(options: SubjectColorTrayOptions): HTMLElement {
  const normalizedCurrent = options.currentColor.toLowerCase();
  const tray = document.createElement('div');
  tray.className = 'subject-color-tray';
  tray.setAttribute('role', 'group');
  tray.setAttribute('aria-label', `Escolher cor para ${options.subjectName}`);
  tray.setAttribute('data-color-tray', options.subjectId);

  for (const option of SUBJECT_COLOR_OPTIONS) {
    const isSelected = option.hex.toLowerCase() === normalizedCurrent;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `color-swatch-btn${isSelected ? ' active' : ''}`;
    btn.setAttribute('data-color', option.hex);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
    btn.setAttribute('aria-label', `Cor ${option.label}`);
    btn.title = option.label;
    btn.style.backgroundColor = option.hex;

    if (isSelected) {
      btn.appendChild(createSmallCheckIcon());
    }

    btn.addEventListener('click', () => {
      options.onSelectColor(options.subjectId, option.hex);
    });

    tray.appendChild(btn);
  }

  return tray;
}
