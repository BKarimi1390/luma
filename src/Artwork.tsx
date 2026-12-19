import { useLayoutEffect, useRef, type PointerEvent } from "react";
import { gsap } from "gsap";

const reduced = () =>
  document.documentElement.dataset.motion === "reduced" ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;

// Animate the sleeve, never the hit target or its layout.
export function useSleeve(
  id: string,
  step: (n: number) => void,
  active = true,
) {
  const ref = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppress = useRef(false);
  const direction = useRef(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      if (reduced()) return;
      gsap.fromTo(
        el,
        { x: direction.current * 12, opacity: 0.55 },
        {
          x: 0,
          opacity: 1,
          ease: "power3.out",
          duration: 0.29,
          clearProps: "transform,opacity",
        },
      );
    });
    return () => {
      gesture.current = null;
      mm.revert();
      gsap.killTweensOf(el);
    };
  }, [id, active]);
  function end(e: PointerEvent<HTMLElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    const el = ref.current;
    if (el && !reduced())
      gsap.to(el, {
        x: 0,
        duration: 0.19,
        ease: "power3.out",
        overwrite: true,
        clearProps: "transform,opacity",
      });
    if (cancel) return;
    if (Math.hypot(dx, dy) > 9) suppress.current = true;
    if (Math.abs(dx) >= 46 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      direction.current = dx < 0 ? 1 : -1;
      step(direction.current);
    }
  }
  return {
    ref,
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (!e.isPrimary || e.button !== 0) return;
        suppress.current = false;
        gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const g = gesture.current;
        if (!g || e.pointerId !== g.id || !ref.current) return;
        const dx = e.clientX - g.x;
        if (
          Math.abs(dx) < 9 ||
          Math.abs(dx) < Math.abs(e.clientY - g.y) ||
          reduced()
        )
          return;
        gsap.set(ref.current, {
          x: Math.tanh(dx / 110) * 24,
          opacity: 1,
          overwrite: true,
        });
      },
      onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
      onLostPointerCapture: (e: PointerEvent<HTMLElement>) => end(e, true),
      onPointerUp: (e: PointerEvent<HTMLElement>) => end(e),
      onClickCapture(e: React.MouseEvent<HTMLElement>) {
        if (e.detail && suppress.current) {
          e.preventDefault();
          e.stopPropagation();
        }
        suppress.current = false;
      },
    },
  };
}
