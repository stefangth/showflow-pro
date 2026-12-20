import { AlertTriangle } from "lucide-react";
import { TONES } from "@/components/ui/tones";
import { cn } from "@/lib/utils";

/** The amber summary line at the top of a hire order when its own values no longer
 *  match the linked show date or artist. */
export function OrderMismatchNotice({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={cn("flex items-start gap-2 rounded-field px-3 py-2.5 text-sm", TONES.waiting.bg, className)}
    >
      <AlertTriangle aria-hidden className={cn("mt-0.5 h-4 w-4 shrink-0", TONES.waiting.fg)} />
      <div className="min-w-0 text-foreground">{children}</div>
    </div>
  );
}

/** The small amber mark beside a value that differs, plus the line under it. */
export function MismatchNote({ text, action }: { text: string; action?: React.ReactNode }) {
  return (
    <p className={cn("mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs", TONES.waiting.fg)}>
      <AlertTriangle aria-hidden className="h-3 w-3 shrink-0" />
      <span>{text}</span>
      {action}
    </p>
  );
}
