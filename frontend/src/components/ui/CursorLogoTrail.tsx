import { useEffect, useRef } from 'react';

const CURSOR_OFFSET_X = 14;
const CURSOR_OFFSET_Y = 16;
const LERP_FACTOR = 0.22;
const STOP_THRESHOLD_PX = 0.2;
const VISIBLE_OPACITY = '0.16';

// Siluet logo Diskominfo yang mengikuti kursor secara halus tanpa re-render React.
export default function CursorLogoTrail() {
  const trailRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = trailRef.current;
    if (!el || typeof window === 'undefined' || !window.matchMedia) return;

    const coarseQuery = window.matchMedia('(pointer: coarse)');
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    let active = false;
    let visible = false;
    let rafId: number | null = null;
    let targetX = -100;
    let targetY = -100;
    let currentX = -100;
    let currentY = -100;

    function stopAnimation() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function hideTrail() {
      visible = false;
      stopAnimation();
      if (el) {
        el.style.opacity = '0';
      }
    }

    function tick() {
      rafId = null;
      if (!active || !visible || !el) return;

      const dx = targetX - currentX;
      const dy = targetY - currentY;

      if (Math.abs(dx) < STOP_THRESHOLD_PX && Math.abs(dy) < STOP_THRESHOLD_PX) {
        currentX = targetX;
        currentY = targetY;
        el.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
        return;
      }

      currentX += dx * LERP_FACTOR;
      currentY += dy * LERP_FACTOR;
      el.style.transform = `translate3d(${currentX.toFixed(1)}px, ${currentY.toFixed(1)}px, 0)`;
      rafId = window.requestAnimationFrame(tick);
    }

    function handlePointerMove(e: PointerEvent) {
      if (!active || e.pointerType === 'touch') return;

      const nextX = e.clientX + CURSOR_OFFSET_X;
      const nextY = e.clientY + CURSOR_OFFSET_Y;
      targetX = nextX;
      targetY = nextY;

      if (!visible && el) {
        currentX = nextX;
        currentY = nextY;
        visible = true;
        el.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
        el.style.opacity = VISIBLE_OPACITY;
        return;
      }

      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function handleMouseOut(e: MouseEvent) {
      if (!e.relatedTarget) {
        hideTrail();
      }
    }

    function attachListeners() {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      document.documentElement.addEventListener('pointerleave', hideTrail);
      window.addEventListener('mouseout', handleMouseOut);
      window.addEventListener('blur', hideTrail);
    }

    function detachListeners() {
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('pointerleave', hideTrail);
      window.removeEventListener('mouseout', handleMouseOut);
      window.removeEventListener('blur', hideTrail);
    }

    function syncPreference() {
      const shouldEnable = !coarseQuery.matches && !reducedMotionQuery.matches;
      if (shouldEnable === active) return;
      active = shouldEnable;
      if (active) {
        attachListeners();
      } else {
        detachListeners();
        hideTrail();
      }
    }

    syncPreference();
    coarseQuery.addEventListener('change', syncPreference);
    reducedMotionQuery.addEventListener('change', syncPreference);

    return () => {
      coarseQuery.removeEventListener('change', syncPreference);
      reducedMotionQuery.removeEventListener('change', syncPreference);
      detachListeners();
      stopAnimation();
    };
  }, []);

  return (
    <div
      ref={trailRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-50 select-none will-change-transform print:hidden"
      style={{
        opacity: 0,
        transform: 'translate3d(-100px, -100px, 0)',
        transition: 'opacity 160ms ease-out',
      }}
    >
      <img
        src="/logo-diskominfo.png"
        alt=""
        width={576}
        height={200}
        draggable={false}
        decoding="async"
        className="h-[22px] w-auto object-contain grayscale brightness-75 contrast-125"
      />
    </div>
  );
}
