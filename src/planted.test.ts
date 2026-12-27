// A fault on purpose, to see that it stops the merge. The next commit takes it away.
test("a planted fault", () => expect(1).toBe(2));
