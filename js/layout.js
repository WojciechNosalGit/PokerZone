'use strict';

const pokerLayout = (() => {
  const phone = matchMedia('(pointer: coarse) and (max-width: 560px), (pointer: coarse) and (max-height: 560px)');
  const sideways = matchMedia('(pointer: coarse) and (max-width: 560px) and (orientation: portrait)');
  const standalone = matchMedia('(display-mode: standalone)');

  function viewport() {
    const { clientWidth, clientHeight } = document.documentElement;
    return sideways.matches ? { width: clientHeight, height: clientWidth } : { width: clientWidth, height: clientHeight };
  }

  function bounds(element) {
    const rect = element.getBoundingClientRect();
    if (!sideways.matches) return rect;
    const width = document.documentElement.clientWidth;
    return { left: rect.top, top: width - rect.right, right: rect.bottom, bottom: width - rect.left,
      width: rect.height, height: rect.width };
  }

  function screenPoint(x, y) {
    return sideways.matches ? { x: document.documentElement.clientWidth - y, y: x } : { x, y };
  }

  function isPhoneFullscreen() {
    return phone.matches && Boolean(document.fullscreenElement);
  }

  function isStandalone() {
    return standalone.matches || navigator.standalone === true;
  }

  async function setFullscreen(enabled) {
    if (isStandalone() || !phone.matches || !document.fullscreenEnabled || enabled === Boolean(document.fullscreenElement)) return;
    try {
      if (enabled) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      else await document.exitFullscreen();
    } catch {
      // Play continues in the current view if the browser declines.
    }
  }

  function bindFullscreenToggle(button) {
    const label = button.querySelector('.fullscreen-label');
    function update() {
      const active = Boolean(document.fullscreenElement);
      const action = active ? 'Wyłącz pełny ekran' : 'Włącz pełny ekran';
      button.hidden = isStandalone() || !phone.matches || !document.fullscreenEnabled;
      button.setAttribute('aria-label', action);
      button.dataset.tooltip = action;
      label.textContent = active ? 'Zwykły widok' : 'Pełny ekran';
    }
    button.addEventListener('click', () => { void setFullscreen(!document.fullscreenElement); });
    document.addEventListener('fullscreenchange', update);
    phone.addEventListener('change', update);
    standalone.addEventListener('change', update);
    update();
  }

  function bindRangeDragging() {
    // Touch dragging on a rotated range must follow its on-screen axis.
    let drag;

    function move(event) {
      if (!sideways.matches || event.pointerId !== drag?.pointerId) return;
      const { slider, vertical, reversed, thumbSize } = drag;
      const rect = slider.getBoundingClientRect();
      const length = vertical ? rect.width : rect.height;
      const distance = vertical ? rect.right - event.clientX : event.clientY - rect.top;
      const progress = Math.max(0, Math.min(1, (distance - thumbSize / 2) / Math.max(1, length - thumbSize)));
      const min = Number(slider.min);
      const max = Number(slider.max);
      const previous = slider.value;
      slider.valueAsNumber = min + (max - min) * (reversed ? 1 - progress : progress);
      if (slider.value !== previous) slider.dispatchEvent(new Event('input', { bubbles: true }));
    }

    document.addEventListener('pointerdown', event => {
      if (!sideways.matches || !event.isPrimary || event.button !== 0) return;
      const slider = event.target.closest('.raise-stepper input[type="range"]:enabled');
      if (!slider) return;
      event.preventDefault();
      slider.focus({ preventScroll: true });
      slider.setPointerCapture(event.pointerId);
      const style = getComputedStyle(slider);
      drag = {
        slider, pointerId: event.pointerId, initialValue: slider.value,
        vertical: style.writingMode.startsWith('vertical'), reversed: style.direction === 'rtl',
        thumbSize: parseFloat(style.getPropertyValue('--range-thumb-size')) || 0
      };
      move(event);
    });
    document.addEventListener('pointermove', move);
    document.addEventListener('lostpointercapture', event => {
      if (event.pointerId !== drag?.pointerId) return;
      const { slider, initialValue } = drag;
      drag = undefined;
      if (slider.value !== initialValue) slider.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  return { phone, viewport, bounds, screenPoint, isPhoneFullscreen, isStandalone, setFullscreen, bindFullscreenToggle, bindRangeDragging };
})();
