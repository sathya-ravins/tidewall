import { describe, expect, it } from "vitest";
import { colourFor, peersFrom, PRESENCE_COLOURS, randomName } from "../src/presence.ts";

const valid = { name: "Neon Fox", colour: "#1f4bff", cursor: { x: 1, y: 2 } };

describe("presence", () => {
  it("lists other peers in client order and leaves out ourselves", () => {
    const states = new Map<number, unknown>([
      [9, valid],
      [3, { ...valid, name: "Turbo Koi" }],
      [5, { ...valid, name: "Me" }],
    ]);
    expect(peersFrom(states, 5).map((p) => [p.clientId, p.name])).toEqual([
      [3, "Turbo Koi"],
      [9, "Neon Fox"],
    ]);
  });

  it("skips states that fail validation", () => {
    const states = new Map<number, unknown>([
      [1, { name: "", colour: "#000000", cursor: null }],
      [2, { name: "ok", colour: "blue", cursor: null }],
      [3, {}],
    ]);
    expect(peersFrom(states, 99)).toEqual([]);
  });

  it("gives each client a stable colour from the palette", () => {
    expect(colourFor(7)).toBe(colourFor(7));
    expect(PRESENCE_COLOURS).toContain(colourFor(123456));
  });

  it("makes a two-word name", () => {
    expect(randomName(() => 0)).toBe("Pixel Fox");
    expect(randomName(() => 0.99)).toBe("Cosmic Koi");
  });
});
