import { useTheme } from "next-themes";
import { useEffect } from "react";
import { Toaster as Sonner, toast, useSonner } from "sonner";
import { isSampleRefusalText } from "@/features/sample/sampleToastGuard";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/** Drops any toast whose text is a raw sample refusal the moment it mounts. */
function SampleRefusalGuard() {
  const { toasts } = useSonner();
  useEffect(() => {
    for (const t of toasts) {
      if (typeof t.title === "string" || typeof t.description === "string") {
        if (isSampleRefusalText(t.title, t.description)) toast.dismiss(t.id);
      }
    }
  }, [toasts]);
  return null;
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme();

  return (
    <>
    <SampleRefusalGuard />
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
    </>
  );
};

export { Toaster, toast };
