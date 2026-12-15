import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchRunOfShowDate } from "@/data/runOfShow";

/** The date (with show title, city and venue) behind a run of show page. */
export function useRunOfShowDate(showDateId: string | null | undefined) {
  return useQuery({
    queryKey: ["show-dates", "run-of-show", showDateId],
    enabled: !!showDateId,
    queryFn: () => fetchRunOfShowDate(supabase, { showDateId: showDateId! }),
  });
}
