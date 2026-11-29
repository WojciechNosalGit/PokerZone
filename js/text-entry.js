'use strict';

const pokerTextEntry = (() => {
  const { phone } = pokerLayout;
  const dialog = document.querySelector('#mobile-text-editor');
  const row = dialog.querySelector('.mobile-text-row');
  const label = dialog.querySelector('#mobile-text-label');
  const modes = new Map([...document.querySelectorAll('[data-mobile-editor]')]
    .map(field => [field, field.getAttribute('inputmode')]));
  const viewport = window.visualViewport;
  let source;
  let editor;

  function position() {
    if (!source) return;
    const { offsetLeft = 0, offsetTop = 0, width = innerWidth, height = innerHeight } = viewport ?? {};
    dialog.style.setProperty('--text-viewport-top', `${offsetTop}px`);
    dialog.style.setProperty('--text-viewport-center', `${offsetLeft + width / 2}px`);
    dialog.style.setProperty('--text-viewport-width', `${width}px`);
    dialog.style.setProperty('--text-viewport-height', `${height}px`);
    dialog.toggleAttribute('data-compact', height < 86);
  }

  function closeEditor() {
    if (dialog.open) dialog.close();
  }

  function edit(field) {
    if (!phone.matches) {
      field.focus();
      return;
    }
    if (source || field.disabled || field.readOnly) return;

    source = field;
    editor = document.createElement(field.localName);
    for (const name of ['maxlength', 'placeholder', 'autocomplete', 'autocapitalize', 'spellcheck', 'rows']) {
      if (field.hasAttribute(name)) editor.setAttribute(name, field.getAttribute(name));
    }
    if (modes.get(field)) editor.inputMode = modes.get(field);
    editor.id = 'mobile-text-input';
    editor.value = field.value;
    editor.enterKeyHint = 'done';
    editor.autofocus = true;
    label.textContent = field.labels[0].textContent;
    row.prepend(editor);
    field.closest('dialog').addEventListener('close', closeEditor, { once: true });

    position();
    dialog.showModal();
    editor.focus({ preventScroll: true });
  }

  function clickedField(target) {
    const field = target.closest('label')?.control ?? target;
    return phone.matches && modes.has(field) ? field : null;
  }

  document.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0 && clickedField(event.target)) event.preventDefault();
  });
  document.addEventListener('click', event => {
    const field = clickedField(event.target);
    if (!field) return;
    event.preventDefault();
    edit(field);
  });
  document.addEventListener('invalid', event => {
    if (!phone.matches || !modes.has(event.target)) return;
    event.preventDefault();
    edit(event.target);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !phone.matches || !modes.has(event.target)) return;
    event.preventDefault();
    edit(event.target);
  });

  dialog.addEventListener('input', () => {
    if (!source || source.value === editor.value) return;
    source.value = editor.value;
    source.dispatchEvent(new Event('input', { bubbles: true }));
  });
  dialog.addEventListener('close', () => {
    if (!source) return;
    source.closest('dialog').removeEventListener('close', closeEditor);
    editor.remove();
    editor = source = null;
  });

  function syncInputModes() {
    for (const [field, mode] of modes) {
      if (phone.matches) field.inputMode = 'none';
      else if (mode === null) field.removeAttribute('inputmode');
      else field.inputMode = mode;
    }
    if (!phone.matches) closeEditor();
  }

  viewport?.addEventListener('resize', position);
  viewport?.addEventListener('scroll', position);
  window.addEventListener('resize', position);
  phone.addEventListener('change', syncInputModes);
  syncInputModes();

  return { edit };
})();
