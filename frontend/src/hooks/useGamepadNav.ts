/**
 * Gamepad / D-Pad navigation for the Deck OLED touchscreen-less experience.
 * Uses the browser Gamepad API: D-Pad or left stick moves focus between
 * elements marked [data-nav], A (button 0) activates, B (button 1) escapes.
 */
import { useEffect, useRef } from 'react';

const FOCUSABLE = '[data-nav], button, input, select, textarea, a[href]';

export function useGamepadNav(enabled = true) {
  const raf = useRef<number>(0);
  const prevButtons = useRef<boolean[]>([]);
  const lastMove = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    const focusables = () =>
      Array.from(document.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null && !el.hasAttribute('disabled'),
      );

    const moveFocus = (dir: 'up' | 'down' | 'left' | 'right') => {
      const els = focusables();
      if (!els.length) return;
      const cur = document.activeElement as HTMLElement | null;
      const curIdx = cur ? els.indexOf(cur) : -1;
      if (curIdx === -1) {
        els[0].focus();
        els[0].classList.add('nav-focus');
        return;
      }
      const curRect = els[curIdx].getBoundingClientRect();
      const cx = curRect.left + curRect.width / 2;
      const cy = curRect.top + curRect.height / 2;
      let best: HTMLElement | null = null;
      let bestScore = Infinity;
      els.forEach((el, i) => {
        if (i === curIdx) return;
        const r = el.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const dx = x - cx;
        const dy = y - cy;
        // primary axis must dominate
        const along = dir === 'left' || dir === 'right' ? Math.abs(dx) : Math.abs(dy);
        const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
        if (along < 8 || across > along * 1.6) return;
        const score = along + across * 2;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      });
      if (best) {
        els[curIdx].classList.remove('nav-focus');
        (best as HTMLElement).focus();
        (best as HTMLElement).classList.add('nav-focus');
      }
    };

    const tick = () => {
      const pads = navigator.getGamepads?.() ?? [];
      const pad = Array.from(pads).find((p) => p && p.connected);
      if (pad) {
        const now = performance.now();
        const pressed = pad.buttons.map((b) => b.pressed);
        const dpad = {
          up: pressed[12], down: pressed[13], left: pressed[14], right: pressed[15],
        };
        const ax = pad.axes[0] ?? 0;
        const ay = pad.axes[1] ?? 0;
        if (now - lastMove.current > 180) {
          if (dpad.up || ay < -0.6) { moveFocus('up'); lastMove.current = now; }
          else if (dpad.down || ay > 0.6) { moveFocus('down'); lastMove.current = now; }
          else if (dpad.left || ax < -0.6) { moveFocus('left'); lastMove.current = now; }
          else if (dpad.right || ax > 0.6) { moveFocus('right'); lastMove.current = now; }
        }
        // A = activate, B = escape (blur focus / close modal)
        if (pressed[0] && !prevButtons.current[0]) {
          (document.activeElement as HTMLElement | null)?.click();
        }
        if (pressed[1] && !prevButtons.current[1]) {
          const modal = document.querySelector<HTMLElement>('[data-modal-open="true"]');
          if (modal) {
            modal.dispatchEvent(new CustomEvent('nav-escape', { bubbles: true }));
          } else {
            const el = document.activeElement as HTMLElement | null;
            if (el && el !== document.body) el.blur();
          }
        }
        prevButtons.current = pressed;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [enabled]);
}
