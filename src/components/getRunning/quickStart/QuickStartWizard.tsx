import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { useBookingSetupStatus } from "@/hooks/useBookingSetup";
import { useOrgKind } from "@/hooks/useOrgKind";
import { Button } from "@/components/ui/button";
import { WizardShell } from "@/components/getRunning/v3/WizardShell";
import { ProductionsStep } from "@/components/getRunning/v3/steps/ProductionsStep";
import { SlotsStep } from "@/components/bookings/setup/SlotsStep";
import { PeoplePanelBody } from "@/components/getRunning/panels/PeoplePanelBody";
import { ShowDateFormDialog } from "@/components/shows/ShowDateFormDialog";
import { CityCatalogField } from "@/components/catalog/CityCatalogField";
import type { QuickStartModel, QuickStartStepKey } from "@/lib/getRunning/quickStart";
import { EveryoneNote } from "./EveryoneNote";
import { MainCastStep } from "./MainCastStep";
import { SendFirstAskStep } from "./SendFirstAskStep";

/** First date: the existing date dialog, plus the org's city catalog in place so a city can
 *  be added without leaving the quick start (the dialog's own city field only picks). The
 *  dialog's "start asking now" side effect is switched off: the first ask is only ever sent
 *  from the Send first ask step, after its dry run. */
function FirstDateBody({ orgId, onClosed }: { orgId: string | null; onClosed: () => void }): JSX.Element {
  const { t } = useTranslation("quickStart");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-control text-muted-foreground">{t("firstDate.needs")}</p>
      <CityCatalogField orgId={orgId} />
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {t("firstDate.add")}
      </Button>
      <ShowDateFormDialog
        open={open}
        mode="create"
        allowOpenOffers={false}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) onClosed();
        }}
      />
    </div>
  );
}

/** Add staff / Add artists: the board's people body, plus the Everyone note (staffing only). */
function PeopleBody({ orgId }: { orgId: string | null }): JSX.Element {
  const { artistCount } = useBookingSetupStatus(orgId);
  return (
    <div className="space-y-4">
      <PeoplePanelBody orgId={orgId} artistCount={artistCount} />
      <EveryoneNote />
    </div>
  );
}

/**
 * The quick start's inline wizard: the shared `WizardShell` frame over the workspace type's
 * step list (`QUICK_START` in orgKind.ts, already resolved into `model.steps`). Reuses the
 * board's existing bodies where one exists and adds Main cast and Send first ask.
 */
export function QuickStartWizard({
  model,
  initialKey,
  onClose,
}: {
  model: QuickStartModel;
  initialKey: QuickStartStepKey;
  onClose: () => void;
}): JSX.Element {
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const kind = useOrgKind();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<QuickStartStepKey>(initialKey);

  // The kind can change under an open wizard (its step list with it): fall back to the next
  // outstanding step rather than render a step this workspace no longer has.
  const keys = model.steps.map((s) => s.key);
  const activeKey = keys.includes(selected) ? selected : (model.nextStep ?? keys[0]);
  const activeStep = model.steps.find((s) => s.key === activeKey);

  // The reused bodies refresh their own domains, not this card's read, so every move
  // through the wizard re-reads the quick start model.
  const refresh = () => qc.invalidateQueries({ queryKey: ["quick-start"] });

  const close = () => {
    refresh();
    onClose();
  };

  /** The next outstanding step after this one, wrapping to an earlier one; closes when none
   *  is left. The model can be one refetch stale, so the open step itself is never chosen. */
  const advance = () => {
    refresh();
    const idx = keys.indexOf(activeKey);
    const next =
      model.steps.slice(idx + 1).find((s) => !s.done) ?? model.steps.slice(0, idx).find((s) => !s.done);
    if (next) setSelected(next.key);
    else onClose();
  };

  let body: JSX.Element;
  switch (activeKey) {
    case "first_catalog":
      body = (
        <ProductionsStep
          orgId={orgId}
          onDone={advance}
          onCatalogChanged={refresh}
          showAddDate={false}
          continueEnabled={activeStep?.done ?? false}
        />
      );
      break;
    case "first_date":
      body = <FirstDateBody orgId={orgId} onClosed={refresh} />;
      break;
    case "parts":
      body = <SlotsStep orgId={orgId} onDone={advance} />;
      break;
    case "people":
      body = <PeopleBody orgId={orgId} />;
      break;
    case "main_cast":
      body = (
        <MainCastStep orgId={orgId} done={activeStep?.done ?? false} target={model.targetDate} onDone={advance} />
      );
      break;
    case "send":
      body = <SendFirstAskStep orgId={orgId} target={model.targetDate} onNotYet={close} onSent={close} />;
      break;
    default: {
      const exhaustive: never = activeKey;
      throw new Error(`No quick start body for ${exhaustive}`);
    }
  }

  return (
    <WizardShell<QuickStartStepKey>
      phaseKey="quick_start"
      i18nNs="quickStart"
      steps={model.steps}
      activeKey={activeKey}
      onSelectStep={(key) => {
        refresh();
        setSelected(key);
      }}
      onCollapse={close}
      onNext={advance}
      pointsKey={activeKey === "people" ? `guide.people.points_${kind}` : undefined}
    >
      {body}
    </WizardShell>
  );
}
