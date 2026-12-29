import {
  buildBackupFilename,
  mergeAppStateWithBackup,
  parseAndValidateBackup,
  serializeBackup,
} from '../domain/backup';
import { formatDateKeyShort } from '../domain/formatters';
import { toLocalDateKey } from '../domain/history';
import type { AppState, BackupPayload, MergeSummary } from '../domain/types';
import type { BackupIoService } from '../services/backup-io';
import type { AppElements } from './dom';

export interface BackupModalDeps {
  elements: AppElements;
  getState(): AppState;
  backupIoService: BackupIoService;
  onApplyMergedState(nextState: AppState, summary: MergeSummary): void;
}

export interface BackupModalController {
  open(triggerEl?: Element | null): void;
  close(): void;
  isOpen(): boolean;
  bindEvents(signal: AbortSignal): void;
  destroy(): void;
}

function setBanner(el: HTMLElement, message: string): void {
  if (!message) {
    el.textContent = '';
    el.classList.add('hidden');
    return;
  }
  el.textContent = message;
  el.classList.remove('hidden');
}

function formatSummaryBullets(summary: MergeSummary): string[] {
  const bullets: string[] = [];

  if (summary.replacedPristineLocal) {
    bullets.push('Os dados iniciais vazios serão substituídos pelos perfis importados.');
  }
  if (summary.profilesAdded > 0) {
    bullets.push(
      summary.profilesAdded === 1
        ? '1 perfil novo será adicionado.'
        : `${summary.profilesAdded} perfis novos serão adicionados.`,
    );
  }
  if (summary.profilesUpdated > 0) {
    bullets.push(
      summary.profilesUpdated === 1
        ? '1 perfil existente será atualizado com dados mais recentes.'
        : `${summary.profilesUpdated} perfis existentes serão atualizados com dados mais recentes.`,
    );
  }
  if (summary.profilesRemovedByTombstone > 0) {
    bullets.push(
      summary.profilesRemovedByTombstone === 1
        ? '1 perfil excluído anteriormente permanecerá removido.'
        : `${summary.profilesRemovedByTombstone} perfis excluídos anteriormente permanecerão removidos.`,
    );
  }
  if (summary.subjectsAdded > 0) {
    bullets.push(
      summary.subjectsAdded === 1
        ? '1 matéria nova será adicionada.'
        : `${summary.subjectsAdded} matérias novas serão adicionadas.`,
    );
  }
  if (summary.subjectsUpdated > 0) {
    bullets.push(
      summary.subjectsUpdated === 1
        ? '1 matéria existente será atualizada.'
        : `${summary.subjectsUpdated} matérias existentes serão atualizadas.`,
    );
  }
  if (summary.checklistItemsAdded > 0 || summary.checklistItemsUpdated > 0) {
    const parts: string[] = [];
    if (summary.checklistItemsAdded > 0) {
      parts.push(
        summary.checklistItemsAdded === 1
          ? '1 item adicionado'
          : `${summary.checklistItemsAdded} itens adicionados`,
      );
    }
    if (summary.checklistItemsUpdated > 0) {
      parts.push(
        summary.checklistItemsUpdated === 1
          ? '1 item atualizado'
          : `${summary.checklistItemsUpdated} itens atualizados`,
      );
    }
    bullets.push(`Checklist: ${parts.join(', ')}.`);
  }
  if (summary.sessionsAdded > 0) {
    bullets.push(
      summary.sessionsAdded === 1
        ? '1 sessão de estudo nova será mesclada ao histórico.'
        : `${summary.sessionsAdded} sessões de estudo novas serão mescladas ao histórico.`,
    );
  }
  if (summary.sessionsUpdated > 0) {
    bullets.push(
      summary.sessionsUpdated === 1
        ? '1 sessão existente será atualizada (maior duração / tempo extra).'
        : `${summary.sessionsUpdated} sessões existentes serão atualizadas (maior duração / tempo extra).`,
    );
  }
  if (summary.sessionsSkippedDuplicates > 0) {
    bullets.push(
      summary.sessionsSkippedDuplicates === 1
        ? '1 sessão duplicada (mesmo ID) será ignorada.'
        : `${summary.sessionsSkippedDuplicates} sessões duplicadas (mesmo ID) serão ignoradas.`,
    );
  }
  if (summary.restDaysUpdated) {
    bullets.push('Dias de folga serão atualizados para a versão mais recente.');
  }
  if (summary.pomodoroConfigUpdated) {
    bullets.push('Configurações do Pomodoro serão atualizadas para a versão mais recente.');
  }
  if (summary.themeUpdated) {
    bullets.push('Preferência de tema será atualizada para a versão mais recente.');
  }

  if (bullets.length === 0) {
    bullets.push('Tudo já está sincronizado — nenhuma alteração nova será aplicada.');
  }

  return bullets;
}

export function createBackupModalController(deps: BackupModalDeps): BackupModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;
  let pendingPayload: BackupPayload | null = null;
  let pendingMergedState: AppState | null = null;
  let pendingSummary: MergeSummary | null = null;

  function isOpen(): boolean {
    return !el.backupModal.classList.contains('hidden');
  }

  function clearPreview(): void {
    pendingPayload = null;
    pendingMergedState = null;
    pendingSummary = null;
    el.backupMergePreview.classList.add('hidden');
    el.backupPreviewMeta.textContent = '';
    el.backupPreviewList.textContent = '';
    el.backupFileInput.value = '';
  }

  function renderPreview(fileName: string, payload: BackupPayload, summary: MergeSummary): void {
    el.backupPreviewMeta.textContent = `Arquivo: ${fileName} • Exportado em ${formatDateKeyShort(toLocalDateKey(new Date(payload.exportedAt)))} • ${payload.data.profiles.length} perfil(is), ${payload.data.studySessions.length} sessão(ões).`;
    el.backupPreviewList.textContent = '';

    for (const line of formatSummaryBullets(summary)) {
      const li = document.createElement('li');
      li.textContent = line;
      el.backupPreviewList.appendChild(li);
    }

    el.backupMergePreview.classList.remove('hidden');
    el.btnConfirmBackupMerge.focus();
  }

  function open(triggerEl?: Element | null): void {
    lastFocusedElement = triggerEl ?? document.activeElement;
    clearPreview();
    setBanner(el.backupError, '');
    setBanner(el.backupStatus, '');
    el.backupModal.classList.remove('hidden');
    el.appShell.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => el.btnExportBackup.focus());
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.backupModal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    clearPreview();
    if (lastFocusedElement instanceof HTMLElement) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  async function handleExport(): Promise<void> {
    setBanner(el.backupError, '');
    setBanner(el.backupStatus, '');
    el.btnExportBackup.disabled = true;
    try {
      const filename = buildBackupFilename();
      const content = serializeBackup(deps.getState());
      const result = await deps.backupIoService.exportBackupFile(filename, content);
      if (result.method === 'tauri' && result.savedPath) {
        setBanner(el.backupStatus, `Backup exportado com sucesso em: ${result.savedPath}`);
      } else {
        setBanner(el.backupStatus, `Backup exportado com sucesso (${filename}).`);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Não foi possível exportar o arquivo de backup.';
      setBanner(el.backupError, msg);
    } finally {
      el.btnExportBackup.disabled = false;
    }
  }

  async function handleFileSelected(file: File | undefined): Promise<void> {
    setBanner(el.backupError, '');
    setBanner(el.backupStatus, '');
    if (!file) {
      return;
    }
    try {
      const rawText = await deps.backupIoService.readBackupFile(file);
      const validation = parseAndValidateBackup(rawText);
      if (!validation.valid) {
        clearPreview();
        setBanner(el.backupError, validation.message);
        return;
      }
      const mergeResult = mergeAppStateWithBackup(deps.getState(), validation.payload);
      pendingPayload = validation.payload;
      pendingMergedState = mergeResult.state;
      pendingSummary = mergeResult.summary;
      renderPreview(file.name, pendingPayload, pendingSummary);
    } catch (err) {
      clearPreview();
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Erro ao ler o arquivo de backup selecionado.';
      setBanner(el.backupError, msg);
    }
  }

  function handleConfirmMerge(): void {
    if (!pendingMergedState || !pendingSummary) {
      return;
    }
    const mergedState = pendingMergedState;
    const summary = pendingSummary;
    clearPreview();
    setBanner(el.backupError, '');
    deps.onApplyMergedState(mergedState, summary);
    const addedSessions = summary.sessionsAdded;
    const skipped = summary.sessionsSkippedDuplicates;
    const parts: string[] = [];
    if (summary.profilesAdded > 0) {
      parts.push(`${summary.profilesAdded} perfil(is) adicionado(s)`);
    }
    if (addedSessions > 0) {
      parts.push(`${addedSessions} sessão(ões) nova(s)`);
    }
    if (skipped > 0) {
      parts.push(`${skipped} duplicada(s) ignorada(s)`);
    }
    setBanner(
      el.backupStatus,
      parts.length > 0
        ? `Backup mesclado com sucesso! (${parts.join(' • ')}).`
        : 'Backup mesclado com sucesso! Todos os dados já estavam atualizados.',
    );
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnCloseBackup.addEventListener('click', close, { signal });
    el.btnDoneBackup.addEventListener('click', close, { signal });
    el.btnExportBackup.addEventListener('click', () => void handleExport(), { signal });
    el.btnImportBackup.addEventListener(
      'click',
      () => {
        setBanner(el.backupError, '');
        el.backupFileInput.value = '';
        el.backupFileInput.click();
      },
      { signal },
    );
    el.backupFileInput.addEventListener(
      'change',
      () => {
        const file = el.backupFileInput.files?.[0];
        void handleFileSelected(file);
      },
      { signal },
    );
    el.btnCancelBackupMerge.addEventListener(
      'click',
      () => {
        clearPreview();
        setBanner(el.backupError, '');
        setBanner(el.backupStatus, 'Mesclagem cancelada.');
      },
      { signal },
    );
    el.btnConfirmBackupMerge.addEventListener('click', handleConfirmMerge, { signal });

    el.backupModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.backupModal) {
          close();
        }
      },
      { signal },
    );

    document.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented || event.key !== 'Escape' || !isOpen()) {
          return;
        }
        event.preventDefault();
        close();
      },
      { signal },
    );
  }

  function destroy(): void {
    if (isOpen()) {
      el.backupModal.classList.add('hidden');
      el.appShell.removeAttribute('inert');
      document.body.style.overflow = '';
    }
  }

  return {
    open,
    close,
    isOpen,
    bindEvents,
    destroy,
  };
}
