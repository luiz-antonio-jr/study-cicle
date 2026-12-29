import type { AppState } from '../domain/types';
import type { AppElements } from './dom';

export interface ProfileModalDeps {
  elements: AppElements;
  getState(): AppState;
  onCreateProfile(rawName: string): { ok: true; message: string } | { ok: false; message: string };
  onRenameProfile(
    profileId: string,
    rawName: string,
  ): { ok: true; message: string } | { ok: false; message: string };
  onDeleteProfile(
    profileId: string,
  ): { ok: true; message: string } | { ok: false; message: string };
  onSwitchProfile(profileId: string): void;
}

export interface ProfileModalController {
  open(triggerEl?: Element | null): void;
  close(): void;
  isOpen(): boolean;
  render(): void;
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

export function createProfileModalController(deps: ProfileModalDeps): ProfileModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;
  let editingProfileId: string | null = null;
  let pendingDeleteProfileId: string | null = null;

  function isOpen(): boolean {
    return !el.profileManagerModal.classList.contains('hidden');
  }

  function render(): void {
    const state = deps.getState();
    const canDelete = state.profiles.length > 1;
    el.profileManagerList.textContent = '';

    for (const profile of state.profiles) {
      const isActive = profile.id === state.activeProfileId;
      const isEditing = editingProfileId === profile.id;
      const isConfirmingDelete = pendingDeleteProfileId === profile.id;
      const subjectCount = profile.subjects.length;
      const subjectsLabel = subjectCount === 1 ? '1 matéria' : `${subjectCount} matérias`;

      const row = document.createElement('div');
      row.className = 'profile-manager-row';
      row.setAttribute('role', 'listitem');
      row.setAttribute('data-profile-id', profile.id);
      if (isActive) {
        row.classList.add('is-active');
      }

      if (isEditing) {
        const form = document.createElement('form');
        form.className = 'profile-rename-form';
        form.noValidate = true;

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'text-input profile-rename-input';
        input.value = profile.name;
        input.maxLength = 60;
        input.setAttribute('aria-label', `Novo nome para ${profile.name}`);

        const actions = document.createElement('div');
        actions.className = 'profile-row-actions';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'btn btn-primary btn-sm';
        saveBtn.textContent = 'Salvar';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary btn-sm';
        cancelBtn.textContent = 'Cancelar';
        cancelBtn.addEventListener('click', () => {
          editingProfileId = null;
          setBanner(el.profileManagerError, '');
          render();
        });

        form.addEventListener('submit', (event) => {
          event.preventDefault();
          const result = deps.onRenameProfile(profile.id, input.value);
          if (!result.ok) {
            setBanner(el.profileManagerError, result.message);
            input.focus();
            return;
          }
          editingProfileId = null;
          setBanner(el.profileManagerError, '');
          setBanner(el.profileManagerStatus, result.message);
          render();
        });

        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
        form.appendChild(input);
        form.appendChild(actions);
        row.appendChild(form);
        el.profileManagerList.appendChild(row);
        requestAnimationFrame(() => input.focus());
        continue;
      }

      const info = document.createElement('div');
      info.className = 'profile-row-info';

      const titleLine = document.createElement('div');
      titleLine.className = 'profile-row-title-line';

      const nameEl = document.createElement('strong');
      nameEl.className = 'profile-row-name';
      nameEl.textContent = profile.name;
      titleLine.appendChild(nameEl);

      if (isActive) {
        const badge = document.createElement('span');
        badge.className = 'profile-active-badge';
        badge.textContent = 'Ativo';
        titleLine.appendChild(badge);
      }

      const meta = document.createElement('span');
      meta.className = 'profile-row-meta';
      meta.textContent = `${profile.weeklyHours}h / semana • ${subjectsLabel}`;

      info.appendChild(titleLine);
      info.appendChild(meta);
      row.appendChild(info);

      if (isConfirmingDelete) {
        const confirmBox = document.createElement('div');
        confirmBox.className = 'profile-delete-confirm';
        confirmBox.setAttribute('role', 'alert');

        const warnText = document.createElement('span');
        warnText.className = 'profile-delete-warn';
        warnText.textContent =
          'Excluir este perfil? As sessões já estudadas continuarão salvas na Evolução.';

        const confirmActions = document.createElement('div');
        confirmActions.className = 'profile-row-actions';

        const cancelDelBtn = document.createElement('button');
        cancelDelBtn.type = 'button';
        cancelDelBtn.className = 'btn btn-secondary btn-sm';
        cancelDelBtn.textContent = 'Cancelar';
        cancelDelBtn.addEventListener('click', () => {
          pendingDeleteProfileId = null;
          render();
        });

        const confirmDelBtn = document.createElement('button');
        confirmDelBtn.type = 'button';
        confirmDelBtn.className = 'btn btn-danger btn-sm';
        confirmDelBtn.textContent = 'Confirmar exclusão';
        confirmDelBtn.addEventListener('click', () => {
          const result = deps.onDeleteProfile(profile.id);
          if (!result.ok) {
            setBanner(el.profileManagerError, result.message);
            pendingDeleteProfileId = null;
            render();
            return;
          }
          pendingDeleteProfileId = null;
          setBanner(el.profileManagerError, '');
          setBanner(el.profileManagerStatus, result.message);
          render();
        });

        confirmActions.appendChild(cancelDelBtn);
        confirmActions.appendChild(confirmDelBtn);
        confirmBox.appendChild(warnText);
        confirmBox.appendChild(confirmActions);
        row.appendChild(confirmBox);
      } else {
        const actions = document.createElement('div');
        actions.className = 'profile-row-actions';

        if (!isActive) {
          const switchBtn = document.createElement('button');
          switchBtn.type = 'button';
          switchBtn.className = 'btn btn-secondary btn-sm';
          switchBtn.textContent = 'Usar';
          switchBtn.setAttribute('aria-label', `Alternar para o perfil ${profile.name}`);
          switchBtn.addEventListener('click', () => {
            deps.onSwitchProfile(profile.id);
            render();
          });
          actions.appendChild(switchBtn);
        }

        const renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'btn btn-ghost btn-sm';
        renameBtn.textContent = 'Renomear';
        renameBtn.setAttribute('aria-label', `Renomear perfil ${profile.name}`);
        renameBtn.addEventListener('click', () => {
          pendingDeleteProfileId = null;
          editingProfileId = profile.id;
          setBanner(el.profileManagerError, '');
          setBanner(el.profileManagerStatus, '');
          render();
        });
        actions.appendChild(renameBtn);

        const deleteBtn = document.createElement('button');
        deleteBtn.type = 'button';
        deleteBtn.className = 'btn btn-ghost btn-sm btn-danger-text';
        deleteBtn.textContent = 'Excluir';
        deleteBtn.disabled = !canDelete;
        deleteBtn.title = canDelete
          ? 'Excluir este perfil'
          : 'Você precisa manter pelo menos um perfil';
        deleteBtn.setAttribute('aria-label', `Excluir perfil ${profile.name}`);
        deleteBtn.addEventListener('click', () => {
          if (!canDelete) {
            return;
          }
          editingProfileId = null;
          pendingDeleteProfileId = profile.id;
          setBanner(el.profileManagerError, '');
          setBanner(el.profileManagerStatus, '');
          render();
        });
        actions.appendChild(deleteBtn);

        row.appendChild(actions);
      }

      el.profileManagerList.appendChild(row);
    }
  }

  function open(triggerEl?: Element | null): void {
    lastFocusedElement = triggerEl ?? document.activeElement;
    editingProfileId = null;
    pendingDeleteProfileId = null;
    setBanner(el.profileManagerError, '');
    setBanner(el.profileManagerStatus, '');
    el.newProfileNameInput.value = '';
    render();
    el.profileManagerModal.classList.remove('hidden');
    el.appShell.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => el.newProfileNameInput.focus());
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.profileManagerModal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    editingProfileId = null;
    pendingDeleteProfileId = null;
    if (lastFocusedElement instanceof HTMLElement) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnCloseProfileManager.addEventListener('click', close, { signal });
    el.btnDoneProfileManager.addEventListener('click', close, { signal });

    el.profileManagerModal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.profileManagerModal) {
          close();
        }
      },
      { signal },
    );

    el.createProfileForm.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        const result = deps.onCreateProfile(el.newProfileNameInput.value);
        if (!result.ok) {
          setBanner(el.profileManagerError, result.message);
          el.newProfileNameInput.focus();
          return;
        }
        el.newProfileNameInput.value = '';
        setBanner(el.profileManagerError, '');
        setBanner(el.profileManagerStatus, result.message);
        render();
      },
      { signal },
    );

    el.newProfileNameInput.addEventListener(
      'input',
      () => {
        if (!el.profileManagerError.classList.contains('hidden')) {
          setBanner(el.profileManagerError, '');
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
        if (editingProfileId !== null || pendingDeleteProfileId !== null) {
          editingProfileId = null;
          pendingDeleteProfileId = null;
          render();
          return;
        }
        close();
      },
      { signal },
    );
  }

  function destroy(): void {
    if (isOpen()) {
      el.profileManagerModal.classList.add('hidden');
      el.appShell.removeAttribute('inert');
      document.body.style.overflow = '';
    }
  }

  return {
    open,
    close,
    isOpen,
    render,
    bindEvents,
    destroy,
  };
}
