import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRuntimeLang } from "@/features/i18n/useRuntimeLang";
import { ChevronUp, Clock, Play, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { TONES } from "@/components/ui/tones";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useDemo } from "@/features/demo/DemoContext";
import { useAuth } from "@/features/auth/AuthContext";
import { roleLabel, type AppRole } from "@/config/app.config";
import { DemoOutbox } from "@/components/demo/DemoOutbox";
import { SandboxLinkDialog } from "@/components/demo/SandboxLinkDialog";
import { SceneSelect } from "@/components/demo/SceneSelect";
import { formatDateDMY, formatTimeIn } from "@/lib/dates";
import { DEFAULT_TIME_ZONE } from "@/lib/timeZones";
import { DEMO_STALE_AFTER_DAYS, demoStaleDays, isDemoSeedSentinel } from "@/lib/demo/staleness";
import { Metric } from "@/components/ui/metric";

const ROLE_OPTIONS: AppRole[] = ["admin", "producer", "artist"];

/** The demo control bar: mounted at the header→body seam in AppLayout, visible only
 *  inside a demo org — AND only to an admin (or super-admin) of it. The role toggle
 *  drives AuthContext's viewAsRole simulation (which unconditionally flips
 *  effectiveHasRole client-side), so the bar is gated on the caller's REAL role: a non-admin must not be able to
 *  grant themselves an admin view. Gate on `roles`, never `hasRole('admin')`, which is itself
 *  viewAsRole-influenced and would make the check self-satisfying. Shows a "Demo mode"
 *  indicator, the scene selector, a role toggle, the sim clock chip (only once a cue has set it),
 *  a stale-seed warning,
 *  the outbox, a Sandbox link dialog for minting a read-only leave-behind URL, a
 *  confirmed Reset (it wipes+reseeds), and hide/exit controls. */
export function DemoBar({ variant = "docked" }: { variant?: "docked" | "window" }) {
  const { isDemoOrg, isBarHidden, hideBar, simNow, seededOn, reset, isResetting, isPoppedOut, appRole, setRole } =
    useDemo();
  const { t } = useTranslation("demo");
  const lang = useRuntimeLang();
  const [resetOpen, setResetOpen] = useState(false);
  const { setViewAsUser, roles, isSuperAdmin } = useAuth();
  const canOperate = isSuperAdmin || roles.includes("admin");
  const inWindow = variant === "window";
  if (!isDemoOrg || !canOperate) return null;
  if (!inWindow && isBarHidden) return null;
  // The demo script is popped out: the shared app window keeps only what the
  // prospect is meant to see open (the outbox). Every operator control is in the pop-out.
  if (!inWindow && isPoppedOut) {
    return (
      <div className="flex items-center justify-end px-4 py-1.5 border-b-[0.5px] border-border">
        <DemoOutbox />
      </div>
    );
  }
  const isStale = seededOn !== null && demoStaleDays(seededOn, new Date()) > DEMO_STALE_AFTER_DAYS;

  const exit = () => {
    setRole(null);
    setViewAsUser(null);
    hideBar();
  };

  return (
    <>
    <div
      className={
        inWindow
          ? "flex flex-wrap items-center gap-2 px-4 py-2.5 border-b-[0.5px] border-border text-sm"
          : "flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-primary/5 border-b-[0.5px] border-border text-sm"
      }
    >
      {!inWindow && (
        <Badge variant="outline" className="shrink-0 whitespace-nowrap border-primary text-primary gap-1">
          <Play className="h-3 w-3" /> Demo mode
        </Badge>
      )}
      {!inWindow && (
        <div className="shrink-0">
          <SceneSelect />
        </div>
      )}
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-xs text-muted-foreground">Role</span>
        <div role="group" className="inline-flex items-center gap-0.5 rounded-control bg-well-tint p-0.5">
          {ROLE_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={appRole === r}
              onClick={() => setRole(appRole === r ? null : r)}
              className={`h-6 whitespace-nowrap rounded-control px-2.5 text-xs font-medium ${
                appRole === r ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"
              }`}
            >
              {roleLabel(r)}
            </button>
          ))}
        </div>
      </div>
      {simNow && (
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <Metric className="text-xs">{formatTimeIn(simNow, DEFAULT_TIME_ZONE)}</Metric>
        </div>
      )}
      <div className={inWindow ? "flex w-full flex-wrap items-center gap-2" : "ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2"}>
        {!inWindow && <DemoOutbox />}
        <SandboxLinkDialog />
        <Button size="sm" variant="outline" disabled={isResetting} className="gap-1.5" onClick={() => setResetOpen(true)}>
          <RotateCcw className="h-3.5 w-3.5" /> {isResetting ? t("reset.pending") : t("reset.button", { code: lang.toUpperCase() })}
        </Button>
        <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("reset.title")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("reset.body")} {t(`reset.languageNote.${lang}`)}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("reset.cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={reset}>{t("reset.confirm")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        {!inWindow && (
          <>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={hideBar} aria-label="Hide demo bar">
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={exit} aria-label="Exit demo view">
              <X className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
    {isStale && seededOn && (
      <Alert className={`flex items-center justify-between gap-3 rounded-none border-x-0 py-2 ${TONES.waiting.bg} ${TONES.waiting.fg}`}>
        <TriangleAlert className="h-4 w-4" />
        <AlertDescription className="text-sm">{isDemoSeedSentinel(seededOn)
            ? t("stale.legacy")
            : t("stale.message", { date: formatDateDMY(seededOn) })}</AlertDescription>
        <Button size="sm" variant="outline" disabled={isResetting} onClick={() => setResetOpen(true)}>
          {t("stale.reset")}
        </Button>
      </Alert>
    )}
    </>
  );
}
