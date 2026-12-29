import { describe, expect, it, vi } from 'vitest';
import { MAX_BACKUP_BYTES } from '../domain/backup';
import { createBackupIoService } from './backup-io';

describe('backup-io service', () => {
  it('saves via Tauri command when available and falls back to browser download on failure', async () => {
    const invokeOk = vi.fn(async () => '/home/user/Downloads/backup.json');
    const downloadSpy = vi.fn();
    const tauriService = createBackupIoService({
      invokeTauri: invokeOk,
      triggerBrowserDownload: downloadSpy,
    });

    const okResult = await tauriService.exportBackupFile('backup.json', '{"ok":true}');
    expect(okResult).toEqual({ method: 'tauri', savedPath: '/home/user/Downloads/backup.json' });
    expect(invokeOk).toHaveBeenCalledWith('save_backup_file', {
      filename: 'backup.json',
      content: '{"ok":true}',
    });
    expect(downloadSpy).not.toHaveBeenCalled();

    const invokeFail = vi.fn(async () => {
      throw new Error('denied');
    });
    const fallbackService = createBackupIoService({
      invokeTauri: invokeFail,
      triggerBrowserDownload: downloadSpy,
    });
    const fallbackResult = await fallbackService.exportBackupFile('backup.json', '{"ok":true}');
    expect(fallbackResult).toEqual({ method: 'browser' });
    expect(downloadSpy).toHaveBeenCalledWith('backup.json', '{"ok":true}');
  });

  it('uses browser download when Tauri is unavailable', async () => {
    const downloadSpy = vi.fn();
    const webService = createBackupIoService({
      invokeTauri: null,
      triggerBrowserDownload: downloadSpy,
    });
    const result = await webService.exportBackupFile('ciclo.json', '{}');
    expect(result).toEqual({ method: 'browser' });
    expect(downloadSpy).toHaveBeenCalledWith('ciclo.json', '{}');
  });

  it('reads valid backup files and rejects empty or oversized files with pt-BR errors', async () => {
    const service = createBackupIoService({
      invokeTauri: null,
      readFileText: async (file) => `content:${file.name}`,
    });

    const empty = new File([], 'empty.json', { type: 'application/json' });
    await expect(service.readBackupFile(empty)).rejects.toThrow('vazio');

    const huge = new File([new Uint8Array(MAX_BACKUP_BYTES + 1)], 'huge.json', {
      type: 'application/json',
    });
    await expect(service.readBackupFile(huge)).rejects.toThrow('5 MB');

    const valid = new File(['{"ok":true}'], 'ok.json', { type: 'application/json' });
    await expect(service.readBackupFile(valid)).resolves.toBe('content:ok.json');
  });
});
