import { describe, expect, it } from "vitest";
import { PERMISSIONS, can, type Permission } from "@/lib/permissions";

const all = Object.keys(PERMISSIONS) as Permission[];
const adminOnly: Permission[] = [
  "newsletter:send",
  "settings:manage",
  "users:manage",
  "audit:read",
  "newsletter:subscribers",
];

describe("can", () => {
  it("ADMIN can everything", () => {
    for (const p of all) expect(can("ADMIN", p)).toBe(true);
  });
  it.each(adminOnly)("EDITOR cannot %s", (p) => {
    expect(can("EDITOR", p)).toBe(false);
  });
  it("EDITOR can manage content and draft newsletters", () => {
    expect(can("EDITOR", "content:manage")).toBe(true);
    expect(can("EDITOR", "newsletter:draft")).toBe(true);
  });
  it("null and undefined role can nothing", () => {
    for (const p of all) {
      expect(can(null, p)).toBe(false);
      expect(can(undefined, p)).toBe(false);
    }
  });
  it("unknown role string can nothing", () => {
    for (const p of all) expect(can("GUEST" as never, p)).toBe(false);
  });
});
