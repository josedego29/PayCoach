"use client";

import { useRef, useState } from "react";
import { DemoSheet } from "./DemoSheet";

/** Píldora "Demo" con punto ámbar (44 px). Al tocarla abre la hoja del modo Demo. Sin props. */
export function DemoPill() {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border-[1.5px] border-line2 px-4 text-sm font-semibold text-muted"
      >
        <span className="h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
        Demo
      </button>
      {open && (
        <DemoSheet
          onClose={() => {
            setOpen(false);
            btn.current?.focus();
          }}
        />
      )}
    </>
  );
}
