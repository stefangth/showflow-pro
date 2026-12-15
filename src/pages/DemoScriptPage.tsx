import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { DemoBar } from "@/components/demo/DemoBar";
import { DemoScriptRail } from "@/components/demo/DemoScriptRail";
import { EmptyState } from "@/components/ui/empty-state";
import { useDemo } from "@/features/demo/DemoContext";

/** The demo script in its own browser window (ROUTES.DEMO_SCRIPT), opened by the
 *  rail's "Pop out" button. The rep keeps this window off the screen share; it drives
 *  the shared app window over the demo channel (src/lib/demo/channel.ts). No AppLayout
 *  chrome and no page mini: it is an operator tool, not a module. */
export default function DemoScriptPage() {
  const { isDemoOrg } = useDemo();
  const { t } = useTranslation("demo");

  useEffect(() => {
    document.title = "Demo script";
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
      <DemoScriptRail variant="window" />
    </div>
  );
}
