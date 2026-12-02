import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { fetchActiveArtistOptions } from "@/data/artists";
import { fetchCityFirstCasts, type CityFirstCast } from "@/data/quickStart";
import { useCreateMainCast } from "@/hooks/useQuickStart";
import { useTierCastMap } from "@/hooks/useTierLadder";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { WizardFooterAction } from "@/components/getRunning/v3/WizardFooterAction";
import { ROUTES } from "@/config/app.config";
import { toErrorMessage } from "@/lib/errors";
import type { QuickStartDate } from "@/lib/getRunning/quickStart";
import { useCastDisplayName } from "./useCastDisplayName";

const CASTS_LINK = `${ROUTES.SETTINGS}?tab=casts-coverage`;

/** "Already set: <name>" for an org whose target city already has a staffed first cast. */
function AlreadySet({ target }: { target: QuickStartDate | null }): JSX.Element {
  const { t } = useTranslation("quickStart");
  const displayName = useCastDisplayName();
  const tiers = useTierCastMap(target?.showId, target?.cityId);
  if (tiers.isLoading) return <Skeleton className="h-5 w-48" />;
  const first = tiers.data?.find((r) => r.tier === 1)?.casts ?? [];
  const castName = first.map(displayName).join(", ");
  return <p className="text-control font-medium text-foreground">{t("mainCast.alreadySet", { castName })}</p>;
}

/** The target city already ranks a cast first, but nobody in it is active. Saving here
 *  would not help: `create_main_cast` never touches a city that has a first cast, so the
 *  step would stay open and each save would leave another unranked cast behind. */
function FirstCastUnstaffed({ casts }: { casts: CityFirstCast[] }): JSX.Element {
  const { t } = useTranslation("quickStart");
  const displayName = useCastDisplayName();
  const castName = casts.map((c) => displayName({ id: c.castId, name: c.castName })).join(", ");
  const city = casts[0]?.cityName ?? "";
  return (
    <div className="space-y-1.5 rounded-card border border-border p-3">
      <p className="text-control font-medium text-foreground">{t("mainCast.unstaffed", { castName, city })}</p>
      <p className="text-xs leading-snug text-muted-foreground">
        {t("mainCast.unstaffedHint", { city })}{" "}
        <Link to={CASTS_LINK} className="font-medium text-accent-600 underline-offset-2 hover:underline">
          {t("mainCast.unstaffedLink")}
        </Link>
      </p>
    </div>
  );
}

/**
 * Production step 5: name the main cast (pre-filled with the vocabulary's word) and tick its
 * members from the org's active artists. Saving runs `create_main_cast`, which ranks the new
 * cast first in every city that has no first cast yet. Members are never added on their own
 * later, so at least one has to be ticked here.
 */
export function MainCastStep({
  orgId,
  done,
  target,
  onDone,
}: {
  orgId: string | null;
  done: boolean;
  target: QuickStartDate | null;
  onDone: () => void;
}): JSX.Element {
  const { t } = useTranslation("quickStart");
  const [name, setName] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const create = useCreateMainCast();
  const artists = useQuery({
    queryKey: ["artists", "active-options", orgId],
    enabled: !!orgId && !done,
    queryFn: () => fetchActiveArtistOptions(supabase, orgId),
  });
  const cityId = target?.cityId ?? null;
  const firstCasts = useQuery({
    queryKey: ["quick-start", "city-first-casts", orgId, cityId],
    enabled: !!orgId && !!cityId && !done,
    queryFn: () => fetchCityFirstCasts(supabase, { orgId: orgId!, cityId: cityId! }),
  });

  if (done) return <AlreadySet target={target} />;
  if (firstCasts.isLoading) return <Skeleton className="h-20 w-full" />;
  if ((firstCasts.data ?? []).length > 0) return <FirstCastUnstaffed casts={firstCasts.data ?? []} />;

  const value = name ?? t("mainCast.defaultName");
  const canSave = value.trim().length > 0 && picked.length > 0 && !create.isPending;
  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => (on ? [...prev, id] : prev.filter((p) => p !== id)));

  const save = () => {
    if (!canSave) return;
    const castName = value.trim();
    // Keep the roster order so the call is stable whatever order the boxes were ticked in.
    const ids = (artists.data ?? []).map((a) => a.id).filter((id) => picked.includes(id));
    create.mutate(
      { name: castName, artistIds: ids },
      {
        onSuccess: () => {
          toast.success(t("mainCast.saved", { castName }));
          onDone();
        },
        onError: (e) => toast.error(toErrorMessage(e, t("mainCast.saveFailed"))),
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className="max-w-sm space-y-1.5">
        <Label htmlFor="quick-start-main-cast-name">{t("mainCast.nameLabel")}</Label>
        <Input id="quick-start-main-cast-name" value={value} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="space-y-1.5">
        <p className="text-control font-medium text-foreground">{t("mainCast.membersLabel")}</p>
        {artists.isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : (artists.data ?? []).length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("mainCast.empty")}</p>
        ) : (
          <ul className="divide-y divide-border rounded-card border border-border">
            {(artists.data ?? []).map((a) => (
              <li key={a.id} className="flex items-center gap-2.5 px-3 py-2">
                <Checkbox
                  id={`quick-start-member-${a.id}`}
                  checked={picked.includes(a.id)}
                  onCheckedChange={(c) => toggle(a.id, c === true)}
                />
                <Label htmlFor={`quick-start-member-${a.id}`} className="text-control font-normal">
                  {a.name}
                </Label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1.5 rounded-card border border-accent-200 bg-accent-tint p-3">
        <p className="text-xs leading-snug text-foreground">{t("mainCast.note")}</p>
        <p className="text-xs leading-snug text-muted-foreground">
          {t("mainCast.nudge")}{" "}
          <Link to={CASTS_LINK} className="font-medium text-accent-600 underline-offset-2 hover:underline">
            {t("mainCast.link")}
          </Link>
        </p>
      </div>

      <WizardFooterAction>
        <Button type="button" size="sm" disabled={!canSave} onClick={save}>
          {create.isPending ? t("mainCast.saving") : t("mainCast.continue")}
        </Button>
      </WizardFooterAction>
    </div>
  );
}
