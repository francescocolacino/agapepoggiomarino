import { describe, expect, it } from "vitest";
import {
  ALLOWED_TRANSITIONS,
  DETAIL_STATUSES,
  EVENT_STATUSES,
  HOME_STATUSES,
  LISTED_STATUSES,
  canDelete,
  canTransition,
  isListed,
  isPubliclyReachable,
  isSlugEditable,
} from "@/lib/event-rules";

describe("canTransition", () => {
  it("BOZZA can only go to PUBBLICATO", () => {
    expect(canTransition("BOZZA", "PUBBLICATO")).toBe(true);
    expect(canTransition("BOZZA", "ANNULLATO")).toBe(false);
    expect(canTransition("BOZZA", "RINVIATO")).toBe(false);
    expect(canTransition("BOZZA", "ARCHIVIATO")).toBe(false);
  });
  it("same status is always allowed", () => {
    for (const s of EVENT_STATUSES) expect(canTransition(s, s)).toBe(true);
  });
  it("PUBBLICATO can go anywhere", () => {
    for (const s of EVENT_STATUSES) expect(canTransition("PUBBLICATO", s)).toBe(true);
  });
  it("ANNULLATO cannot become RINVIATO directly", () => {
    expect(canTransition("ANNULLATO", "RINVIATO")).toBe(false);
  });
  it("ARCHIVIATO only to PUBBLICATO or BOZZA", () => {
    expect(canTransition("ARCHIVIATO", "PUBBLICATO")).toBe(true);
    expect(canTransition("ARCHIVIATO", "BOZZA")).toBe(true);
    expect(canTransition("ARCHIVIATO", "ANNULLATO")).toBe(false);
    expect(canTransition("ARCHIVIATO", "RINVIATO")).toBe(false);
  });
  it("table covers every status", () => {
    expect(Object.keys(ALLOWED_TRANSITIONS).sort()).toEqual([...EVENT_STATUSES].sort());
  });
});

describe("canDelete / slug / visibility", () => {
  it("only BOZZA can be deleted", () => {
    for (const s of EVENT_STATUSES) expect(canDelete(s)).toBe(s === "BOZZA");
  });
  it("slug editable only when never published", () => {
    expect(isSlugEditable(null)).toBe(true);
    expect(isSlugEditable(new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });
  it("listed and reachable statuses", () => {
    expect(isListed("BOZZA")).toBe(false);
    expect(isListed("ARCHIVIATO")).toBe(false);
    expect(isListed("ANNULLATO")).toBe(true);
    expect(isPubliclyReachable("ARCHIVIATO")).toBe(true);
    expect(isPubliclyReachable("BOZZA")).toBe(false);
  });
  it("status groups", () => {
    expect([...LISTED_STATUSES]).toEqual(["PUBBLICATO", "ANNULLATO", "RINVIATO"]);
    expect([...HOME_STATUSES]).not.toContain("ANNULLATO");
    expect([...DETAIL_STATUSES]).toContain("ARCHIVIATO");
  });
});
