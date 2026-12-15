import { formatDuration } from './timing';

const MAX_SECONDS = 86400;

/**
 * Parses typed duration input into seconds. Whole minutes ("90"), "m:ss" ("1:30")
 * or "h:mm:ss" ("1:02:03"). Returns null for anything invalid or above 24 hours.
 */
export function parseDurationInput(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(:\d+){0,2}$/.test(trimmed)) return null;
  const parts = trimmed.split(':').map(Number);
  let seconds: number;
  if (parts.length === 1) {
    seconds = parts[0] * 60;
  } else if (parts.length === 2) {
    const [m, s] = parts;
    if (s > 59) return null;
    seconds = m * 60 + s;
  } else {
    const [h, m, s] = parts;
    if (m > 59 || s > 59) return null;
    seconds = h * 3600 + m * 60 + s;
  }
  if (!Number.isFinite(seconds) || seconds > MAX_SECONDS) return null;
  return seconds;
}

/** Inverse of parseDurationInput, used to prefill the input. */
export function formatDurationInput(seconds: number): string {
  return formatDuration(seconds);
}
