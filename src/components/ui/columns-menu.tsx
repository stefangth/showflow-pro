import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Columns3 } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ColumnChoices, FitResult, ListColumn } from "@/lib/listColumns/fitColumns";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { CountChip } from "./count-chip";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { StatusPill } from "./status-pill";

export interface ColumnsMenuProps {
  columns: ListColumn[];
  fit: FitResult;
  choices: ColumnChoices;
  onChange: (id: string, on: boolean) => void;
  onReset: () => void;
  /** Something is saved for this list, stale ids included. Defaults to "any live choice". */
  canReset?: boolean;
}

/** The checkbox list both the toolbar button and the header chip open. */
function ColumnsList({ columns, fit, choices, onChange, onReset, canReset }: ColumnsMenuProps) {
  const { t } = useTranslation("common");
  const baseId = useId();
  const shown = new Set(fit.shown);
  const hiddenToFit = new Set(fit.hiddenToFit);
  const folded = new Set(fit.folded);
  const touched = canReset ?? Object.keys(choices).length > 0;

  return (
    <div className="flex flex-col gap-1">
      <p className="px-1 pb-1 text-control font-semibold text-foreground">{t("columns.menuTitle")}</p>
      <ul className="flex flex-col">
        {columns.map((column, index) => {
          const first = index === 0;
          const id = `${baseId}-${column.id}`;
          // A folded column still shows, as a line under another column: half ticked. Ticking
          // it gives it its own column again; ticking that off hides it.
          const isFolded = !first && folded.has(column.id);
          const checked = isFolded ? "indeterminate" : first || shown.has(column.id);
          return (
            <li
              key={column.id}
              data-testid={`column-row-${column.id}`}
              className="flex min-h-8 items-center justify-between gap-3 rounded-field px-1 hover:bg-hover-tint"
            >
              <label htmlFor={id} className={cn("flex flex-1 items-center gap-2 text-control", !first && "cursor-pointer")}>
                <Checkbox
                  id={id}
                  checked={checked}
                  disabled={first}
                  onCheckedChange={(value) => onChange(column.id, isFolded || value === true)}
                />
                <span>{column.label}</span>
              </label>
              {first ? (
                <span className="text-xs text-muted-foreground">{t("columns.alwaysShown")}</span>
              ) : isFolded ? (
                <StatusPill tone="neutral">{t("columns.underFirst")}</StatusPill>
              ) : hiddenToFit.has(column.id) ? (
                <StatusPill tone="neutral">{t("columns.hiddenToFit")}</StatusPill>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex items-center justify-between gap-3 border-t border-border px-1 pt-2">
        <span className="text-xs text-muted-foreground">{t("columns.saved")}</span>
        <button
          type="button"
          onClick={onReset}
          disabled={!touched}
          className="text-control font-medium text-accent-text hover:underline disabled:cursor-default disabled:text-muted-foreground disabled:no-underline"
        >
          {t("columns.reset")}
        </button>
      </div>
    </div>
  );
}

/**
 * The toolbar control every list with columns shares. Reads "Columns", plus a count of the
 * columns hidden to fit. Columns the person unticked are their own choice and do not count.
 */
export function ColumnsMenu(props: ColumnsMenuProps) {
  const { t } = useTranslation("common");
  const count = props.fit.hiddenToFit.length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm" data-columns-menu-trigger="">
          <Columns3 aria-hidden />
          {t("columns.button")}
          {count > 0 && <CountChip>{t("columns.hiddenCount", { count })}</CountChip>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <ColumnsList {...props} />
      </PopoverContent>
    </Popover>
  );
}

/** The toolbar Columns button of the list `from` sits in: the nearest one up the tree. */
function nearestColumnsButton(from: HTMLElement | null): HTMLElement | null {
  for (let node = from?.parentElement ?? null; node; node = node.parentElement) {
    const trigger = node.querySelector<HTMLElement>("[data-columns-menu-trigger]");
    if (trigger) return trigger;
  }
  return null;
}

/**
 * The chip at the end of a list's header, "+2 columns", shown only while columns are hidden
 * to fit. Its accessible name says which ones. Opens the same list as `ColumnsMenu`.
 */
export function HiddenColumnsChip(props: ColumnsMenuProps) {
  const { t } = useTranslation("common");
  const [open, setOpen] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const focusOnClose = useRef<HTMLElement | null>(null);
  const hidden = props.fit.hiddenToFit;
  // When the chip is about to go away, focus would return to it and then drop to the page. Send
  // it to this list's toolbar Columns button instead: the nearest one up the tree, found while
  // the chip is still mounted.
  const onOpenChange = (next: boolean) => {
    focusOnClose.current = !next && hidden.length === 0 ? nearestColumnsButton(chipRef.current) : null;
    setOpen(next);
  };
  const onCloseAutoFocus = (event: Event) => {
    const target = focusOnClose.current;
    focusOnClose.current = null;
    if (!target?.isConnected) return;
    event.preventDefault();
    target.focus();
  };
  // Ticking the last hidden column empties the chip. Stay mounted (but invisible) while the
  // menu is open, so it does not close under the person's pointer and drop focus.
  if (hidden.length === 0 && !open) return null;
  const names = hidden
    .map((id) => props.columns.find((c) => c.id === id)?.label)
    .filter((label): label is string => Boolean(label))
    .join(", ");
  const count = hidden.length;
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          ref={chipRef}
          type="button"
          aria-label={t("columns.chipLabel", { count, names })}
          className={cn(count === 0 && "invisible", "inline-flex h-5 items-center whitespace-nowrap rounded-pill bg-well-tint px-2 text-xs font-medium normal-case tracking-normal text-muted-foreground hover:bg-hover-tint hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        >
          {t("columns.chip", { count })}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2" onCloseAutoFocus={onCloseAutoFocus}>
        <ColumnsList {...props} />
      </PopoverContent>
    </Popover>
  );
}
