import { describe, expect, it } from "vitest";
import { investedSockGroupCount } from "@/lib/investedGroups";
import type { WardrobeItem } from "@/types/wardrobe";

function makeItem(overrides: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: "item-1",
    title: "Midnight Navy Chinos",
    category: "Bottoms",
    garmentType: "chinos",
    colorName: "Midnight Navy",
    colorHex: "#1E2A38",
    season: "Year-Round",
    status: "Need",
    notes: "Tapered cotton twill",
    ...overrides,
  };
}

describe("investedSockGroupCount", () => {
  it("excludes plain non-sock items entirely", () => {
    const items: WardrobeItem[] = [
      makeItem({ status: "Owned" }),
      makeItem({ status: "Need" }),
      makeItem({
        garmentType: "crew-socks",
        title: "Crew Socks",
        status: "Need",
        ownedCount: 2,
        targetCount: 5,
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(1);
  });

  it("excludes a Need sock group with zero owned pairs", () => {
    const items: WardrobeItem[] = [
      makeItem({
        garmentType: "crew-socks",
        title: "Crew Socks",
        status: "Need",
        ownedCount: 0,
        targetCount: 5,
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(0);
  });

  it("excludes a Need sock group with no recorded counts", () => {
    const items: WardrobeItem[] = [
      makeItem({
        garmentType: "no-show-socks",
        title: "No-Show Socks",
        status: "Need",
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(0);
  });

  it("counts a Need sock group holding owned pairs as invested (#109)", () => {
    // A 2/5 Need group is partially bought capital — status alone must
    // never read it as unbought.
    const items: WardrobeItem[] = [
      makeItem({
        garmentType: "crew-socks",
        title: "Crew Socks",
        status: "Need",
        ownedCount: 2,
        targetCount: 5,
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(1);
  });

  it("counts one group per invested sock item across sock types", () => {
    const items: WardrobeItem[] = [
      makeItem({
        garmentType: "dress-socks",
        title: "Dress Socks",
        status: "Need",
        ownedCount: 1,
        targetCount: 3,
      }),
      makeItem({
        garmentType: "boot-socks",
        title: "Boot Socks",
        status: "Need",
        ownedCount: 4,
        targetCount: 4,
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(2);
  });

  it("excludes Owned and Upgrade sock groups", () => {
    const items: WardrobeItem[] = [
      makeItem({
        garmentType: "crew-socks",
        title: "Crew Socks",
        status: "Owned",
        ownedCount: 5,
        targetCount: 5,
      }),
      makeItem({
        garmentType: "dress-socks",
        title: "Dress Socks",
        status: "Upgrade",
        ownedCount: 1,
        targetCount: 3,
      }),
    ];

    expect(investedSockGroupCount(items)).toBe(0);
  });

  it("reads an empty wardrobe as zero invested groups", () => {
    expect(investedSockGroupCount([])).toBe(0);
  });
});
