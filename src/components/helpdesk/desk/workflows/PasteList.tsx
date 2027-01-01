"use client";

// Steps from a list (1.42.0): a box to paste or type into, and what will
// come of it said underneath before anything is added. The reader is
// ./paste-list; the same one runs when a list is pasted into a step's name.

import { useId, useMemo, useState } from "react";
import { X } from "lucide-react";
import { Button, iconButtonClass } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { Field, Textarea } from "@/components/form";
import { useBuilder } from "./builder-context";
import { parseList, type Pasted } from "./paste-list";

export function PasteList({ onClose, onAdd }: { onClose: () => void; onAdd: (p: Pasted) => void }) {
  const b = useBuilder();
  const id = useId();
  const [text, setText] = useState("");
  const pasted = useMemo(() => parseList(text, { form: b.form, teams: b.teams, people: b.people }), [text, b.form, b.teams, b.people]);
  const named = pasted.stages.filter((s) => s.title).length;
  const lines = pasted.stages.flatMap((s) => s.lines);
  const who = lines.filter((l) => l.who).length;
  const when = lines.filter((l) => l.due).length;
  const steps = `${pasted.steps} ${pasted.steps === 1 ? "step" : "steps"}`;
  return (
    <Modal open onClose={onClose} labelledBy={id} className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200 bg-surface shadow-modal">
      <div className="flex items-start justify-between gap-3 px-5 pt-5">
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold text-slate-900">
            Paste a list
          </h2>
          <p className="mt-1 text-sm text-slate-500">One step on each line, from a note, an email or a spreadsheet.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" data-tt="Close" className={iconButtonClass("quiet", "sm")}>
          <X aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <Field label="Steps" help="Add who and when after a | or in the next column: Order the laptop | IT Support | 7 days before. A line that ends with a colon starts a stage. A + in front starts a step at the same time as the one above.">
          <Textarea
            data-autofocus
            className="h-56 font-mono text-sm"
            value={text}
            placeholder={"Before they start:\nOrder the laptop | IT Support | 7 days before\n+ Building badge | Facilities | 3 days before\nThe first day:\nFirst-day welcome | HR | same day"}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>
        <p className="mt-2 min-h-5 text-sm text-slate-600" role="status">
          {pasted.steps > 0 &&
            `${steps}${named ? ` in ${named} ${named === 1 ? "stage" : "stages"}` : ""}. ${who ? `${who} with somebody to do ${who === 1 ? "it" : "them"}` : "Nobody named yet"}${when ? `, ${when} with a day` : ""}.`}
        </p>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-4">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!pasted.steps} onClick={() => onAdd(pasted)}>
          {pasted.steps ? `Add ${steps}` : "Add steps"}
        </Button>
      </div>
    </Modal>
  );
}
