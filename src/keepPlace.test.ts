import { afterEach, expect, it, vi } from "vitest";
import { keepPlace } from "./keepPlace";

afterEach(() => document.body.replaceChildren());
const button = () => document.body.appendChild(document.createElement("button"));
const soon = () => new Promise((done) => setTimeout(done, 10));

it("gives the keyboard back to the button that wrote a file", async () => {
  const save = button();
  save.focus();
  const back = keepPlace();
  save.blur();
  save.disabled = true;
  back();
  await soon();
  expect(document.activeElement).toBe(document.body);
  save.disabled = false;
  await vi.waitFor(() => expect(document.activeElement).toBe(save));
});

it("leaves it where the person went meanwhile, and does not look for a button that is gone", async () => {
  const [save, other] = [button(), button()];
  save.focus();
  let back = keepPlace();
  other.focus();
  back();
  await soon();
  expect(document.activeElement).toBe(other);
  back = keepPlace();
  const focus = vi.spyOn(other, "focus");
  other.remove();
  back();
  await soon();
  expect(focus).not.toHaveBeenCalled();
});
