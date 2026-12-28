"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

const WIDTH = 240;
const EDGE = 8;

type Place = { left: number; top: number; above: boolean };

/**
 * A small "i" that explains the thing beside it: on hover, on keyboard focus,
 * and on a tap. The words float over the page instead of sitting beside the
 * icon like `Tooltip`'s, because tiles and scrolling tables cut off anything
 * that reaches past their own edge.
 *
 * `svg` draws it inside a chart, at `x`, `y`.
 */
export function InfoTip({ text, className, svg }: { text: string; className?: string; svg?: { x: number; y: number } }) {
  const id = useId();
  const ref = useRef<Element | null>(null);
  const setRef = useCallback((el: Element | null) => {
    ref.current = el;
  }, []);
  const [place, setPlace] = useState<Place | null>(null);
  const open = place !== null;

  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - WIDTH / 2), Math.max(EDGE, window.innerWidth - WIDTH - EDGE));
    const above = r.top > 140;
    setPlace({ left, top: above ? r.top - 6 : r.bottom + 6, above });
  };
  const hide = () => setPlace(null);

  // It is placed once, so it goes away when the page moves under it.
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.type === "pointerdown" && ref.current?.contains(e.target as Node))) setPlace(null);
    };
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", away);
    window.addEventListener("keydown", away);
    window.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", away);
      window.removeEventListener("keydown", away);
      window.removeEventListener("pointerdown", away);
    };
  }, [open]);

  const on = {
    onPointerEnter: show,
    // A finger "leaves" as soon as it lifts; a tap stays until the next one.
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType !== "touch") hide();
    },
    onFocus: show,
    onBlur: hide,
    onClick: show,
    "aria-label": "How this is estimated",
    "aria-describedby": open ? id : undefined,
  };

  return (
    <>
      {svg ? (
        <g ref={setRef} role="button" tabIndex={0} className="cursor-help text-text-muted outline-none hover:text-text-primary focus-visible:text-text-primary" {...on}>
          <rect x={svg.x - 4} y={svg.y - 4} width={20} height={20} fill="transparent" />
          <g transform={`translate(${svg.x} ${svg.y})`}>
            <Info size={12} />
          </g>
        </g>
      ) : (
        <button
          ref={setRef}
          type="button"
          className={cn("relative inline-flex cursor-help align-[-2px] text-text-muted transition-colors after:absolute after:-inset-2 hover:text-text-primary focus-visible:text-text-primary", className)}
          {...on}
        >
          <Info className="size-3" />
        </button>
      )}
      {place &&
        createPortal(
          <div
            id={id}
            role="tooltip"
            style={{ left: place.left, top: place.top, width: WIDTH }}
            className={cn("glass-overlay pointer-events-none fixed z-50 rounded-nested border border-border px-3 py-2 text-left text-xs leading-relaxed font-normal text-text-primary", place.above && "-translate-y-full")}
          >
            {text}
          </div>,
          document.body,
        )}
    </>
  );
}
