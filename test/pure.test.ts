import { beforeAll, expect, test } from "vitest";
import { page } from "vitest/browser";

import { cleanup, render } from "../src/pure";
import Counter from "./fixtures/counter.marko";

beforeAll(async () => {
  await render(Counter, { label: "Pure" });
});

test("leaves setup renders mounted until manual cleanup", async () => {
  expect(page.render).toBeUndefined();
  const button = page.getByRole("button", { name: "Pure: 0" });
  await expect.element(button).toBeInTheDocument();

  cleanup();
  await expect.element(button).not.toBeInTheDocument();
});
