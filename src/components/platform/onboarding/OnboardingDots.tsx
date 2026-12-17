import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONES } from "@/components/ui/tones";
import { currentDotTone, daysText, stepDateText, stepLabel, type OrgProgress, type StepState } from "@/lib/platform/onboardingFunnel";
import { cn } from "@/lib/utils";

const DOT_CLASS: Record<Exclude<StepState, "current">, string> = {
  done: "bg-accent-500",
  todo: "bg-border",
  off: "bg-border opacity-40",
};

/** One dot per onboarding step; hovering or focusing a dot names the step and its date. */
export function OnboardingDots({ progress }: { progress: OrgProgress }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {progress.steps.map((s) => {
        const label = stepLabel(s.key, progress.row.org_kind);
        const detail =
          s.state === "done" ? stepDateText(s.at!, progress.row.time_zone ?? undefined)
          : s.state === "current" ? `waiting ${daysText(progress.daysStuck ?? 0)}`
          : s.state === "off" ? "not in use"
          : "not yet";
        return (
          <Tooltip key={s.key}>
            <TooltipTrigger asChild>
              {/* Out of the tab order (nine per row would swamp keyboard users; the row's
                  "Stuck at" cell says the same in words). Hover shows the tooltip; a click
                  or key press on a dot never reaches the row and opens nothing. */}
              <button
                type="button"
                tabIndex={-1}
                aria-label={`${label}, ${detail}`}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                className={cn(
                  "h-2.5 w-2.5 rounded-pill",
                  s.state === "current" ? TONES[currentDotTone(progress)].dot : DOT_CLASS[s.state],
                )}
              />
            </TooltipTrigger>
            <TooltipContent>{`${label} · ${detail}`}</TooltipContent>
          </Tooltip>
        );
      })}
    </span>
  );
}
