import { describe, expect, it } from "vitest";
import list from "../../scripts/r_runtime.json";
import { SUGGESTED_LIBRARIES } from "./scripts";

describe("what the Windows installer brings", () => {
  it("holds every library that the app suggests, each file with its fingerprint", () => {
    expect(list.asked).toEqual(SUGGESTED_LIBRARIES.map((s) => s.name));
    const names = list.libraries.map((l) => l.name);
    for (const name of list.asked) expect(names).toContain(name);
    expect(new Set(names).size).toBe(names.length);
    for (const one of [list.r, ...list.libraries]) expect(one.sha256).toMatch(/^[0-9a-f]{64}$/);
    for (const one of list.libraries) expect(one.license).not.toBe("");
  });
});
