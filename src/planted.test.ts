import { expect, it } from "vitest";

// Planted on purpose, to see that a failing check holds a merge back. The next commit takes it out.
it("fails on purpose", () => {
  expect(1).toBe(2);
});
