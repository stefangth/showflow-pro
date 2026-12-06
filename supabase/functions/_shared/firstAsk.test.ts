import { assertEquals } from "./test-asserts.ts";
import { makeFakeDeps } from "./testing.ts";
import { hasAskedAnyone } from "./firstAsk.ts";

const ROW = { data: [{ id: "x" }], error: null };
const NONE = { data: [], error: null };

Deno.test("hasAskedAnyone: no bookings and no audit rows -> false", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: NONE, booking_audit_log: NONE } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1"), false);
});

Deno.test("hasAskedAnyone: one booking -> true", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: ROW, booking_audit_log: NONE } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1"), true);
});

Deno.test("hasAskedAnyone: one audit row -> true", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: NONE, booking_audit_log: ROW } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1"), true);
});

Deno.test("hasAskedAnyone: bookings read error -> true (fail open)", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: { data: null, error: { message: "boom" } }, booking_audit_log: NONE } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1"), true);
});

Deno.test("hasAskedAnyone: audit read error -> true (fail open)", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: NONE, booking_audit_log: { data: null, error: { message: "boom" } } } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1"), true);
});

Deno.test("hasAskedAnyone: onError 'closed' -> a bookings read error returns false", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: { data: null, error: { message: "boom" } }, booking_audit_log: NONE } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1", { onError: "closed" }), false);
});

Deno.test("hasAskedAnyone: onError 'closed' -> an audit read error returns false", async () => {
  const { deps } = makeFakeDeps({ tables: { bookings: NONE, booking_audit_log: { data: null, error: { message: "boom" } } } });
  assertEquals(await hasAskedAnyone(deps.admin, "org-1", { onError: "closed" }), false);
});
