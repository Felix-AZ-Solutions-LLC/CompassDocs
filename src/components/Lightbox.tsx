"use client";

// Full-screen zoom viewer for images and rendered diagrams. Real zoom, not
// just fit-to-screen: scroll wheel / +− buttons / double-click to zoom
// (0.25×–8×), drag to pan, Esc or backdrop click to close. Escape, the
// scroll lock, the inert background and focus return come from <Modal>;
// the +/−/0 zoom keys are handled here, and with
// `steps` (1.29.8, several pictures) the arrow keys.

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw, X } from "lucide-react";
import { Modal } from "./Modal";

const MIN_SCALE = 0.25;
const MAX_SCALE = 8;
/** A control of the bar; what `actions` adds uses it too. */
export const LIGHTBOX_CONTROL = "rounded-full p-2 text-slate-200 hover:bg-white/10";

export function Lightbox({
  open,
  onClose,
  label,
  steps,
  actions,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  /** Several pictures (1.29.8): which one this is, and Previous / Next (the arrow keys too). `name` shows on top. */
  steps?: { at: number; of: number; name: string; go: (at: number) => void };
  /** More controls in the bar, before Close (Download, Open in a new tab). */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const moved = useRef(false);

  const reset = useCallback(() => {
    setScale(1);
    setTx(0);
    setTy(0);
  }, []);

  const at = steps?.at;
  const step = useRef<(by: number) => void>(() => {});
  step.current = (by) => steps && steps.of > 1 && steps.go((steps.at + by + steps.of) % steps.of);

  // Another picture opens at its own size.
  useEffect(reset, [at, reset]);

  useEffect(() => {
    if (!open) return;
    reset();
    // Zoom keys only — Escape belongs to the overlay stack (via <Modal>).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "+" || e.key === "=") setScale((s) => Math.min(MAX_SCALE, s * 1.25));
      if (e.key === "-") setScale((s) => Math.max(MIN_SCALE, s / 1.25));
      if (e.key === "0") reset();
      if (e.key === "ArrowLeft") step.current(-1);
      if (e.key === "ArrowRight") step.current(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, reset]);

  if (!open) return null;

  const zoomBy = (factor: number) =>
    setScale((s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor)));

  return (
    <Modal open={open} onClose={onClose} label={label} layout="fill" closeOnBackdrop={false} className="overflow-hidden">
      <div
        className="relative h-full w-full"
        onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
        onPointerDown={(e) => {
          moved.current = false;
          drag.current = { x: e.clientX, y: e.clientY, tx, ty };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const dx = e.clientX - drag.current.x;
          const dy = e.clientY - drag.current.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved.current = true;
          setTx(drag.current.tx + dx);
          setTy(drag.current.ty + dy);
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onClick={() => {
          // A plain click (no drag) on the backdrop closes; a pan doesn't.
          if (!moved.current) onClose();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setScale((s) => (s > 1.5 ? 1 : 2.5));
          if (scale > 1.5) {
            setTx(0);
            setTy(0);
          }
        }}
      >
        <div
          className="flex h-full w-full items-center justify-center"
          style={{
            transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
            transformOrigin: "center center",
            cursor: drag.current ? "grabbing" : "grab",
            transition: drag.current ? "none" : "transform 120ms ease-out",
          }}
          onClick={(e) => {
            // Clicking the content itself shouldn't close — only the backdrop.
            if (!moved.current) e.stopPropagation();
          }}
        >
          {children}
        </div>

        {/* Controls — stopPropagation so they don't close or pan the viewer. */}
        <div
          className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-dark-panel-raised/90 px-2 py-1.5 shadow-float ring-1 ring-white/10"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {steps && steps.of > 1 && (
            <>
              <button onClick={() => step.current(-1)} data-tt="Previous (←)" aria-label="Previous picture" className={LIGHTBOX_CONTROL}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <button onClick={() => step.current(1)} data-tt="Next (→)" aria-label="Next picture" className={LIGHTBOX_CONTROL}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
              <span className="mx-1 h-5 w-px bg-white/20" aria-hidden />
            </>
          )}
          <button
            onClick={() => zoomBy(1 / 1.25)}
            data-tt="Zoom out (−)"
            aria-label="Zoom out"
            className={LIGHTBOX_CONTROL}
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-12 select-none text-center text-xs font-medium tabular-nums text-slate-200">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => zoomBy(1.25)}
            data-tt="Zoom in (+)"
            aria-label="Zoom in"
            className={LIGHTBOX_CONTROL}
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={reset}
            data-tt="Reset (0)"
            aria-label="Reset zoom"
            className={LIGHTBOX_CONTROL}
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          {actions}
          <button
            onClick={onClose}
            data-autofocus
            data-tt="Close (Esc)"
            aria-label="Close"
            className={LIGHTBOX_CONTROL}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {steps && (
          <p className="pointer-events-none absolute inset-x-4 top-4 select-none truncate text-center text-sm font-medium text-white/90" aria-live="polite">
            {steps.name}
            {steps.of > 1 && <span className="font-normal text-white/70"> · {steps.at + 1} of {steps.of}</span>}
          </p>
        )}
        <p className={`pointer-events-none absolute left-1/2 ${steps ? "top-11" : "top-4"} -translate-x-1/2 select-none text-xs text-white/50`}>
          Scroll to zoom · drag to pan · double-click to toggle · Esc to close
        </p>
      </div>
    </Modal>
  );
}
