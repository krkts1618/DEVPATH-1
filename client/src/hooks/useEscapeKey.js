import { useEffect, useRef } from 'react';

// Global modal/drawer stack so Escape closes only the topmost active layer
const escapeStack = [];
let nextTokenId = 1;

function isEditableElement(el) {
  if (!el) return false;
  const tag = el.tagName;
  return (
    tag === 'TEXTAREA' ||
    tag === 'INPUT' ||
    tag === 'SELECT' ||
    el.isContentEditable === true
  );
}

/**
 * Reusable Escape-key handler for modals, drawers, and overlays.
 * - Closes only the topmost open modal registered via this hook.
 * - Ignores IME composition events and protects active non-empty textareas
 *   by blurring on first Escape so pressing Escape again closes cleanly.
 * - Restores focus back to the element that triggered the modal on close.
 */
export function useEscapeKey(isOpen, onClose, options = {}) {
  const { enabled = true, closeInTextarea = false, restoreFocus = true } = options;
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef(null);

  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || !enabled || typeof window === 'undefined') return undefined;

    if (restoreFocus && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }

    const token = nextTokenId;
    nextTokenId += 1;
    escapeStack.push(token);

    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (e.isComposing || e.defaultPrevented) return;
      if (escapeStack[escapeStack.length - 1] !== token) return;

      const active = document.activeElement;

      // Let native <select> popups dismiss cleanly before closing modal
      if (active instanceof HTMLSelectElement) {
        e.preventDefault();
        active.blur();
        return;
      }

      // Protect non-empty multi-line textareas from accidental dismissal while typing
      if (
        !closeInTextarea &&
        active instanceof HTMLTextAreaElement &&
        active.value &&
        active.value.trim().length > 0
      ) {
        e.preventDefault();
        active.blur();
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current?.();
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      const idx = escapeStack.lastIndexOf(token);
      if (idx !== -1) {
        escapeStack.splice(idx, 1);
      }

      if (
        restoreFocus &&
        previousFocusRef.current &&
        typeof previousFocusRef.current.focus === 'function' &&
        document.contains(previousFocusRef.current) &&
        !isEditableElement(document.activeElement)
      ) {
        const targetEl = previousFocusRef.current;
        requestAnimationFrame(() => {
          targetEl.focus?.({ preventScroll: true });
        });
      }
    };
  }, [isOpen, enabled, closeInTextarea, restoreFocus]);
}

export default useEscapeKey;
