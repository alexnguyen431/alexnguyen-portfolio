// Native <dialog> handles its own focus. Keep Tab inside custom modal panels.
document.addEventListener('keydown', event => {
  if (event.key !== 'Tab' || event.defaultPrevented || event.target.closest('dialog[open]')) return;
  const panel = event.target.closest('[role="dialog"][aria-modal="true"]');
  if (!panel) return;

  const controls = Array.from(panel.querySelectorAll(
    'a[href], button, input, select, textarea, video[controls], iframe, [tabindex]'
  )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') &&
    !el.closest('[inert], [hidden], [aria-hidden="true"]') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (!first) return;
  if (event.shiftKey && event.target === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && event.target === last) {
    event.preventDefault();
    first.focus();
  }
});
