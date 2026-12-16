import { useTranslation } from "react-i18next";
import { useAuth } from "@/features/auth/AuthContext";
import { useFeature } from "@/hooks/useEntitlements";
import { useRunOfShowSettings } from "@/hooks/useRunOfShowSettings";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ArtistsCard } from "./ArtistsCard";
import { LibraryCard } from "./LibraryCard";
import { NewRowsCard } from "./NewRowsCard";
import { RunOfShowOffState } from "./RunOfShowOffState";
import { RunOfShowSettingsRail } from "./RunOfShowSettingsRail";
import { ShareLinksCard } from "./ShareLinksCard";
import { StartingColumnsCard } from "./StartingColumnsCard";
import { WhoCanEditCard } from "./WhoCanEditCard";

interface Props {
  /** A producer without the Edit run of show right: the editor cards render read only.
   *  Admins always pass `false`. The two switches are admin only whatever this says. */
  readOnly?: boolean;
}

/**
 * Settings > Modules > Run of show. Admin/producer gated by SettingsPage; self-gated here on
 * the run_of_show entitlement, with an explainer in the off state so the Modules navigation
 * never opens an empty panel. Each card saves on its own (the Hire orders tab idiom).
 */
export function RunOfShowSettingsTab({ readOnly = false }: Props) {
  const { t } = useTranslation("settingsRunOfShow");
  const { currentOrg, hasRole } = useAuth();
  const orgId = currentOrg?.id ?? null;
  const entitled = useFeature("run_of_show");
  const isAdmin = hasRole("admin");
  const query = useRunOfShowSettings({ enabled: entitled });

  if (!entitled) return <RunOfShowOffState />;

  let cards: React.ReactNode;
  if (query.isLoading) {
    cards = (
      <div className="space-y-4" data-testid="run-of-show-settings-loading">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  } else if (query.isError || !query.data) {
    // Never fall through to the defaults here: a save from there would overwrite real values.
    cards = (
      <Alert variant="destructive">
        <AlertDescription>{t("tab.loadError")}</AlertDescription>
      </Alert>
    );
  } else {
    const settings = query.data;
    cards = (
      // Keyed by org: an edited card pins its draft, and that edit belongs to the org it was
      // made in (same reason as HireOrdersTab).
      <div key={orgId ?? "no-org"} className="space-y-4">
        {readOnly && (
          <Alert>
            <AlertDescription>{t("tab.readOnly")}</AlertDescription>
          </Alert>
        )}
        <StartingColumnsCard stored={settings.columns} builtin={settings.builtin} readOnly={readOnly} />
        <NewRowsCard defaults={settings.defaults} readOnly={readOnly} />
        <ShareLinksCard
          enabled={settings.shareLinks}
          defaults={settings.defaults}
          isAdmin={isAdmin}
          readOnly={readOnly}
        />
        <ArtistsCard enabled={settings.artistAccess} isAdmin={isAdmin} />
        <WhoCanEditCard artistAccess={settings.artistAccess} isAdmin={isAdmin} />
        {/* Templates and segments are managed by editors only; a read-only viewer gets no card. */}
        {!readOnly && <LibraryCard orgId={orgId} />}
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      {cards}
      <RunOfShowSettingsRail />
    </div>
  );
}
