import { useId } from "react";
import { Metric } from "@/components/ui/metric";
import { ORG_KIND_LABELS } from "@/lib/orgKind";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { stepHint, type KindFunnel } from "@/lib/platform/onboardingFunnel";
import { cn } from "@/lib/utils";

/** Background strength of a step box: stronger the more orgs reached it. */
function shadeClass(share: number): string {
  if (share >= 0.75) return "opacity-100";
  if (share >= 0.4) return "opacity-70";
  if (share > 0) return "opacity-40";
  return "opacity-0";
}

const CAPTION = "text-center text-caption leading-tight text-muted-foreground";

/** A step's caption; steps with a hint get a dotted underline and explain themselves on hover or focus. */
function Caption({ label, hint }: { label: string; hint: string | null }) {
  if (!hint) return <span className={CAPTION}>{label}</span>;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          className={cn(CAPTION, "cursor-help underline decoration-dotted underline-offset-2 rounded-chip focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        >
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

function KindStrip({ funnel }: { funnel: KindFunnel }) {
  const titleId = useId();
  const title = ORG_KIND_LABELS[funnel.kind].en.title;
  return (
    <section aria-labelledby={titleId} className="rounded-card border border-border p-3">
      <div className="flex items-baseline gap-2">
        <h3 id={titleId} className="text-control font-semibold">{title}</h3>
        <span className="text-caption text-muted-foreground">{funnel.orgCount === 1 ? "1 org" : `${funnel.orgCount} orgs`}</span>
      </div>
      {/* Each step is a box with its caption directly below, so the strip can wrap into
          rows of three when the container is narrow (container query, not viewport: the
          console sits beside the sidebar). */}
      <div className="@container mt-2">
        <div className="grid grid-cols-3 gap-x-1 gap-y-2 @2xl:grid-cols-9">
          {funnel.cells.map((c) => (
            <div key={c.key} className="flex flex-col gap-1">
              <div
                role="group"
                aria-label={c.label}
                className="relative overflow-hidden rounded-chip border border-border px-1 py-1.5 text-center"
              >
                {c.eligible === 0 ? (
                  // No org of this kind has the step's module on: not a drop-off, so no number.
                  <span className="block py-1 text-caption text-muted-foreground">Not in use</span>
                ) : (
                  <>
                    <span aria-hidden="true" className={cn("absolute inset-0 bg-accent-tint", shadeClass(c.share))} />
                    <span className="relative block"><Metric size="body" className="font-semibold">{c.reached}</Metric></span>
                    <span className="relative block text-muted-foreground">
                      {/* Name the denominator when it is not the whole kind (module off for some orgs). */}
                      <Metric>{c.eligible === funnel.orgCount ? `${Math.round(c.share * 100)}%` : `${Math.round(c.share * 100)}% of ${c.eligible}`}</Metric>
                    </span>
                  </>
                )}
              </div>
              <Caption label={c.label} hint={stepHint(c.key)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function OnboardingFunnel({ funnels }: { funnels: KindFunnel[] }) {
  return (
    <div className="space-y-3">
      {funnels.map((f) => <KindStrip key={f.kind} funnel={f} />)}
    </div>
  );
}
