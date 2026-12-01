import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** How long an arrival keeps its motion classes: the length of the accent
 *  wash (`.arrive` / `.arrive-wash` in src/index.css). */
export const ARRIVAL_MS = 3000;

/** How long an arrival keeps its "Just now" pill. Longer than the wash on
 *  purpose: the wash catches the eye at the moment it happens, the pill still
 *  answers "which one is new?" when someone looks back a few sentences later.
 *  A minute is where "just now" stops being true. */
export const JUST_NOW_MS = 60_000;

/**
 * The ids in `ids` that were NOT there on the previous render, each held for
 * `ms` milliseconds and then dropped. Drives the "this just happened" arrival
 * highlight on the Today board (`DoneForYouFeed` rows, at-risk cards): a row
 * that appears while someone is watching slides in, washes in the accent
 * colour and carries a "Just now" pill.
 *
 * Nothing counts as arrived on the first render: a board that loads (or
 * reloads, or remounts after an org switch) is not news, only a change while
 * it is on screen is. An id that leaves and comes back counts as arriving
 * again. Each arrival keeps its own clock, so a second arrival does not cut
 * the first one short.
 *
 * The comparison runs in a layout effect, not a plain effect, so the extra
 * render that flags a new id happens before the browser paints: the row never
 * shows for a frame in its settled state and then jumps back to start its
 * entrance.
 */
export function useJustArrived(ids: string[], ms = ARRIVAL_MS): Set<string> {
  const [arrived, setArrived] = useState<Set<string>>(() => new Set());
  const previous = useRef<Set<string> | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // A stable dependency for the id list: callers build `ids` inline with
  // `.map`, so the array identity changes on every render even when the ids
  // do not.
  const key = ids.join("\u0000");

  useLayoutEffect(() => {
    const current = new Set(key === "" ? [] : key.split("\u0000"));
    const before = previous.current;
    previous.current = current;
    if (before === null) return; // first render: nothing is news yet

    const fresh = [...current].filter((id) => !before.has(id));
    if (fresh.length === 0) return;

    setArrived((prev) => new Set([...prev, ...fresh]));
    for (const id of fresh) {
      const pending = timers.current.get(id);
      if (pending) clearTimeout(pending);
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          setArrived((prev) => {
            if (!prev.has(id)) return prev;
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, ms),
      );
    }
  }, [key, ms]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  return arrived;
}
