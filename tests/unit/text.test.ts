import { describe, expect, it } from "vitest";
import {
  isValidSlug,
  markdownToPlainText,
  normalizeEmail,
  normalizeForSearch,
  plural,
  slugify,
  truncate,
} from "@/lib/text";

describe("normalizeForSearch", () => {
  it("lowercases, strips accents, collapses whitespace", () => {
    expect(normalizeForSearch("  Perché   l'Unità \n è  ")).toBe("perche l'unita e");
  });
  it("handles empty string", () => {
    expect(normalizeForSearch("")).toBe("");
  });
});

describe("slugify", () => {
  it("handles Italian accents and apostrophes", () => {
    expect(slugify("Festa dell'Unità à Poggiomarino")).toBe("festa-dellunita-a-poggiomarino");
    expect(slugify("Festa dell’Unità")).toBe("festa-dellunita");
  });
  it("collapses punctuation, emoji and trims dashes", () => {
    expect(slugify("  --Ciao!!! Mondo 🎉--  ")).toBe("ciao-mondo");
    expect(slugify("A & B / C")).toBe("a-b-c");
  });
  it("empty or symbol-only input gives empty slug", () => {
    expect(slugify("")).toBe("");
    expect(slugify("!!! 🎉")).toBe("");
  });
  it("returns text within the limit untouched", () => {
    expect(slugify("uno due", 7)).toBe("uno-due");
  });
  it("cuts on a word boundary when too long", () => {
    expect(slugify("alpha beta gamma delta", 14)).toBe("alpha-beta");
    expect(slugify("alpha beta gamma delta", 12)).toBe("alpha-beta");
  });
  it("keeps whole words when the cut lands exactly on a dash", () => {
    expect(slugify("alpha beta gamma", 10)).toBe("alpha-beta");
  });
  it("hard-cuts a single word longer than the limit", () => {
    expect(slugify("supercalifragilistico", 5)).toBe("super");
  });
  it("result is at most 80 chars by default and valid", () => {
    const s = slugify("parola ".repeat(30));
    expect(s.length).toBeLessThanOrEqual(80);
    expect(isValidSlug(s)).toBe(true);
    expect(s.endsWith("-")).toBe(false);
  });
});

describe("isValidSlug", () => {
  it("accepts valid slugs", () => {
    expect(isValidSlug("ab")).toBe(true);
    expect(isValidSlug("festa-2027")).toBe(true);
    expect(isValidSlug("a".repeat(80))).toBe(true);
  });
  it("rejects invalid slugs", () => {
    expect(isValidSlug("a")).toBe(false);
    expect(isValidSlug("a".repeat(81))).toBe(false);
    expect(isValidSlug("Festa")).toBe(false);
    expect(isValidSlug("-festa")).toBe(false);
    expect(isValidSlug("festa-")).toBe(false);
    expect(isValidSlug("fe--sta")).toBe(false);
    expect(isValidSlug("fe sta")).toBe(false);
    expect(isValidSlug("unità")).toBe(false);
    expect(isValidSlug("")).toBe(false);
  });
});

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Mario.Rossi@Example.IT ")).toBe("mario.rossi@example.it");
  });
});

describe("markdownToPlainText", () => {
  it("strips formatting, links, images and code blocks", () => {
    const md = "# Titolo\n\nTesto **grassetto** e [link](https://x.it) ![img](a.png)\n\n```js\ncode()\n```\n> citazione";
    expect(markdownToPlainText(md)).toBe("Titolo Testo grassetto e link citazione");
  });
  it("empty input", () => {
    expect(markdownToPlainText("")).toBe("");
  });
});

describe("truncate", () => {
  it("returns short text unchanged", () => {
    expect(truncate("ciao", 10)).toBe("ciao");
    expect(truncate("0123456789", 10)).toBe("0123456789");
  });
  it("cuts on a space and adds ellipsis", () => {
    expect(truncate("uno due tre quattro cinque", 20)).toBe("uno due tre quattro…");
  });
  it("hard-cuts when no good space exists", () => {
    expect(truncate("abcdefghijklmnopqrstuvwxyz", 10)).toBe("abcdefghi…");
  });
  it("result never exceeds max", () => {
    expect(truncate("uno due tre quattro cinque", 15).length).toBeLessThanOrEqual(15);
  });
});

describe("plural", () => {
  it("singular only for exactly 1", () => {
    expect(plural(1, "foto", "foto")).toBe("1 foto");
    expect(plural(1, "album", "album")).toBe("1 album");
    expect(plural(0, "evento", "eventi")).toBe("0 eventi");
    expect(plural(3, "evento", "eventi")).toBe("3 eventi");
  });
});
