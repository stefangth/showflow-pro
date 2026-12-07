import { visibleSteps, type GetRunningModelV3, type GetRunningStepKey } from "./steps";

/**
 * A `mailto:` link with a prefilled subject and body. Both are encoded with
 * `encodeURIComponent`, never `URLSearchParams`: the latter writes a space as `+`,
 * which mail apps show literally.
 */
export function buildSetupHelpMailto(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** The visible, not-done steps across every phase, in board order. */
export function openStepKeys(model: GetRunningModelV3): GetRunningStepKey[] {
  return model.phases.flatMap((phase) => visibleSteps(phase.steps).filter((s) => !s.done).map((s) => s.key));
}
