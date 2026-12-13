import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';

const NON_KEYBOARD_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

function isKeyboardEditableElement(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el.tagName === 'TEXTAREA') {
    return !(el as HTMLTextAreaElement).disabled && !(el as HTMLTextAreaElement).readOnly;
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement;
    if (input.disabled || input.readOnly) return false;
    return !NON_KEYBOARD_INPUT_TYPES.has((input.type || 'text').toLowerCase());
  }
  return false;
}

export interface ViewportKeyboardState {
  isKeyboardOpen: boolean;
  isMobileViewport: boolean;
}

/**
 * Tracks whether the virtual soft keyboard is open and keeps `--app-vh` synced
 * to the visual viewport height so full-height chat layouts resize cleanly
 * above the Android keyboard without pushing fixed navigation bars upward.
 */
export function useKeyboardOpen(): ViewportKeyboardState {
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  const viewportShrunkRef = useRef(false);
  const pendingFocusRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mobileMql = window.matchMedia('(max-width: 767px)');
    const onMobileChange = (e: MediaQueryListEvent) => {
      setIsMobileViewport(e.matches);
    };
    setIsMobileViewport(mobileMql.matches);
    mobileMql.addEventListener('change', onMobileChange);

    const getViewportSize = () => {
      const vv = window.visualViewport;
      const scale = vv?.scale ?? 1;
      const useVisual = Boolean(vv && Math.abs(scale - 1) < 0.05);
      return {
        width: useVisual && vv ? vv.width : window.innerWidth,
        height: useVisual && vv ? vv.height : window.innerHeight,
      };
    };

    let { width: lastWidth, height: baselineHeight } = getViewportSize();
    let focusGraceTimer: number | null = null;
    let blurTimer: number | null = null;

    const clearFocusGrace = () => {
      if (focusGraceTimer !== null) {
        window.clearTimeout(focusGraceTimer);
        focusGraceTimer = null;
      }
    };

    const syncViewport = () => {
      const { width: w, height: h } = getViewportSize();
      if (h > 0) {
        document.documentElement.style.setProperty('--app-vh', `${Math.round(h)}px`);
      }

      if (Math.abs(w - lastWidth) > 40) {
        lastWidth = w;
        baselineHeight = h;
      } else if (h > baselineHeight) {
        baselineHeight = h;
      }

      const nextShrunk = baselineHeight - h > 110;
      const prevShrunk = viewportShrunkRef.current;
      viewportShrunkRef.current = nextShrunk;

      if (prevShrunk && !nextShrunk) {
        pendingFocusRef.current = false;
        clearFocusGrace();
      } else if (nextShrunk) {
        clearFocusGrace();
      }

      setIsKeyboardOpen(nextShrunk || pendingFocusRef.current);
    };

    syncViewport();

    const onFocusIn = (e: FocusEvent) => {
      if (!isKeyboardEditableElement(e.target as Element | null)) return;
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
        blurTimer = null;
      }

      const touchOrMobile =
        Capacitor.isNativePlatform() ||
        window.matchMedia('(pointer: coarse)').matches ||
        window.innerWidth < 768;
      if (!touchOrMobile) return;

      pendingFocusRef.current = true;
      setIsKeyboardOpen(true);

      clearFocusGrace();
      focusGraceTimer = window.setTimeout(() => {
        focusGraceTimer = null;
        if (!viewportShrunkRef.current) {
          pendingFocusRef.current = false;
          setIsKeyboardOpen(false);
        }
      }, 750);
    };

    const onFocusOut = () => {
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      blurTimer = window.setTimeout(() => {
        blurTimer = null;
        if (!isKeyboardEditableElement(document.activeElement)) {
          pendingFocusRef.current = false;
          clearFocusGrace();
          setIsKeyboardOpen(viewportShrunkRef.current);
        }
      }, 60);
    };

    const vv = window.visualViewport;
    vv?.addEventListener('resize', syncViewport);
    window.addEventListener('resize', syncViewport);
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);

    return () => {
      mobileMql.removeEventListener('change', onMobileChange);
      vv?.removeEventListener('resize', syncViewport);
      window.removeEventListener('resize', syncViewport);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      clearFocusGrace();
      if (blurTimer !== null) {
        window.clearTimeout(blurTimer);
      }
      document.documentElement.style.removeProperty('--app-vh');
    };
  }, []);

  return { isKeyboardOpen, isMobileViewport };
}
