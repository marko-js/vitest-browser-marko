import { expect, test } from "vitest";
import { page, server } from "vitest/browser";

import { normalize, render } from "../src";
import Counter from "./fixtures/counter.marko";

const { testIdAttribute } = server.config.browser.locators;

test("runs with the configured test id attribute", () => {
  expect(testIdAttribute).toBe("data-custom-test-id");
});

test("scopes locators with a generated test id", async () => {
  const screen = await render(Counter);
  const selector = new RegExp(
    `^internal:testid=\\[${testIdAttribute}="__vitest_\\d+__"s\\]$`,
  );

  expect(screen.locator.selector).toMatch(selector);
  expect(page.elementLocator(screen.baseElement).selector).toMatch(selector);
});

test("keeps an existing test id", async () => {
  const container = document.body.appendChild(document.createElement("div"));
  container.setAttribute(testIdAttribute, "mine");
  const screen = await render(Counter, {}, { container });

  expect(container.getAttribute(testIdAttribute)).toBe("mine");
  await expect.element(screen.getByRole("button")).toBeVisible();
  container.remove();
});

test("normalize removes only generated test ids", async () => {
  const { container } = await render(Counter);
  container.querySelector("button")!.setAttribute(testIdAttribute, "mine");
  expect(normalize(container).outerHTML).toBe(
    `<div><button ${testIdAttribute}="mine">Count: 0</button></div>`,
  );
});
