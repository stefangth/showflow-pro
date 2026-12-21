import * as React from "react";

import { cn } from "@/lib/utils";

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  /** Optional `data-testid` for the rendered tab button (identity data, not styling). */
  testId?: string;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedControlOption<T>>;
  className?: string;
  /** Non-wrapping, horizontally scrolling strip with snap points (mobile). */
  scrollable?: boolean;
  /**
   * Disables the whole control: every option button gets the native
   * `disabled` attribute (blocking mouse, keyboard, and assistive-tech
   * activation, not just pointer events) and dims to read as inactive.
   */
  disabled?: boolean;
  /** Accessible name for the tablist, when no visible label names the choice. */
  "aria-label"?: string;
  /**
   * "tabs" (default) switches views. "radio" picks one setting: a radiogroup with one tab
   * stop, where the arrow keys move the pick.
   */
  semantics?: "tabs" | "radio";
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
  scrollable = false,
  disabled = false,
  "aria-label": ariaLabel,
  semantics = "tabs",
}: SegmentedControlProps<T>) {
  const radio = semantics === "radio";
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!radio || disabled) return;
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (step === 0 || options.length === 0) return;
    e.preventDefault();
    const at = options.findIndex((o) => o.value === value);
    const next = options[(at + step + options.length) % options.length];
    onChange(next.value);
    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
    buttons[options.indexOf(next)]?.focus();
  };
  return (
    <div
      role={radio ? "radiogroup" : "tablist"}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "items-center rounded-control bg-well-tint p-[2px]",
        scrollable ? "flex gap-2 overflow-x-auto snap-x" : "inline-flex gap-[2px]",
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            role={radio ? "radio" : "tab"}
            aria-selected={radio ? undefined : active}
            aria-checked={radio ? active : undefined}
            tabIndex={radio && !active ? -1 : undefined}
            data-testid={option.testId}
            data-active={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "inline-flex h-[29px] cursor-pointer items-center gap-1.5 rounded-field px-3 text-control font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              scrollable && "shrink-0 snap-start",
              active
                ? "bg-card text-foreground shadow-elev1"
                : "bg-transparent text-muted-foreground shadow-none",
            )}
          >
            <span>{option.label}</span>
            {option.count != null && (
              <span
                className={cn(
                  "inline-flex h-4 min-w-4 items-center justify-center rounded-chip px-1 text-eyebrow font-semibold tabular-nums",
                  active ? "bg-accent-tint text-accent-text" : "bg-well-tint text-muted-foreground",
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
