import { beforeAll, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { cleanup, render, tick } from "../src";
import Counter from "./fixtures/counter.marko";
import Effect from "./fixtures/effect.marko";
import Greeting from "./fixtures/greeting.marko";
import Throws from "./fixtures/throws.marko";

test("renders into a new container in the body", async () => {
  const screen = await render(Counter);

  expect(screen.container.parentNode).toBe(document.body);
  expect(screen.baseElement).toBe(screen.container);
  await expect.element(screen.locator).toHaveTextContent("Count: 0");
  await expect.element(screen.getByRole("button")).toBeVisible();
});

test("applies updates from real user events", async () => {
  const onChange = vi.fn();
  const screen = await render(Counter, { onChange });
  const button = screen.getByRole("button");

  await button.click();
  await userEvent.keyboard("{Enter}");
  await expect.element(button).toHaveTextContent("Count: 2");
  expect(onChange.mock.calls).toEqual([[1], [2]]);
});

test("exposes the tag variable as value", async () => {
  const screen = await render(Counter, { initial: 5 });
  expect(screen.value).toBe(5);

  await screen.getByRole("button").click();
  await expect.poll(() => screen.value).toBe(6);
});

test("rerender replaces the input", async () => {
  const screen = await render(Counter, { label: "Clicks" });
  await screen.rerender({ label: "Taps" });
  await expect.element(screen.getByRole("button")).toHaveTextContent("Taps: 0");
});

test("accepts a module that default exports the template", async () => {
  const screen = await render(await import("./fixtures/counter.marko"));
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Count: 0");
});

test("rerender keeps story args and overrides until input is replaced", async () => {
  const story = {
    storyName: "Default",
    args: { label: "Story", initial: 7 },
    mount(input: Parameters<typeof Counter.mount>[0], target: Node) {
      return Counter.mount({ ...this.args, ...input }, target);
    },
  };
  const screen = await render(story, { initial: 2 });
  const button = screen.getByRole("button");
  await screen.rerender();
  await expect.element(button).toHaveTextContent("Story: 2");
  await screen.rerender({ label: "Updated" });
  await screen.rerender();
  await expect.element(button).toHaveTextContent("Updated: 2");
});

test("accepts anything with a template's mount method", async () => {
  const story = {
    mount: (input: Record<string, unknown>, reference: Node) =>
      Counter.mount({ ...input, initial: 7 }, reference),
  };
  const screen = await render(story, { label: "Story" });
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Story: 7");
});

test("passes $global through the input", async () => {
  const screen = await render(Greeting, { $global: { name: "Marko" } });
  await expect.element(screen.getByText("Hello Marko")).toBeVisible();
});

test("unmount destroys the template and removes its container", async () => {
  const log: string[] = [];
  const screen = await render(Effect, { log });
  await expect.poll(() => log).toEqual(["mount"]);

  await screen.unmount();
  expect(log).toEqual(["mount", "destroy"]);
  expect(screen.container.isConnected).toBe(false);
  await expect(screen.unmount()).rejects.toThrow("already unmounted");
  await expect(screen.rerender()).rejects.toThrow("already unmounted");
});

test("removes the container it created when mount throws", async () => {
  const before = document.body.children.length;
  await expect(render(Throws)).rejects.toThrow("render failed");
  expect(document.body.children.length).toBe(before);
});

describe("automatic cleanup", () => {
  const log: string[] = [];

  beforeAll(async () => {
    await render(Effect, { log });
  });

  test("destroys mounted templates before a test starts", async () => {
    expect(log).toEqual(["mount", "destroy"]);
    await expect.element(page.getByText("effect")).not.toBeInTheDocument();
  });
});

test("leaves a given container in place", async () => {
  const container = document.body.appendChild(
    document.createElement("section"),
  );
  const screen = await render(Counter, {}, { container });

  expect(screen.container).toBe(container);
  expect(screen.baseElement).toBe(container);
  await screen.unmount();
  expect(container.isConnected).toBe(true);
  expect(container.childNodes.length).toBe(0);
  container.remove();
});

test("renders into and searches within a given baseElement", async () => {
  const outside = document.body.appendChild(document.createElement("button"));
  outside.textContent = "Outside";
  const baseElement = document.body.appendChild(document.createElement("main"));
  const screen = await render(Counter, {}, { baseElement });

  expect(screen.container.parentNode).toBe(baseElement);
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Count: 0");

  await screen.unmount();
  expect(baseElement.childNodes.length).toBe(0);
  outside.remove();
  baseElement.remove();
});

test("cleanup destroys every template even when one destroy throws", async () => {
  const failing = {
    mount: () => ({
      value: undefined,
      update() {},
      destroy() {
        throw new Error("destroy failed");
      },
    }),
  };
  const failed = await render(failing);
  const other = await render(Counter);

  expect(cleanup).toThrow("destroy failed");
  expect(failed.container.isConnected).toBe(false);
  expect(other.container.isConnected).toBe(false);
});

test("registers page.render", async () => {
  const screen = await page.render(Counter, { initial: 3 });
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Count: 3");
});

test("emitted points Marko 6 templates at spies", async () => {
  const screen = await render(Counter);
  expect(() => screen.emitted()).toThrow("spy on it instead");
});

test("rerender without input renders again with the current input", async () => {
  const screen = await render(Counter, { label: "Clicks" });
  await screen.rerender({ label: "Taps" });
  await screen.rerender();
  await expect.element(screen.getByRole("button")).toHaveTextContent("Taps: 0");
});

test("scopes queries to a single render unless a wider base is requested", async () => {
  const first = await render(Counter, { label: "First" });
  const second = await render(Counter, { label: "Second" });
  await expect.element(first.getByRole("button")).toHaveTextContent("First: 0");
  await expect
    .element(second.getByRole("button"))
    .toHaveTextContent("Second: 0");
  expect(page.getByRole("button").elements()).toHaveLength(2);
});

test("tick waits for updates from direct DOM events and their effects", async () => {
  const log: string[] = [];
  const { container } = await render(Effect, { log });
  const button = container.querySelector("button")!;
  for (const clicks of [1, 2, 3]) {
    button.click();
    await tick();
    expect(log.at(-1)).toBe(`click ${clicks}`);
  }
});
