import { formatClockIn } from '@/lib/dates';
import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { StatusPill } from '@/components/ui/status-pill';
import { Switch } from '@/components/ui/switch';
import { useViewerZone } from '@/hooks/useWorkspaceZone';
import { MARK, WithMetric } from '../live/WithMetric';

/** While tracking, "Updated" re-reads the clock this often. */
export const FOLLOW_LIVENESS_MS = 5_000;

/** The Updated line. It owns the 5 s tick, so only this leaf re-renders, and only while tracking. */
function UpdatedLine({ updatedAt, tracking, zone }: { updatedAt: Date; tracking: boolean; zone: string }) {
  const { t } = useTranslation('runOfShow');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!tracking) return;
    const id = setInterval(() => setNow(Date.now()), FOLLOW_LIVENESS_MS);
    return () => clearInterval(id);
  }, [tracking]);
  const shown = tracking ? new Date(Math.max(now, updatedAt.getTime())) : updatedAt;
  return (
    <p className="m-0 text-caption text-muted-foreground">
      <WithMetric text={t('follow.updated', { time: MARK })} value={formatClockIn(zone, shown, true)} size="inline" />
    </p>
  );
}

/**
 * The bottom of a follow view: the Follow switch and when the view last heard from the server,
 * in the viewer's own zone. While a poll is failing it says Reconnecting instead
 * (approval item A, built as proposed).
 */
export function FollowFooter({
  follow,
  onFollowChange,
  updatedAt,
  reconnecting,
  tracking = false,
  viewerZone,
}: {
  follow: boolean;
  onFollowChange: (v: boolean) => void;
  updatedAt: Date | null;
  reconnecting: boolean;
  /** Show the clock, ticking, instead of the last read (staff on a live channel). */
  tracking?: boolean;
  /** Defaults to the signed in viewer's zone, else this device's. */
  viewerZone?: string;
}) {
  const { t } = useTranslation('runOfShow');
  const id = useId();
  const fallbackZone = useViewerZone();
  const zone = viewerZone ?? fallbackZone;

  return (
    <div className="flex items-center gap-3 border-t border-border bg-card px-4 py-3">
      <div className="flex items-center gap-2">
        <Switch id={id} checked={follow} onCheckedChange={onFollowChange} />
        <Label htmlFor={id} className="text-body font-normal">
          {t('follow.follow')}
        </Label>
      </div>
      <div className="ml-auto">
        {reconnecting ? (
          <StatusPill tone="neutral">{t('follow.reconnecting')}</StatusPill>
        ) : (
          updatedAt && <UpdatedLine updatedAt={updatedAt} tracking={tracking} zone={zone} />
        )}
      </div>
    </div>
  );
}
