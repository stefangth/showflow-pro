import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { useAuth } from "@/features/auth/AuthContext";
import { useDatesSource } from "@/hooks/useDatesSource";
import { useSeasonImport, type SeasonVia } from "@/hooks/useSeasonImport";
import { ConnectStep } from "@/components/getRunning/v3/steps/ConnectStep";
import { MapStep } from "@/components/getRunning/v3/steps/MapStep";
import { SeasonChoose } from "./SeasonChoose";
import { SeasonDone } from "./SeasonDone";
import { SeasonPreview, type SeasonDoneData } from "./SeasonPreview";

type Stage = "choose" | "connect" | "map" | "preview" | "done";

const HOT = "rounded-card border border-accent-200 bg-accent-tint p-4";
const PLAIN = "rounded-card border border-border bg-card p-4";

/**
 * "Bring your season in": the first card on the Get running board for a workspace with no
 * dates yet. Choose a sheet or Airtable, connect and map it with the board's own step
 * bodies (rendered outside the wizard shell, so their primary action sits inline), see a
 * dry run, then confirm. Visibility is `useSeasonImport`'s; once the flow has started it
 * stays up for this mount so the done stage survives the dates it just created.
 */
export function SeasonImportCard(): JSX.Element | null {
  const { t } = useTranslation("seasonImport");
  const { currentOrg } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const [stage, setStage] = useState<Stage>("choose");
  const [via, setVia] = useState<SeasonVia>("sheet");
  const [done, setDone] = useState<SeasonDoneData | null>(null);
  const { visible, canAirtable, dismiss } = useSeasonImport({ inFlow: stage !== "choose" });
  const datesSource = useDatesSource(orgId);

  if (!visible || !orgId) return null;

  const pick = (next: SeasonVia) => {
    setVia(next);
    datesSource.save(next, {
      onSuccess: () => setStage("connect"),
      onError: () => toast.error(t("card.saveError")),
    });
  };

  if (stage === "choose") {
    return (
      <div data-testid="season-import-card" className={HOT}>
        <SeasonChoose saving={datesSource.saving} allowAirtable={canAirtable} onPick={pick} onByHand={dismiss} />
      </div>
    );
  }

  if (stage === "done" && done) {
    return (
      <div data-testid="season-import-card" className={HOT}>
        <SeasonDone data={done} onClose={dismiss} />
      </div>
    );
  }

  if (stage === "preview") {
    return (
      <div data-testid="season-import-card" className={PLAIN}>
        <SeasonPreview
          via={via}
          orgId={orgId}
          onBack={() => setStage("map")}
          onDone={(data) => {
            setDone(data);
            setStage("done");
          }}
        />
      </div>
    );
  }

  const back = stage === "connect" ? () => setStage("choose") : () => setStage("connect");
  return (
    <div data-testid="season-import-card" className={PLAIN}>
      <Eyebrow tone="accent">{t(`flow.eyebrow.${via}`)}</Eyebrow>
      <h2 className="mt-1 text-title-sm font-semibold tracking-tight text-foreground">
        {stage === "connect" ? t(`flow.connect.${via}`) : t("flow.map.title")}
      </h2>
      {stage === "map" && <p className="mt-1 text-control text-muted-foreground">{t("flow.map.help")}</p>}
      <div className="mt-3">
        {stage === "connect" ? (
          <ConnectStep orgId={orgId} onDone={() => setStage("map")} />
        ) : (
          <MapStep orgId={orgId} onDone={() => setStage("preview")} onGoToStep={() => setStage("connect")} />
        )}
      </div>
      <div className="mt-3 border-t border-border pt-3">
        <Button type="button" variant="outline" size="sm" onClick={back}>
          <ArrowLeft aria-hidden="true" />
          {t("flow.back")}
        </Button>
      </div>
    </div>
  );
}
