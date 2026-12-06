import { describe, expect, it } from "vitest";
import { extractUserRoles, getVisibleNavGroups } from "@/lib/navigation";

describe("Role-derived sidebar navigation", () => {
  it("derives Ward Officer allowed groups without Integrity, Audit log, or Catalogue", () => {
    const groups = getVisibleNavGroups(["WARD_OFFICER"]);
    const itemIds = groups.flatMap((g) => g.items.map((i) => i.id));

    expect(itemIds).toContain("overview");
    expect(itemIds).toContain("inbox");
    expect(itemIds).toContain("reviewQueue");
    expect(itemIds).toContain("users");
    expect(itemIds).toContain("devices");

    expect(itemIds).not.toContain("flags");
    expect(itemIds).not.toContain("audits");
    expect(itemIds).not.toContain("auditLog");
    expect(itemIds).not.toContain("catalogue");
    expect(itemIds).not.toContain("settings");
  });

  it("derives Auditor read-only sections without Review queue or Administration", () => {
    const groups = getVisibleNavGroups(["AUDITOR"]);
    const itemIds = groups.flatMap((g) => g.items.map((i) => i.id));

    expect(itemIds).toContain("overview");
    expect(itemIds).toContain("inbox");
    expect(itemIds).toContain("flags");
    expect(itemIds).toContain("audits");
    expect(itemIds).toContain("auditLog");

    expect(itemIds).not.toContain("reviewQueue");
    expect(itemIds).not.toContain("users");
    expect(itemIds).not.toContain("settings");
  });

  it("deduplicates roles from user assignments", () => {
    const roles = extractUserRoles([{ role: "WARD_OFFICER" }, { role: "WARD_OFFICER" }]);
    expect(roles).toEqual(["WARD_OFFICER"]);
  });
});
