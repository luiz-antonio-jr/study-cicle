import {
  CHECKLIST_ITEM_MAX_LENGTH,
  MAX_CHECKLIST_INDENT,
  MAX_CHECKLIST_ITEMS,
} from '../domain/checklist';
import { formatMinutes } from '../domain/formatters';
import {
  addDraftTopic,
  getDraftSummary,
  indentDraftTopic,
  MAX_SUBJECT_NAME_LENGTH,
  outdentDraftTopic,
  parseSyllabusImport,
  removeDraftTopic,
  SYLLABUS_AI_PROMPT,
  setAllDraftSubjectsSelected,
  toggleDraftSubjectSelected,
  updateDraftName,
  updateDraftSubjectName,
  updateDraftTopicText,
} from '../domain/syllabus-import';
import type { StudyProfile, SyllabusPreviewDraft } from '../domain/types';
import type { AppElements } from './dom';
import {
  createCloseIcon,
  createCopyIcon,
  createIndentIcon,
  createOutdentIcon,
  createPlusIcon,
  createUploadIcon,
} from './icons';

export interface ImportSyllabusViewState {
  weeklyHours: number;
  rawJson: string;
  draft: SyllabusPreviewDraft | null;
  warnings: readonly string[];
  expandedSubjectIds: Set<string>;
}

export interface ImportSyllabusStepCallbacks {
  getActiveProfile(): StudyProfile;
  onBackToHours(): void;
  onConfirmImport(draft: SyllabusPreviewDraft, weeklyHours: number): string | null;
}

function setMessage(target: HTMLElement, message: string): void {
  if (!message) {
    target.textContent = '';
    target.classList.add('hidden');
    return;
  }
  target.textContent = message;
  target.classList.remove('hidden');
}

function renderWarnings(el: AppElements, warnings: readonly string[]): void {
  el.syllabusImportWarnings.textContent = '';
  if (warnings.length === 0) {
    el.syllabusImportWarnings.classList.add('hidden');
    return;
  }
  const heading = document.createElement('strong');
  heading.textContent = warnings.length === 1 ? 'Aviso:' : 'Avisos:';
  el.syllabusImportWarnings.appendChild(heading);

  const list = document.createElement('ul');
  list.className = 'import-warnings-list';
  for (const warning of warnings) {
    const li = document.createElement('li');
    li.textContent = warning;
    list.appendChild(li);
  }
  el.syllabusImportWarnings.appendChild(list);
  el.syllabusImportWarnings.classList.remove('hidden');
}

function updateSummaryAndConfirmButton(el: AppElements, draft: SyllabusPreviewDraft | null): void {
  if (!draft) {
    el.syllabusPreviewSummary.textContent = '';
    el.btnConfirmSyllabusImport.disabled = true;
    return;
  }
  const summary = getDraftSummary(draft);
  const subjectsLabel =
    summary.selectedSubjects === 1
      ? '1 matéria selecionada'
      : `${summary.selectedSubjects} matérias selecionadas`;
  const topicsLabel =
    summary.selectedTopics === 1 ? '1 tópico' : `${summary.selectedTopics} tópicos`;
  el.syllabusPreviewSummary.textContent = `${subjectsLabel} • ${topicsLabel}`;
  el.btnConfirmSyllabusImport.disabled = summary.selectedSubjects === 0;
}

async function copyPromptToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Clipboard API is blocked or unavailable
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export function renderImportSyllabusStep(
  el: AppElements,
  viewState: ImportSyllabusViewState,
  activeProfile: StudyProfile,
): void {
  el.importHoursDisplay.textContent = formatMinutes(Math.round(viewState.weeklyHours * 60));
  if (el.importPromptPreview.textContent !== SYLLABUS_AI_PROMPT) {
    el.importPromptPreview.textContent = SYLLABUS_AI_PROMPT;
  }
  if (el.syllabusJsonInput.value !== viewState.rawJson) {
    el.syllabusJsonInput.value = viewState.rawJson;
  }

  renderWarnings(el, viewState.warnings);

  const draft = viewState.draft;
  el.syllabusPreviewSection.classList.toggle('hidden', draft === null);
  if (!draft) {
    el.syllabusPreviewList.textContent = '';
    updateSummaryAndConfirmButton(el, null);
    return;
  }

  if (activeProfile.subjects.length === 0) {
    el.syllabusTargetInfo.textContent = `O perfil ativo ("${activeProfile.name}") está vazio e será preenchido com as matérias importadas.`;
  } else {
    el.syllabusTargetInfo.textContent = `Como "${activeProfile.name}" já tem matérias, um novo perfil será criado automaticamente com ${formatMinutes(Math.round(viewState.weeklyHours * 60))}/semana.`;
  }

  if (el.syllabusDraftName.value !== draft.name) {
    el.syllabusDraftName.value = draft.name;
  }
  updateSummaryAndConfirmButton(el, draft);

  el.syllabusPreviewList.textContent = '';

  for (const subject of draft.subjects) {
    const isExpanded = viewState.expandedSubjectIds.has(subject.id);
    const card = document.createElement('article');
    card.className = `syllabus-preview-subject${subject.selected ? '' : ' is-deselected'}`;
    card.setAttribute('data-preview-subject-id', subject.id);

    const header = document.createElement('div');
    header.className = 'syllabus-preview-subject-header';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'checklist-checkbox';
    checkbox.checked = subject.selected;
    checkbox.setAttribute('aria-label', `Incluir matéria ${subject.name}`);
    checkbox.addEventListener('change', () => {
      if (!viewState.draft) {
        return;
      }
      viewState.draft = toggleDraftSubjectSelected(viewState.draft, subject.id);
      renderImportSyllabusStep(el, viewState, activeProfile);
    });

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'syllabus-preview-subject-name';
    nameInput.maxLength = MAX_SUBJECT_NAME_LENGTH;
    nameInput.value = subject.name;
    nameInput.setAttribute('aria-label', `Nome da matéria ${subject.name}`);
    nameInput.addEventListener('input', () => {
      if (!viewState.draft) {
        return;
      }
      viewState.draft = updateDraftSubjectName(viewState.draft, subject.id, nameInput.value);
      setMessage(el.syllabusConfirmError, '');
    });

    const badges = document.createElement('div');
    badges.className = 'syllabus-preview-badges';

    if (subject.weight > 1) {
      const weightBadge = document.createElement('span');
      weightBadge.className = 'syllabus-preview-weight-badge';
      weightBadge.textContent = `Peso ${subject.weight}`;
      badges.appendChild(weightBadge);
    }

    const topicCountBadge = document.createElement('span');
    topicCountBadge.className = 'syllabus-preview-topic-count';
    topicCountBadge.textContent =
      subject.topics.length === 1 ? '1 tópico' : `${subject.topics.length} tópicos`;
    badges.appendChild(topicCountBadge);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn btn-ghost btn-sm syllabus-preview-expand-btn';
    toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
    toggleBtn.textContent = isExpanded ? 'Ocultar tópicos' : 'Ver tópicos';
    toggleBtn.addEventListener('click', () => {
      if (viewState.expandedSubjectIds.has(subject.id)) {
        viewState.expandedSubjectIds.delete(subject.id);
      } else {
        viewState.expandedSubjectIds.add(subject.id);
      }
      renderImportSyllabusStep(el, viewState, activeProfile);
    });

    header.appendChild(checkbox);
    header.appendChild(nameInput);
    header.appendChild(badges);
    header.appendChild(toggleBtn);
    card.appendChild(header);

    if (isExpanded) {
      const topicsPanel = document.createElement('div');
      topicsPanel.className = 'syllabus-preview-topics';

      if (subject.topics.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'checklist-empty';
        empty.textContent = 'Nenhum tópico listado nesta matéria. Adicione abaixo se quiser.';
        topicsPanel.appendChild(empty);
      } else {
        for (let i = 0; i < subject.topics.length; i += 1) {
          const topic = subject.topics[i];
          if (!topic) {
            continue;
          }
          const prevTopic = i > 0 ? subject.topics[i - 1] : undefined;
          const canIndent =
            prevTopic !== undefined &&
            topic.indent < Math.min(MAX_CHECKLIST_INDENT, prevTopic.indent + 1);
          const canOutdent = topic.indent > 0;

          const row = document.createElement('div');
          row.className = 'syllabus-preview-topic-row';
          row.setAttribute('data-indent', String(topic.indent));

          const topicInput = document.createElement('input');
          topicInput.type = 'text';
          topicInput.className = 'checklist-input syllabus-preview-topic-input';
          topicInput.maxLength = CHECKLIST_ITEM_MAX_LENGTH;
          topicInput.value = topic.text;
          topicInput.setAttribute('aria-label', `Tópico ${i + 1} de ${subject.name}`);
          topicInput.addEventListener('input', () => {
            if (!viewState.draft) {
              return;
            }
            viewState.draft = updateDraftTopicText(
              viewState.draft,
              subject.id,
              topic.id,
              topicInput.value,
            );
          });

          const actions = document.createElement('div');
          actions.className = 'checklist-item-actions';

          const outdentBtn = document.createElement('button');
          outdentBtn.type = 'button';
          outdentBtn.className = 'checklist-action-btn';
          outdentBtn.disabled = !canOutdent;
          outdentBtn.title = 'Diminuir recuo';
          outdentBtn.setAttribute('aria-label', `Diminuir recuo do tópico ${i + 1}`);
          outdentBtn.appendChild(createOutdentIcon());
          outdentBtn.addEventListener('click', () => {
            if (!viewState.draft) {
              return;
            }
            viewState.draft = outdentDraftTopic(viewState.draft, subject.id, topic.id);
            renderImportSyllabusStep(el, viewState, activeProfile);
          });

          const indentBtn = document.createElement('button');
          indentBtn.type = 'button';
          indentBtn.className = 'checklist-action-btn';
          indentBtn.disabled = !canIndent;
          indentBtn.title = 'Aumentar recuo';
          indentBtn.setAttribute('aria-label', `Aumentar recuo do tópico ${i + 1}`);
          indentBtn.appendChild(createIndentIcon());
          indentBtn.addEventListener('click', () => {
            if (!viewState.draft) {
              return;
            }
            viewState.draft = indentDraftTopic(viewState.draft, subject.id, topic.id);
            renderImportSyllabusStep(el, viewState, activeProfile);
          });

          const removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'checklist-action-btn danger';
          removeBtn.title = 'Remover tópico';
          removeBtn.setAttribute('aria-label', `Remover tópico ${i + 1} de ${subject.name}`);
          removeBtn.appendChild(createCloseIcon());
          removeBtn.addEventListener('click', () => {
            if (!viewState.draft) {
              return;
            }
            viewState.draft = removeDraftTopic(viewState.draft, subject.id, topic.id);
            renderImportSyllabusStep(el, viewState, activeProfile);
          });

          actions.appendChild(outdentBtn);
          actions.appendChild(indentBtn);
          actions.appendChild(removeBtn);

          row.appendChild(topicInput);
          row.appendChild(actions);
          topicsPanel.appendChild(row);
        }
      }

      const addTopicForm = document.createElement('form');
      addTopicForm.className = 'syllabus-preview-add-topic-form';
      addTopicForm.noValidate = true;

      const addTopicInput = document.createElement('input');
      addTopicInput.type = 'text';
      addTopicInput.className = 'checklist-input syllabus-preview-add-topic-input';
      addTopicInput.maxLength = CHECKLIST_ITEM_MAX_LENGTH;
      addTopicInput.placeholder = 'Adicionar tópico ou subtópico...';
      addTopicInput.setAttribute('aria-label', `Novo tópico para ${subject.name}`);
      addTopicInput.disabled = subject.topics.length >= MAX_CHECKLIST_ITEMS;

      const addTopicBtn = document.createElement('button');
      addTopicBtn.type = 'submit';
      addTopicBtn.className = 'btn btn-secondary btn-sm';
      addTopicBtn.disabled = subject.topics.length >= MAX_CHECKLIST_ITEMS;
      addTopicBtn.appendChild(createPlusIcon());
      const addText = document.createElement('span');
      addText.textContent = 'Adicionar';
      addTopicBtn.appendChild(addText);

      addTopicForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!viewState.draft) {
          return;
        }
        const next = addDraftTopic(viewState.draft, subject.id, addTopicInput.value, 0);
        if (!next) {
          addTopicInput.focus();
          return;
        }
        viewState.draft = next;
        renderImportSyllabusStep(el, viewState, activeProfile);
      });

      addTopicForm.appendChild(addTopicInput);
      addTopicForm.appendChild(addTopicBtn);
      topicsPanel.appendChild(addTopicForm);

      card.appendChild(topicsPanel);
    }

    el.syllabusPreviewList.appendChild(card);
  }
}

export function bindImportSyllabusStepEvents(
  el: AppElements,
  signal: AbortSignal,
  viewState: ImportSyllabusViewState,
  callbacks: ImportSyllabusStepCallbacks,
): void {
  if (el.btnCopySyllabusPrompt.querySelector('svg') === null) {
    el.btnCopySyllabusPrompt.prepend(createCopyIcon());
  }
  if (el.btnUploadSyllabusJson.querySelector('svg') === null) {
    el.btnUploadSyllabusJson.prepend(createUploadIcon());
  }

  let copyFeedbackTimer: number | null = null;
  signal.addEventListener('abort', () => {
    if (copyFeedbackTimer !== null) {
      window.clearTimeout(copyFeedbackTimer);
      copyFeedbackTimer = null;
    }
  });

  el.btnCopySyllabusPrompt.addEventListener(
    'click',
    async () => {
      const copied = await copyPromptToClipboard(SYLLABUS_AI_PROMPT);
      if (copied) {
        setMessage(
          el.importCopyStatus,
          'Prompt copiado! Cole na sua IA preferida junto com o edital.',
        );
        const label = el.btnCopySyllabusPrompt.querySelector('span');
        if (label) {
          label.textContent = 'Copiado!';
        }
        if (copyFeedbackTimer !== null) {
          window.clearTimeout(copyFeedbackTimer);
        }
        copyFeedbackTimer = window.setTimeout(() => {
          const currentLabel = el.btnCopySyllabusPrompt.querySelector('span');
          if (currentLabel) {
            currentLabel.textContent = 'Copiar prompt';
          }
        }, 2500);
      } else {
        setMessage(
          el.importCopyStatus,
          'Não foi possível copiar automaticamente. Abra "Visualizar prompt completo" e copie manualmente.',
        );
      }
    },
    { signal },
  );

  el.syllabusJsonInput.addEventListener(
    'input',
    () => {
      viewState.rawJson = el.syllabusJsonInput.value;
      setMessage(el.syllabusImportError, '');
    },
    { signal },
  );

  el.btnUploadSyllabusJson.addEventListener(
    'click',
    () => {
      el.syllabusJsonFile.value = '';
      el.syllabusJsonFile.click();
    },
    { signal },
  );

  el.syllabusJsonFile.addEventListener(
    'change',
    async () => {
      const file = el.syllabusJsonFile.files?.[0];
      if (!file) {
        return;
      }
      try {
        const text = await file.text();
        viewState.rawJson = text;
        el.syllabusJsonInput.value = text;
        setMessage(el.syllabusImportError, '');
        const parsed = parseSyllabusImport(text);
        if (!parsed.ok) {
          viewState.draft = null;
          viewState.warnings = [];
          setMessage(el.syllabusImportError, parsed.message);
        } else {
          viewState.draft = parsed.draft;
          viewState.warnings = parsed.warnings;
          viewState.expandedSubjectIds.clear();
          setMessage(el.syllabusConfirmError, '');
        }
        renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
      } catch {
        setMessage(
          el.syllabusImportError,
          'Não foi possível ler o arquivo selecionado. Tente colar o conteúdo diretamente.',
        );
      }
    },
    { signal },
  );

  el.btnClearSyllabusJson.addEventListener(
    'click',
    () => {
      viewState.rawJson = '';
      viewState.draft = null;
      viewState.warnings = [];
      viewState.expandedSubjectIds.clear();
      setMessage(el.syllabusImportError, '');
      setMessage(el.syllabusConfirmError, '');
      renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
      el.syllabusJsonInput.focus();
    },
    { signal },
  );

  el.btnParseSyllabusJson.addEventListener(
    'click',
    () => {
      viewState.rawJson = el.syllabusJsonInput.value;
      const parsed = parseSyllabusImport(viewState.rawJson);
      if (!parsed.ok) {
        viewState.draft = null;
        viewState.warnings = [];
        setMessage(el.syllabusImportError, parsed.message);
        renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
        el.syllabusJsonInput.focus();
        return;
      }
      setMessage(el.syllabusImportError, '');
      setMessage(el.syllabusConfirmError, '');
      viewState.draft = parsed.draft;
      viewState.warnings = parsed.warnings;
      viewState.expandedSubjectIds.clear();
      renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
      el.syllabusPreviewSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    },
    { signal },
  );

  el.syllabusDraftName.addEventListener(
    'input',
    () => {
      if (!viewState.draft) {
        return;
      }
      viewState.draft = updateDraftName(viewState.draft, el.syllabusDraftName.value);
      setMessage(el.syllabusConfirmError, '');
    },
    { signal },
  );

  el.btnPreviewSelectAll.addEventListener(
    'click',
    () => {
      if (!viewState.draft) {
        return;
      }
      viewState.draft = setAllDraftSubjectsSelected(viewState.draft, true);
      setMessage(el.syllabusConfirmError, '');
      renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
    },
    { signal },
  );

  el.btnPreviewDeselectAll.addEventListener(
    'click',
    () => {
      if (!viewState.draft) {
        return;
      }
      viewState.draft = setAllDraftSubjectsSelected(viewState.draft, false);
      renderImportSyllabusStep(el, viewState, callbacks.getActiveProfile());
    },
    { signal },
  );

  el.btnImportChangeHours.addEventListener('click', callbacks.onBackToHours, { signal });
  el.btnImportBackHours.addEventListener('click', callbacks.onBackToHours, { signal });

  el.btnConfirmSyllabusImport.addEventListener(
    'click',
    () => {
      if (!viewState.draft) {
        return;
      }
      const error = callbacks.onConfirmImport(viewState.draft, viewState.weeklyHours);
      if (error) {
        setMessage(el.syllabusConfirmError, error);
      } else {
        setMessage(el.syllabusConfirmError, '');
      }
    },
    { signal },
  );
}
