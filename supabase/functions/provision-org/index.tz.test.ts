// Workspace time zone on provisioning: optional, validated, default Europe/Berlin.
import { assertEquals } from "../_shared/test-asserts.ts";
import { handle } from "./index.ts";
import { makeFakeDeps, makeRequest } from "../_shared/testing.ts";

const body = { name: "Acme", slug: "acme", admin_email: "a@acme.com", role: "admin", app_origin: "https://app.test" };

// ── Workspace time zone (optional, default Europe/Berlin) ──

function tzDeps() {
  return makeFakeDeps({
    authUser: { id: "u1" },
    tables: { platform_admins: { data: { user_id: "u1" }, error: null } },
    rpcs: { provision_org: { data: { org_id: "org-9", token: "tok-9" }, error: null } },
    usersById: {},
    generateLinkResult: { data: { properties: { action_link: "https://app.test/reset-password?redirect=x" } }, error: null },
  });
}
const orgUpdates = (calls: Array<{ table: string; method: string; args: unknown[] }>) =>
  calls.filter((c) => c.table === "organizations" && c.method === "update").map((c) => c.args[0]);

Deno.test("provision-org: stores a given time_zone on the new org", async () => {
  const { deps, calls } = tzDeps();
  const res = await handle(makeRequest({ headers: { Authorization: "Bearer x" }, body: { ...body, time_zone: "Europe/London" } }), deps);
  assertEquals(res.status, 200);
  assertEquals(orgUpdates(calls), [{ time_zone: "Europe/London" }]);
  const eq = calls.find((c) => c.table === "organizations" && c.method === "eq");
  assertEquals(eq?.args, ["id", "org-9"]);
});

Deno.test("provision-org: no time_zone (or Berlin) leaves the column default, no extra write", async () => {
  for (const extra of [{}, { time_zone: "Europe/Berlin" }]) {
    const { deps, calls } = tzDeps();
    const res = await handle(makeRequest({ headers: { Authorization: "Bearer x" }, body: { ...body, ...extra } }), deps);
    assertEquals(res.status, 200);
    assertEquals(orgUpdates(calls), []);
  }
});

Deno.test("provision-org: 400 on an unknown time_zone, before anything is created", async () => {
  for (const time_zone of ["Mars/Base", 42, ""]) {
    const { deps, calls } = tzDeps();
    const res = await handle(makeRequest({ headers: { Authorization: "Bearer x" }, body: { ...body, time_zone } }), deps);
    assertEquals(res.status, 400, String(time_zone));
    assertEquals((await res.json()).error, "Invalid time zone");
    assertEquals(calls.some((c) => c.table === "rpc:provision_org"), false);
  }
});
