import { invoke, isTauri } from '@tauri-apps/api/core';
import { MAX_BACKUP_BYTES } from '../domain/backup';

export interface BackupExportResult {
  readonly method: 'tauri' | 'browser';
  readonly savedPath?: string;
}

export interface BackupIoService {
  exportBackupFile(filename: string, content: string): Promise<BackupExportResult>;
  readBackupFile(file: File): Promise<string>;
}

export interface BackupIoServiceDeps {
  invokeTauri?:
    | ((command: string, args: { filename: string; content: string }) => Promise<string>)
    | null;
  triggerBrowserDownload?: ((filename: string, content: string) => void) | null;
  readFileText?: ((file: File) => Promise<string>) | null;
}

function defaultTriggerBrowserDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getDefaultTauriInvoke():
  | ((command: string, args: { filename: string; content: string }) => Promise<string>)
  | null {
  if (typeof window === 'undefined' || !isTauri()) {
    return null;
  }
  return (command, args) => invoke<string>(command, args);
}

export function createBackupIoService(deps: BackupIoServiceDeps = {}): BackupIoService {
  const invokeTauri = deps.invokeTauri === undefined ? getDefaultTauriInvoke() : deps.invokeTauri;
  const triggerBrowserDownload =
    deps.triggerBrowserDownload === undefined
      ? defaultTriggerBrowserDownload
      : deps.triggerBrowserDownload;
  const readFileText = deps.readFileText ?? ((file: File) => file.text());

  return {
    async exportBackupFile(filename: string, content: string): Promise<BackupExportResult> {
      if (invokeTauri) {
        try {
          const savedPath = await invokeTauri('save_backup_file', { filename, content });
          return { method: 'tauri', savedPath };
        } catch (err) {
          if (!triggerBrowserDownload) {
            const msg =
              err instanceof Error && err.message
                ? err.message
                : 'Não foi possível salvar o arquivo de backup.';
            throw new Error(msg);
          }
        }
      }
      if (!triggerBrowserDownload) {
        throw new Error('Exportação de arquivos não disponível neste ambiente.');
      }
      triggerBrowserDownload(filename, content);
      return { method: 'browser' };
    },

    async readBackupFile(file: File): Promise<string> {
      if (file.size > MAX_BACKUP_BYTES) {
        throw new Error('O arquivo selecionado excede o limite máximo de 5 MB.');
      }
      if (file.size === 0) {
        throw new Error('O arquivo de backup está vazio.');
      }
      return readFileText(file);
    },
  };
}
