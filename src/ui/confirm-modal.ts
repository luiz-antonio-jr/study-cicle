export interface ConfirmModalElements {
  appShell: HTMLElement;
  modal: HTMLElement;
  btnClose: HTMLButtonElement;
  btnCancel: HTMLButtonElement;
  btnConfirm: HTMLButtonElement;
}

export interface ConfirmModalDeps {
  elements: ConfirmModalElements;
  onConfirm(): void;
}

export interface ConfirmModalController {
  open(triggerEl?: Element | null): void;
  close(): void;
  isOpen(): boolean;
  bindEvents(signal: AbortSignal): void;
  destroy(): void;
}

export function createConfirmModalController(deps: ConfirmModalDeps): ConfirmModalController {
  const { elements: el } = deps;
  let lastFocusedElement: Element | null = null;

  function isOpen(): boolean {
    return !el.modal.classList.contains('hidden');
  }

  function close(): void {
    if (!isOpen()) {
      return;
    }
    el.modal.classList.add('hidden');
    el.appShell.removeAttribute('inert');
    document.body.style.overflow = '';
    if (lastFocusedElement instanceof HTMLElement && lastFocusedElement.isConnected) {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  function open(triggerEl?: Element | null): void {
    lastFocusedElement = triggerEl ?? document.activeElement;
    el.appShell.setAttribute('inert', '');
    el.modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    el.btnCancel.focus();
  }

  function handleConfirm(): void {
    close();
    deps.onConfirm();
  }

  function bindEvents(signal: AbortSignal): void {
    el.btnClose.addEventListener('click', close, { signal });
    el.btnCancel.addEventListener('click', close, { signal });
    el.btnConfirm.addEventListener('click', handleConfirm, { signal });

    el.modal.addEventListener(
      'click',
      (event) => {
        if (event.target === el.modal) {
          close();
        }
      },
      { signal },
    );

    document.addEventListener(
      'keydown',
      (event) => {
        if (event.defaultPrevented) {
          return;
        }
        if (event.key === 'Escape' && isOpen()) {
          event.preventDefault();
          close();
        }
      },
      { signal },
    );
  }

  function destroy(): void {
    if (isOpen()) {
      el.modal.classList.add('hidden');
      el.appShell.removeAttribute('inert');
      document.body.style.overflow = '';
    }
    lastFocusedElement = null;
  }

  return {
    open,
    close,
    isOpen,
    bindEvents,
    destroy,
  };
}
