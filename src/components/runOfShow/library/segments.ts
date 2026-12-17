import type { RunOfShowSegment } from "@/data/runOfShow";
import type { RunOfShowViewRow } from "@/lib/runOfShow/viewModel";

/** Most rows one segment holds (save_run_of_show_segment refuses more). */
export const SEGMENT_MAX_ROWS = 30;

/** Segment names are 1 to 80 characters (save_run_of_show_segment). */
export const SEGMENT_NAME_MAX = 80;

/** Length of a set of rows: the durations of its timed items, like the sheet total. */
export function pickedSeconds(rows: readonly RunOfShowViewRow[]): number {
  return rows.reduce(
    (sum, r) =>
      r.kind === "item" && r.timed ? sum + (r.durationSeconds ?? 0) : sum,
    0,
  );
}

/** Case-insensitive match on the segment name and its row titles. */
export function matchesSegment(
  segment: RunOfShowSegment,
  query: string,
): boolean {
  const q = query.trim().toLocaleLowerCase();
  if (q === "") return true;
  return [segment.name, ...segment.rowTitles].some((s) =>
    s.toLocaleLowerCase().includes(q),
  );
}
