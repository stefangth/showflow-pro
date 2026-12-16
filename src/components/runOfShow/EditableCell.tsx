import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  /** May return a promise; a rejection puts the displayed value back to the prop. */
  onCommit: (next: string) => void | Promise<unknown>;
  maxLength: number;
  /** Returns an i18n key in the runOfShow namespace to block the commit, or null when valid. */
  validate?: (next: string) => string | null;
  /** Canonical form of a text. Equal canonical forms are "unchanged" and the canonical form is what stays displayed. */
  normalize?: (text: string) => string;
  ariaLabel: string;
  multiline?: boolean;
  className?: string;
  /** Extra classes for the resting (not editing) state only, e.g. a dimmed length. */
  displayClassName?: string;
  /** Grid position, read by the grid's keyboard handler. */
  pos?: { row: number; col: number };
};

const FIELD_CLASS =
  "w-full rounded-field border border-border bg-background px-2 py-1.5 text-control text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Click or Enter to edit; Enter (Shift+Enter in multiline) or blur commits when the text
 * changed; Escape cancels. While editing it ignores new `value` props, so a refetch from
 * another editor never overwrites what is being typed.
 */
export function EditableCell({
  value,
  onCommit,
  maxLength,
  validate,
  normalize,
  ariaLabel,
  multiline = false,
  className,
  displayClassName,
  pos,
}: Props) {
  const { t } = useTranslation("runOfShow");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  // The committed text stays on screen until the new prop arrives or the commit fails.
  const [committed, setCommitted] = useState<string | null>(null);
  const cancelled = useRef(false);
  const posAttrs = pos
    ? { "data-cell-row": pos.row, "data-cell-col": pos.col }
    : {};

  // A new prop value replaces the shown commit (adjusting state while rendering).
  const [seenValue, setSeenValue] = useState(value);
  if (value !== seenValue) {
    setSeenValue(value);
    setCommitted(null);
  }

  const shownValue = committed ?? value;
  const canon = (text: string) => (normalize ? normalize(text) : text);

  const start = () => {
    cancelled.current = false;
    setDraft(shownValue);
    setErrorKey(null);
    setEditing(true);
  };

  const finish = () => {
    setEditing(false);
    setErrorKey(null);
  };

  const commit = (fromBlur = false) => {
    const problem = validate ? validate(draft) : null;
    if (problem) {
      // Enter keeps the inline error while focused; leaving the cell reverts the draft.
      if (fromBlur) finish();
      else setErrorKey(problem);
      return;
    }
    const next = canon(draft);
    if (next === canon(shownValue)) {
      finish();
      return;
    }
    setCommitted(next);
    finish();
    Promise.resolve(onCommit(draft)).catch(() => setCommitted(null));
  };

  if (!editing) {
    const shown = shownValue;
    return (
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={start}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "F2") {
            e.preventDefault();
            start();
          }
        }}
        className={cn(
          "block min-h-8 w-full rounded-field px-2 py-1.5 text-left text-control hover:bg-hover-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          multiline && "whitespace-pre-wrap",
          className,
          displayClassName,
        )}
        {...posAttrs}
      >
        {shown}
      </button>
    );
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      cancelled.current = true;
      finish();
    } else if (e.key === "Enter" && !(multiline && e.shiftKey)) {
      e.preventDefault();
      commit();
    }
  };
  const common = {
    autoFocus: true,
    "aria-label": ariaLabel,
    "aria-invalid": errorKey !== null,
    maxLength,
    value: draft,
    onKeyDown,
    onBlur: () => {
      if (!cancelled.current) commit(true);
    },
    className: cn(FIELD_CLASS, className),
    ...posAttrs,
  };

  return (
    <div className="w-full">
      {multiline ? (
        <textarea
          rows={2}
          {...common}
          onChange={(e) => {
            setDraft(e.target.value);
            setErrorKey(null);
          }}
        />
      ) : (
        <input
          type="text"
          {...common}
          onChange={(e) => {
            setDraft(e.target.value);
            setErrorKey(null);
          }}
        />
      )}
      {errorKey && (
        <p role="alert" className="m-0 pt-1 text-caption text-destructive">
          {t(errorKey as never)}
        </p>
      )}
    </div>
  );
}
