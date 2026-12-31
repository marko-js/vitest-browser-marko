import { expect, test, vi } from "vitest";

import { normalize, render, tick } from "../../src";
import Counter from "./fixtures/counter.marko";
import Markers from "./fixtures/markers.marko";
import Timer from "./fixtures/timer.marko";

test("renders a class component and applies its updates", async () => {
  const screen = await render(Counter, { initial: 1 });
  await screen.getByRole("button").click();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Count: 2");
});

test("rerender replaces the input", async () => {
  const screen = await render(Counter, { label: "Clicks" });
  await screen.rerender({ label: "Taps" });
  await expect.element(screen.getByRole("button")).toHaveTextContent("Taps: 0");
});

test("emitted returns events since the last call", async () => {
  const screen = await render(Counter);
  const button = screen.getByRole("button");

  await button.click();
  await button.click();
  await expect.element(button).toHaveTextContent("Count: 2");

  expect(screen.emitted("change")).toEqual([
    [1, "extra"],
    [2, "extra"],
  ]);
  expect(screen.emitted("change")).toEqual([]);
  expect(screen.emitted()).toEqual([
    { type: "change", args: [1, "extra"] },
    { type: "change", args: [2, "extra"] },
  ]);
  expect(screen.emitted()).toEqual([]);
});

test("unmount destroys the component", async () => {
  const screen = await render(Counter);
  await screen.unmount();
  expect(screen.container.isConnected).toBe(false);
});

test("emitted leaves out lifecycle events", async () => {
  const screen = await render(Counter);
  await screen.rerender({ label: "Taps" });
  await screen.getByRole("button").click();
  await expect.element(screen.getByRole("button")).toHaveTextContent("Taps: 1");
  expect(screen.emitted().map((event) => event.type)).toEqual(["change"]);
});

test("rerender without input renders again with the current input", async () => {
  const screen = await render(Counter, { label: "Clicks" });
  await screen.rerender({ label: "Taps" });
  await screen.rerender();
  await expect.element(screen.getByRole("button")).toHaveTextContent("Taps: 0");
});

test("snapshots leave out scoped ids and empty text nodes", async () => {
  const screen = await render(Markers, { name: "x" });
  expect(screen.container).toMatchInlineSnapshot(`
    <div>
      <label
        id="GENERATED-0-name"
      >
        Name x
      </label>
      <input
        aria-labelledby="GENERATED-0-name"
      />
      <input
        name="GENERATED-0-choice"
        type="radio"
      />
      <a
        href="#GENERATED-0-name"
      >
        Name
      </a>
      <p>
        shown
      </p>
    </div>
  `);
});

test("snapshots do not depend on what rendered earlier", async () => {
  const first = await render(Markers, { name: "x" });
  const second = await render(Markers, { name: "x" });
  const id = (screen: typeof first) =>
    screen.container.querySelector("label")!.id;

  expect(id(first)).not.toBe(id(second));
  expect(normalize(first.container).outerHTML).toBe(
    normalize(second.container).outerHTML,
  );
});

test("keeps literal event names separate from the full event log", async () => {
  const screen = await render(Counter, { event: "*" });
  const button = screen.getByRole("button");
  await button.click();
  expect(screen.emitted("*")).toEqual([[1, "extra"]]);
  await screen.rerender({ event: "constructor" });
  await button.click();
  expect(screen.emitted("constructor")).toEqual([[2, "extra"]]);
  expect(screen.emitted().map(({ type }) => type)).toEqual([
    "*",
    "constructor",
  ]);
});

test("can reuse a frozen input", async () => {
  const input = Object.freeze({ label: "Frozen", $global: {} });
  const screen = await render(Counter, input);
  await screen.getByRole("button").click();
  await screen.rerender();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Frozen: 1");
});

test("rerender without input preserves the input supplied by a composed story", async () => {
  const story = {
    mount: Counter.mount,
    renderSync: () => Counter.renderSync({ label: "Story" }),
  };
  const screen = await render(story);
  await screen.rerender();
  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Story: 0");
});

test("tick waits for updates from a timer", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  try {
    const { container } = await render(Timer);
    vi.advanceTimersByTime(1000);
    expect(container.textContent).toBe("Waiting");
    await tick();
    expect(container.textContent).toBe("Done");
  } finally {
    vi.useRealTimers();
  }
});
