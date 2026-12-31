# @marko/vitest

Render [Marko](https://markojs.com) templates in [Vitest Browser Mode](https://vitest.dev/guide/browser/) and check [server output](#server-rendering) in Node.

```ts
import { render } from "@marko/vitest";
import { expect, test } from "vitest";

import Counter from "./counter.marko";

test("increments", async () => {
  const screen = await render(Counter, { initial: 1 });

  await screen.getByRole("button").click();

  await expect
    .element(screen.getByRole("button"))
    .toHaveTextContent("Count: 2");
});
```

`render` returns Vitest [locators](https://vitest.dev/api/browser/locators), so tests can use real [user events](https://vitest.dev/api/browser/interactivity) and [assertions that retry](https://vitest.dev/api/browser/assertions). Marko batches updates. A retrying `expect.element` waits for them, so tests need no `act()`, `waitFor()` or timers.

## Installation

In a Marko project, install the renderer, Vitest 5 and its Playwright provider.

```sh
npm install -D @marko/vitest @marko/vite vitest@5 @vitest/browser-playwright@5 playwright
npx playwright install chromium
```

Enable Browser Mode and register `@marko/vite` once. If your Vite config already has the plugin, add the `test` section there. In a Marko Run app, `@marko/run/vite` already includes it.

```ts
// vitest.config.ts
import marko from "@marko/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [marko()],
  test: {
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
    },
  },
});
```

Run the tests with `npx vitest run`.

## `render(template, input?, options?)`

Mounts a template into the document and records a `marko.render` mark in the [trace view](https://vitest.dev/guide/browser/trace-view).

- **`template`**: any of the following:
  - a Marko template;
  - a module that default exports a template (`await import("./x.marko")`);
  - anything else with a template's `mount` method, such as a story from `@storybook/marko`'s `composeStories`.
- **`input`**: required when the template has required inputs. Pass `$global` here too.
- **`options.container`**: the element to render into. You must add it to the document yourself, and cleanup leaves it in place.
- **`options.baseElement`**: the element the locators search within and `debug` prints. Defaults to the container created or supplied for this render. To query a dialog mounted elsewhere, use `page.getByRole("dialog")` from `vitest/browser` or pass `baseElement: document.body`.

### Render result

The result includes [locator queries](https://vitest.dev/api/browser/locators) such as `getByRole` and `getByText`, scoped to `baseElement`. It also exposes the following properties and methods.

- **`container`**: the element the template rendered into.
- **`baseElement`**: the element the locators search within.
- **`locator`**: a locator for `container`.
- **`value`**: the template's tag variable, as set by its `<return>` tag.
- **`rerender(input?)`**: replaces the input, or renders again with the current one when none is given.
- **`unmount()`**: destroys the template and removes the container it created.
- **`debug(el?, maxLength?, options?)`**: prints the DOM, [normalized](#snapshots).

### Direct DOM events and timers

For user interactions, prefer locator actions and `await expect.element(...)`. When you need to inspect an intermediate state after `dispatchEvent()` or a step through fake timers, `await tick()` waits for Marko to apply the queued updates and run their effects. It doesn't wait for the browser, so use a retrying assertion for events it sends later, such as `volumechange` or a dialog's `close`. Leave `requestAnimationFrame` on the real clock.

```ts
import { tick } from "@marko/vitest";

video.dispatchEvent(new Event("playing"));
await tick();
```

### Event handlers

Pass functions as input and spy on them:

```ts
import { vi } from "vitest";

const onChange = vi.fn();
const screen = await render(Counter, { initial: 1, onChange });
await screen.getByRole("button").click();
expect(onChange).toHaveBeenCalledWith(2);
```

For a controlled input such as `open` with an `openChange` callback, the callback asks the parent to update the value. A spy records the request. Use `rerender` to supply the parent’s response before checking the resulting DOM.

```ts
const openChange = vi.fn();
const screen = await render(Menu, { open: false, openChange });
const trigger = screen.getByRole("button", { name: "Menu" });
await trigger.click();
expect(openChange).toHaveBeenCalledWith(true);
await screen.rerender({ open: true, openChange });
await expect.element(trigger).toHaveAttribute("aria-expanded", "true");
```

### Marko 5 class components

Recording starts after the component mounts. `emitted()` returns the events since the last call as `{ type, args }` objects. `emitted(type)` returns the argument lists since the last call for that type. Reading one list leaves the others intact.

```ts
const screen = await render(Counter);
await screen.getByRole("button").click();
expect(screen.emitted("change")).toEqual([[1]]);
```

`emitted()` throws for Marko 6 templates, which take functions as input instead.

### Composed stories

A composed story supplies its own initial arguments. Pass input to override them on mount. As with a template, `rerender(input)` replaces the input.

```ts
import { composeStories } from "@storybook/marko";

import * as stories from "./counter.stories";

const { Default } = composeStories(stories);

test("default story", async () => {
  const screen = await render(Default);
  await expect.element(screen.getByRole("button")).toBeVisible();
});
```

## Server rendering

Use a [Node project](https://vitest.dev/guide/projects) for server tests so Vite compiles the HTML version of each template.

```ts
// vitest.config.ts
import marko from "@marko/vite";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [marko()],
  test: {
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: ["**/*.server.test.ts"],
        },
      },
      {
        test: {
          name: "browser",
          include: ["**/*.browser.test.ts"],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
```

Install `jsdom` as a dev dependency too.

```ts
// counter.server.test.ts
import { render } from "@marko/vitest/server";
import { expect, test } from "vitest";

import Counter from "./counter.marko";

test("renders the initial count", async () => {
  const { container } = await render(Counter, { initial: 7 });
  expect(container.querySelector("button")?.textContent).toBe("Count: 7");
  expect(container).toMatchSnapshot();
});
```

The result exposes the original `html` string and a detached `container` element, which holds the HTML parsed in an isolated document. Scripts stay inert and Node globals stay untouched. Call `debug()` to print normalized markup or `debug(element)` to inspect one subtree.

Each server render has its own document. For stable Marko 6 snapshots, `$global.renderId` defaults to `"_"`, the page render ID. An explicit render ID takes precedence.

For document structure, escaping or the resume payload, check the original string. Vitest's [file snapshots](https://vitest.dev/guide/snapshot#file-snapshots) save HTML directly.

```ts
const { html } = await render(Page);
await expect(html).toMatchFileSnapshot("./page.html");
```

## Snapshots

Importing `@marko/vitest` or `@marko/vitest/server` registers a serializer for DOM snapshots. Pass the element directly to `expect`. The serializer and `debug()` work on a copy, leaving the live DOM untouched.

- Marko 6 `<id>` values and Marko 5 component ids become `GENERATED-0`, `GENERATED-1`, … in document order. Scoped suffixes survive, so `c12-name` becomes `GENERATED-0-name`.
- References such as `for`, `aria-labelledby`, `href="#…"` and SVG `url(#…)` follow the renamed ids. Literal values such as `tabindex="1"`, colors and custom data attributes stay intact.
- The serializer removes Marko markers, resume scripts, runtime attributes and test ids added by the renderer. It merges adjacent text nodes and retains authored comments and scripts.
- Snapshotting a generated container prints its children in order. A container you supply stays visible.

An explicit `$global.renderId` outside Marko’s default numbering scheme stays visible in generated ids. Authored ids such as `step-1` stay visible. The serializer recognizes generated ids by their shape, including the random `nid-x7k-3` format from `makeup-next-id`. If you use an id that matches a generated pattern, such as `c12`, assert its exact value on the live element.

```ts
const screen = await render(Field, { label: "Name" });
expect(screen.container).toMatchInlineSnapshot(`
  <label
    id="GENERATED-0"
  >
    Name
  </label>
  <input
    aria-labelledby="GENERATED-0"
  />
`);
```

Automatic normalization applies to the container and its descendants. Use `normalize(element)` or `normalize(fragment)` to get the same copy explicitly. Snapshotting an HTML string bypasses the serializer.

Vitest's [ARIA snapshots](https://vitest.dev/guide/browser/aria-snapshots) compare roles and accessible names instead of markup.

## Cleanup

Importing `@marko/vitest` destroys every rendered template before each test. It also registers `page.render` and the snapshot normalization.

This leaves the last test's DOM on screen while you inspect a failure. Run tests that share a document sequentially. With `test.concurrent`, one test can clean up another test's DOM.

To manage these yourself, import from `@marko/vitest/pure`, call `cleanup()` when you need it, and register `snapshotSerializer` with `expect.addSnapshotSerializer`.

## Requirements

Use Vitest 5 and `@marko/vite` 7.0.2 or later with Marko 6.6 or 5.44 and later. `@marko/vite` needs Vite 8.4.5 or later. `@marko/vitest/server` needs jsdom 30 or 31.
