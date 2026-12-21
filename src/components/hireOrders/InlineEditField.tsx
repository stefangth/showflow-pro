import { useId, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Props {
  /** The field's name ("Venue"): the input's label and part of the button's name. */
  label: string;
  /** What the input starts with. */
  value: string;
  /** What shows when not editing (formatted value or "Not set"). */
  display: ReactNode;
  type?: "text" | "email" | "date" | "number";
  /** Number fields only: "1" for whole numbers (minutes), "0.01" for money. */
  step?: string;
  editable: boolean;
  editing: boolean;
  saving: boolean;
  onStartEdit: () => void;
  onCancel: () => void;
  /** Rejects to keep the field open (the caller already told the person why). */
  onSave: (raw: string) => Promise<void>;
  /** Right-align the value (facts rows). */
  alignEnd?: boolean;
  /** Shown under the value, e.g. the order and date mismatch line. */
  note?: ReactNode;
  className?: string;
}

/** One hire order value that turns into an input with Save and Cancel when clicked.
 *  Read-only (plain text) when `editable` is false. */
export function InlineEditField({
  label, value, display, type = "text", step, editable, editing, saving,
  onStartEdit, onCancel, onSave, alignEnd = false, note, className,
}: Props) {
  const { t } = useTranslation("hireOrdersPages");
  if (editing) {
    return (
      <Editor label={label} initial={value} type={type} step={step} saving={saving}
        onCancel={onCancel} onSave={onSave} className={className} />
    );
  }
  return (
    <div className={cn(alignEnd && "text-right", className)}>
      {editable ? (
        <button
          type="button"
          onClick={onStartEdit}
          className={cn(
            "group -mx-1 inline-flex max-w-full items-center gap-1.5 rounded-chip px-1 text-left hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            alignEnd && "flex-row-reverse text-right",
          )}
        >
          <span className="min-w-0 break-words">{display}</span>
          <Pencil aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
          <span className="sr-only">{t("inlineEdit.editField", { label })}</span>
        </button>
      ) : (
        <span className="break-words">{display}</span>
      )}
      {note}
    </div>
  );
}

function Editor({ label, initial, type, step, saving, onCancel, onSave, className }: {
  label: string; initial: string; type: NonNullable<Props["type"]>; step?: string; saving: boolean;
  onCancel: () => void; onSave: (raw: string) => Promise<void>; className?: string;
}) {
  const { t } = useTranslation("hireOrdersPages");
  const [draft, setDraft] = useState(initial);
  const id = useId();
  const submit = () => { onSave(draft).catch(() => { /* stays open; the save hook toasts */ }); };
  return (
    <form
      className={cn("w-full space-y-2", className)}
      onSubmit={(e) => { e.preventDefault(); submit(); }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <Input
        id={id}
        type={type}
        step={type === "number" ? (step ?? "any") : undefined}
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); onCancel(); } }}
        className="h-8 text-control"
      />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={saving}>{t("inlineEdit.cancel")}</Button>
        <Button type="submit" size="sm" disabled={saving}>{t("inlineEdit.save")}</Button>
      </div>
    </form>
  );
}
