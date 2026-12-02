import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Metric } from "@/components/ui/metric";
import { ROUTES } from "@/config/app.config";
import { useQuickStart } from "@/hooks/useQuickStart";
import type { QuickStartStepKey } from "@/lib/getRunning/quickStart";
import { cn } from "@/lib/utils";
import { QuickStartWizard } from "./QuickStartWizard";

type ChipState = "done" | "current" | "todo";

const CHIP_CLASS: Record<ChipState, string> = {
  done: "border-transparent bg-primary text-primary-foreground",
  current: "border-primary font-semibold text-foreground",
  todo: "border-border text-muted-foreground",
};

/**
 * The "Quick start" card above the /get-running board: the shortest route to a first ask
 * for this workspace type. Continue opens the quick start wizard inline in its place. Once
 * the first ask is out it says so, links to Today, and stays until the viewer closes it.
 * Visibility (role, capabilities, entitlement, demo, dismissal) is `useQuickStart`'s.
 */
export function QuickStartCard(): JSX.Element | null {
  const { t } = useTranslation("quickStart");
  const { model, visible, dismiss } = useQuickStart();
  const [openKey, setOpenKey] = useState<QuickStartStepKey | null>(null);

  if (!visible || !model) return null;

  if (model.firstAskSent) {
    return (
      <div
        data-testid="quick-start-card"
        className="flex items-center gap-3 rounded-card border border-accent-200 bg-accent-tint p-4"
      >
        <div className="min-w-0 flex-1">
          <Eyebrow tone="accent">{t("card.eyebrow")}</Eyebrow>
          <p className="mt-1 text-body font-semibold text-foreground">{t("sent.title")}</p>
        </div>
        <Button asChild size="sm" variant="secondary">
          <Link to={ROUTES.DASHBOARD}>{t("sent.link")}</Link>
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t("sent.close")} onClick={dismiss}>
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    );
  }

  if (openKey) {
    return <QuickStartWizard model={model} initialKey={openKey} onClose={() => setOpenKey(null)} />;
  }

  const next = model.nextStep ?? model.steps[0].key;
  return (
    <div data-testid="quick-start-card" className="rounded-card border border-accent-200 bg-accent-tint p-4">
      <Eyebrow tone="accent">{t("card.eyebrow")}</Eyebrow>
      <h2 className="mt-1 text-title-sm font-semibold tracking-[-0.2px] text-foreground">
        <Trans
          t={t}
          i18nKey="card.title"
          count={model.steps.length}
          components={[
            <Metric key="count" size="body" className="text-title-sm font-semibold text-foreground">
              {""}
            </Metric>,
          ]}
        />
      </h2>
      <p className="mt-1 text-control text-muted-foreground">{t("card.line")}</p>
      <ol aria-label={t("card.stepsLabel")} className="my-3 flex flex-wrap gap-1.5">
        {model.steps.map((step) => {
          const state: ChipState = step.done ? "done" : step.key === model.nextStep ? "current" : "todo";
          return (
            <li
              key={step.key}
              data-testid="quick-start-chip"
              data-key={step.key}
              data-state={state}
              className={cn("rounded-pill border px-2.5 py-0.5 text-caption", CHIP_CLASS[state])}
            >
              {t(`steps.${step.key}.title`)}
              <span className="sr-only"> ({t(`card.state.${state}`)})</span>
            </li>
          );
        })}
      </ol>
      <Button type="button" size="sm" onClick={() => setOpenKey(next)}>
        {t("card.continue", { step: t(`steps.${next}.title`) })}
      </Button>
    </div>
  );
}
