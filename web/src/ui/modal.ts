/** 通用弹窗与确认框。 */

export interface ModalAction {
  label: string;
  kind?: 'primary' | 'ghost' | 'danger';
  onClick?: () => void;
}

export interface ModalOptions {
  title: string;
  body: string | Node;
  actions: ModalAction[];
  dismissible?: boolean;
}

export interface ModalHandle {
  element: HTMLElement;
  close(): void;
}

export function openModal(options: ModalOptions): ModalHandle {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const panel = document.createElement('div');
  panel.className = 'modal-panel paper';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');

  const heading = document.createElement('h2');
  heading.className = 'modal-title';
  heading.textContent = options.title;
  panel.append(heading);

  const body = document.createElement('div');
  body.className = 'modal-body';
  if (typeof options.body === 'string') {
    body.textContent = options.body;
  } else {
    body.append(options.body);
  }
  panel.append(body);

  const footer = document.createElement('div');
  footer.className = 'modal-actions';

  const handle: ModalHandle = {
    element: overlay,
    close: () => {
      overlay.remove();
    },
  };

  const close = (): void => handle.close();

  for (const action of options.actions) {
    const button = document.createElement('button');
    button.className = `btn btn-${action.kind ?? 'ghost'}`;
    button.textContent = action.label;
    button.addEventListener('click', () => {
      close();
      action.onClick?.();
    });
    footer.append(button);
  }
  panel.append(footer);
  overlay.append(panel);

  if (options.dismissible !== false) {
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) {
        close();
      }
    });
  }

  document.body.append(overlay);
  return handle;
}

export function confirmDialog(title: string, body: string, onConfirm: () => void, confirmLabel = '确认'): void {
  openModal({
    title,
    body,
    actions: [
      { label: '取消', kind: 'ghost' },
      { label: confirmLabel, kind: 'primary', onClick: onConfirm },
    ],
  });
}

export function alertDialog(title: string, body: string): void {
  openModal({
    title,
    body,
    actions: [{ label: '知道了', kind: 'primary' }],
  });
}
