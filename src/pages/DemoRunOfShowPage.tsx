import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { DemoBar } from "@/components/demo/DemoBar";
import { RunOfShowRail } from "@/components/demo/RunOfShowRail";
import { EmptyState } from "@/components/ui/empty-state";
import { useDemo } from "@/features/demo/DemoContext";

/** The run of show in its own browser window (ROUTES.DEMO_RUN_OF_SHOW), opened by the
 *  rail's "Pop out" button. The rep keeps this window off the screen share; it drives
 *  the shared app window over the demo channel (src/lib/demo/channel.ts). No AppLayout
 *  chrome and no page mini: it is an operator tool, not a module. */
export default function DemoRunOfShowPage() {
  const { isDemoOrg } = useDemo();
  const { t } = useTranslation("demo");

  useEffect(() => {
    document.title = "Run of show";
  }, []);

  if (!isDemoOrg) {
    return (
      <EmptyState
        className="m-6"
        title={t("popout.notDemo")}
        reason="Opened outside a demo org: there is nothing to run, and the app window has its own controls."
      />
    );
  }

  return (
    <div className="flex h-screen flex-col bg-background">
      <DemoBar variant="window" />
      <RunOfShowRail variant="window" />
    </div>
  );
}
