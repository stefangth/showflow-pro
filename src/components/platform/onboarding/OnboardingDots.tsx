import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TONES } from "@/components/ui/tones";
import { formatTimestampDMY } from "@/lib/dates";
import { daysText, stepLabel, type OrgProgress, type StepState } from "@/lib/platform/onboardingFunnel";
import { cn } from "@/lib/utils";

const DOT_CLASS: Record<StepState, string> = {
  done: "bg-accent-500",
  current: TONES.waiting.dot,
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
          s.state === "done" ? formatTimestampDMY(s.at!)
          : s.state === "current" ? `waiting ${daysText(progress.daysStuck ?? 0)}`
          : s.state === "off" ? "not in use"
          : "not yet";
        return (
          <Tooltip key={s.key}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`${label}, ${detail}`}
                onClick={(e) => e.stopPropagation()}
                className={cn("h-2.5 w-2.5 rounded-pill", DOT_CLASS[s.state])}
              />
            </TooltipTrigger>
            <TooltipContent>{`${label} · ${detail}`}</TooltipContent>
          </Tooltip>
        );
      })}
    </span>
  );
}
