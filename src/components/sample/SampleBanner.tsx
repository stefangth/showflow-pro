import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { StatusPill } from "@/components/ui/status-pill";
import { SampleLeftState } from "@/components/sample/SampleLeftState";
import { useAuth } from "@/features/auth/AuthContext";
import { useLeaveSample, useSampleInfo } from "@/hooks/useSample";
import { isSampleOrg } from "@/lib/sample";

/** Banner for the shared read-only sample workspace: the visitor can flip between the admin
 *  and the artist view, or head back to their own workspace. Renders nothing elsewhere. */
export function SampleBanner() {
  const { currentOrg, viewAsUser, setViewAsUser } = useAuth();
  const { t } = useTranslation("sample");
  const info = useSampleInfo();
  const leave = useLeaveSample();
  if (!isSampleOrg(currentOrg)) return null;
  if (info.isLoading) return null;
  if (info.isError || !info.data) return <SampleLeftState />;

  const artistUserId = info.data.artistUserId;
  const view = viewAsUser ? "artist" : "admin";
  const onChange = (next: string) => {
    if (next === "artist" && artistUserId) setViewAsUser({ id: artistUserId, email: "", roles: ["artist"] });
    else if (next === "admin") setViewAsUser(null);
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-well-tint border-b-[0.5px] border-border text-body">
      <StatusPill tone="neutral">{t("pill")}</StatusPill>
      <span className="text-foreground">{t("banner")}</span>
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        value={view}
        onValueChange={(v) => v && onChange(v)}
        aria-label={t("viewLabel")}
        className="ml-auto"
      >
        <ToggleGroupItem value="admin" className="text-control">{t("adminView")}</ToggleGroupItem>
        <ToggleGroupItem value="artist" disabled={!artistUserId} className="text-control">{t("artistView")}</ToggleGroupItem>
      </ToggleGroup>
      <Button size="sm" variant="secondary" disabled={leave.isPending} onClick={() => leave.mutate()}>
        {t("back")}
      </Button>
    </div>
  );
}
