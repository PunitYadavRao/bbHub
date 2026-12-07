import { USER_ROLES } from "@bbhub/config";
import {
  adminCampusMergeSchema,
  adminCampusModuleToggleSchema,
  adminCampusPatchSchema,
  adminLegalRevealRequestSchema,
  adminModerationActionSchema,
} from "@bbhub/contracts";
import { describe, expect, it } from "vitest";
import {
  ADMIN_ROLES,
  canOpenAdminPanel,
  isDataEditorOrStaff,
  isModeratorRole,
  isStaffRole,
  timeAgo,
} from "../lib/api";

describe("@bbhub/admin contracts & role helpers", () => {
  it("requires audit reason for campus patches, merges, modules, bulk mod, and legal reveal", () => {
    expect(USER_ROLES).toContain("campus_mod");
    expect(adminCampusPatchSchema.safeParse({ status: "live", reason: "ok" }).success).toBe(false);
    expect(
      adminCampusPatchSchema.safeParse({ status: "live", reason: "Verified 10 students" }).success,
    ).toBe(true);
    expect(
      adminCampusModuleToggleSchema.safeParse({
        moduleKey: "mess",
        enabled: true,
        config: { slots: ["breakfast", "lunch"] },
        reason: "Enable campus mess board",
      }).success,
    ).toBe(true);
    const item = { targetType: "post", targetId: "018f2b12-3c4d-7000-8000-000000000001" };
    expect(
      adminModerationActionSchema.safeParse({
        items: [item],
        action: "remove",
        reason: "Confirmed doxxing",
      }).success,
    ).toBe(true);
    expect(
      adminModerationActionSchema.safeParse({ items: [item], action: "ban", reason: "Repeat" })
        .success,
    ).toBe(false);
    expect(
      adminModerationActionSchema.safeParse({
        items: [item],
        action: "ban",
        banDays: null,
        reason: "Permanent ban",
      }).success,
    ).toBe(true);
    expect(
      adminCampusMergeSchema.safeParse({
        targetCampusId: "018f2b12-3c4d-7000-8000-000000000001",
        reason: "Duplicate AISHE row merged into primary ROR entity",
      }).success,
    ).toBe(true);
    expect(
      adminModerationActionSchema.safeParse({
        items: Array.from({ length: 51 }, () => item),
        action: "hide",
        reason: "Coordinated spam wave",
      }).success,
    ).toBe(false);
    expect(
      adminLegalRevealRequestSchema.safeParse({
        targetType: "post",
        targetId: "018f2b12-3c4d-7000-8000-000000000001",
        legalReference: "SUBPOENA-2026-1234",
        reason: "Valid court subpoena order #1234",
      }).success,
    ).toBe(true);
  });

  it("enforces role helpers and relative timestamps consistently", () => {
    expect(ADMIN_ROLES.has("super_admin")).toBe(true);
    expect(ADMIN_ROLES.has("campus_mod")).toBe(true);
    expect(ADMIN_ROLES.has("user")).toBe(false);

    expect(isStaffRole("super_admin")).toBe(true);
    expect(isStaffRole("staff")).toBe(true);
    expect(isStaffRole("data_editor")).toBe(false);
    expect(isStaffRole("campus_mod")).toBe(false);

    expect(isDataEditorOrStaff("data_editor")).toBe(true);
    expect(isDataEditorOrStaff("campus_mod")).toBe(false);

    expect(isModeratorRole("campus_mod")).toBe(true);
    expect(isModeratorRole("data_editor")).toBe(false);

    const twoMinsAgo = new Date(Date.now() - 125_000).toISOString();
    expect(timeAgo(twoMinsAgo)).toBe("2m ago");
  });

  it("opens the dashboard only for active accounts with an admin role", () => {
    expect(canOpenAdminPanel(null)).toBe(false);
    expect(canOpenAdminPanel({ role: "user", status: "active" })).toBe(false);
    expect(canOpenAdminPanel({ role: "staff", status: "shadowbanned" })).toBe(false);
    expect(canOpenAdminPanel({ role: "staff", status: "limited" })).toBe(false);
    expect(canOpenAdminPanel({ role: "campus_mod", status: "active" })).toBe(true);
    expect(canOpenAdminPanel({ role: "super_admin", status: "active" })).toBe(true);
  });
});
