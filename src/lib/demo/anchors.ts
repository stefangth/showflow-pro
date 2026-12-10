/**
 * Named spots a demo highlight can point at. Pages mark them with
 * `{...anchorProps(name, ids)}`; scenes and cues name them in `scenes.ts`.
 * Outside a demo org nothing reads these attributes.
 * Spec: docs/superpowers/specs/2026-12-04-demo-highlights-design.md
 */
export const DEMO_ANCHORS = [
  'today.header',
  'today.feed',
  'today.feedRow',
  'today.atRisk',
  'nav.bell',
  'nav.contracts',
  'demo.outbox',
  'bookings.needsYou',
  'availability.asks',
  'settings.responseWindow',
] as const;

export type DemoAnchor = (typeof DEMO_ANCHORS)[number];

export interface DemoAnchorProps {
  'data-demo-anchor': DemoAnchor;
  'data-demo-ids'?: string;
}

export function isDemoAnchor(value: unknown): value is DemoAnchor {
  return typeof value === 'string' && (DEMO_ANCHORS as readonly string[]).includes(value);
}

/** Attributes for one anchored element; `ids` narrows a row among many. */
export function anchorProps(anchor: DemoAnchor, ids?: readonly string[]): DemoAnchorProps {
  const props: DemoAnchorProps = { 'data-demo-anchor': anchor };
  if (ids && ids.length > 0) props['data-demo-ids'] = ids.join(' ');
  return props;
}
