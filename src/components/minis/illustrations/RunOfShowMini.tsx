import type { ReactNode } from 'react';
import type { Vocabulary } from '@/lib/orgKind';
import { Badge, MiniCard, MiniField, MiniRow, MiniAvatar, MiniButton, MiniWell } from '../atoms';
import { Metric } from '@/components/ui/metric';

/**
 * The four Run of show-mini illustrations, in step order:
 *   Build the order · Times follow · Start from · Share and export
 * (the artist variant reuses the same four pictures: night, times, rows with you, read only).
 * Token-only likenesses of the real editor. Copy lives in src/lib/minis.
 */
export const runOfShowArt = (vocab: Vocabulary): readonly [ReactNode, ReactNode, ReactNode, ReactNode] => [
  // 01 Build the order: rows of different kinds
  <MiniCard key="r1">
    <MiniWell label="Doors and warm-up" trailing={<Badge variant="neutral">Section</Badge>} />
    <MiniRow name="Opening number" sub="Item" trailing={<Metric className="text-eyebrow">12:00</Metric>} />
    <MiniRow name="Scene change" sub="Item" trailing={<Metric className="text-eyebrow">3:00</Metric>} />
    <MiniWell label="Lights hold on blue" trailing={<Badge variant="neutral">Note</Badge>} />
  </MiniCard>,

  // 02 Times follow: start times computed from the session start
  <MiniCard key="r2">
    <MiniField label="Session 1">
      <Metric>19:30</Metric>
    </MiniField>
    <MiniRow name="Opening number" trailing={<Metric className="text-eyebrow">19:30</Metric>} />
    <MiniRow name="Scene change" trailing={<Metric className="text-eyebrow">19:42</Metric>} />
    <MiniField label="Total">
      <Metric>1:00:00</Metric> <Badge variant="neutral">On plan</Badge>
    </MiniField>
  </MiniCard>,

  // 03 Start from: an earlier date of the same show, suggested at the same venue
  <MiniCard key="r3">
    <MiniField label={vocab.Show}>Gala Night</MiniField>
    <MiniWell label="Main Hall, 14 Mar" trailing={<Badge variant="neutral">Same venue</Badge>} />
    <MiniField label="Rows">
      <Metric>18</Metric>
    </MiniField>
    <MiniButton primary>Use this</MiniButton>
  </MiniCard>,

  // 04 Share and export
  <MiniCard key="r4">
    <MiniRow
      avatar={<MiniAvatar initials="CR" tone="bg-accent-700" />}
      name="Crew link"
      sub="Read only, no login"
      trailing={<Badge variant="neutral">Active</Badge>}
    />
    <MiniField label="Expires">
      <Metric>20 Mar</Metric>
    </MiniField>
    <MiniButton>Export PDF or CSV</MiniButton>
  </MiniCard>,
];
