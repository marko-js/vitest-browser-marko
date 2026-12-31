import {
  type Locator,
  type LocatorSelectors,
  page,
  type PrettyDOMOptions,
  server,
  utils,
} from "vitest/browser";

import ClassFlush from "./flush-class.marko";
import Flush from "./flush.marko";
import { normalize, trackContainer } from "./normalize.js";
import type { Input, InputArgs, Mountable } from "./types.js";

export { normalize, snapshotSerializer } from "./normalize.js";

const { debug, getElementLocatorSelectors } = utils;

export interface RenderOptions {
  /**
   * Element to render into. It is not appended to the document for you, and
   * `cleanup` leaves it in place. Defaults to a new `div` in `baseElement`.
   */
  container?: HTMLElement;
  /**
   * Element the returned locators search within and `debug` prints. Defaults
   * to the container. Use `document.body` to include content outside it.
   */
  baseElement?: HTMLElement;
}

// Composed stories supply their own args on mount.
type InitialInput<T extends Mountable> = T extends {
  args: unknown;
  storyName: string;
}
  ? Partial<Input<T>>
  : Input<T>;

export interface RenderResult<
  T extends Mountable = Mountable,
> extends LocatorSelectors {
  /** The element the template rendered into. */
  container: HTMLElement;
  /** The element the locators search within. */
  baseElement: HTMLElement;
  /** A locator for `container`. */
  locator: Locator;
  /** The template's tag variable, as set by its `<return>` tag. */
  readonly value: ReturnType<T["mount"]>["value"];
  /**
   * Replaces the input, or renders again with the current one when none is
   * given, and records a `marko.rerender` trace mark.
   */
  rerender(input?: Input<T>): Promise<void>;
  /** Destroys the template and records a `marko.unmount` trace mark. */
  unmount(): Promise<void>;
  /**
   * Prints the DOM of `baseElement`, or of the given elements, through
   * `normalize`.
   */
  debug(
    el?: Element | Locator | (Element | Locator)[],
    maxLength?: number,
    options?: PrettyDOMOptions,
  ): void;
  /**
   * Marko 5 class components only: events emitted after mount since the last call,
   * which this call forgets. Spy on a function passed as input otherwise.
   */
  emitted(): EmittedEvent[];
  /** Marko 5 class components only: the arguments of each `type` event. */
  emitted(type: string): unknown[][];
}

export interface EmittedEvent {
  type: string;
  args: unknown[];
}

interface ClassTemplate {
  renderSync(input: unknown): {
    appendTo(node: Node): { getComponent(): ClassComponent };
  };
}

interface ClassComponent {
  input: unknown;
  emit(type: string, ...args: unknown[]): unknown;
  once(type: string, listener: () => void): unknown;
  forceUpdate(): void;
  update(): void;
  destroy(): void;
}

interface EventRecord {
  all: EmittedEvent[];
  byType: Map<string, unknown[][]>;
}

const mounted = new Set<() => void>();
let renderId = 0;
let testIdCount = 0;

/**
 * Renders a template into the document and records a `marko.render` trace mark.
 *
 * @param template A Marko template, a module that default exports one, or
 * anything else with a template's `mount` method (eg a composed story).
 * @param input The template's input, including `$global`.
 */
export async function render<T extends Mountable>(
  template: T | { default: T },
  ...args: InputArgs<InitialInput<T>, [options?: RenderOptions]>
): Promise<RenderResult<T>>;
export async function render<T extends Mountable>(
  template: T | { default: T },
  input = {} as Input<T>,
  { container, baseElement: base }: RenderOptions = {},
): Promise<RenderResult<T>> {
  const resolved = "default" in template ? template.default : template;
  const ownsContainer = !container;
  const target =
    container ||
    (base || document.body).appendChild(document.createElement("div"));
  const baseElement = base || target;

  let instance: ReturnType<T["mount"]>;
  let events: EventRecord | undefined;
  try {
    if ("renderSync" in resolved) {
      instance = mountClassComponent(
        resolved as ClassTemplate,
        input,
        target,
        (events = { all: [], byType: new Map() }),
      ) as typeof instance;
    } else {
      // Marko 6 restarts the <id> counter on each mount. Give simultaneous
      // renders separate prefixes so labels point to the correct controls.
      const { $global } = input;
      const mountInput =
        mounted.size && $global?.renderId === undefined
          ? { ...input, $global: { ...$global, renderId: `_${++renderId}_` } }
          : input;
      instance = resolved.mount(mountInput, target) as typeof instance;
      // A composed story merges its args during mount. Subsequent updates
      // go straight to the template, bypassing that merge.
      if (
        "storyName" in resolved &&
        "args" in resolved &&
        typeof resolved.args === "object"
      ) {
        input = { ...resolved.args, ...input };
      }
    }
  } catch (err) {
    if (ownsContainer) target.remove();
    throw err;
  }

  ensureTestId(baseElement);
  ensureTestId(target);
  trackContainer(target, ownsContainer);
  const destroy = () => {
    mounted.delete(destroy);
    try {
      instance.destroy();
    } finally {
      if (ownsContainer) target.remove();
    }
  };
  mounted.add(destroy);

  function assertMounted() {
    if (!mounted.has(destroy)) {
      throw new Error("The template was already unmounted.");
    }
  }

  const locator = page.elementLocator(target);
  const result: RenderResult<T> = {
    container: target,
    baseElement,
    locator,
    get value() {
      return instance.value;
    },
    async rerender(newInput) {
      assertMounted();
      instance.update(events ? newInput : (newInput ?? input));
      if (newInput !== undefined) input = newInput;
      await mark(locator, "marko.rerender", result.rerender);
    },
    async unmount() {
      assertMounted();
      destroy();
      await mark(locator, "marko.unmount", result.unmount);
    },
    debug(el = baseElement, maxLength, options) {
      debug(
        (Array.isArray(el) ? el : [el]).flatMap((item) =>
          (item instanceof Element ? [item] : item.elements()).map((node) =>
            normalize(node),
          ),
        ),
        maxLength,
        options,
      );
    },
    // Implements both overloads, whose return types differ by `type`.
    emitted(type?: string): any {
      if (!events) {
        throw new Error(
          "emitted() records Marko 5 class component events. Pass a function as input and spy on it instead.",
        );
      }
      if (type === undefined) return events.all.splice(0);
      const args = events.byType.get(type);
      events.byType.delete(type);
      return args || [];
    },
    ...getElementLocatorSelectors(baseElement),
  };
  await mark(locator, "marko.render", render);
  return result;
}

// Vitest's locators find an element by its test id.
function ensureTestId(element: HTMLElement): void {
  const { testIdAttribute } = server.config.browser.locators;
  if (!element.hasAttribute(testIdAttribute)) {
    element.setAttribute(testIdAttribute, `__vitest_${testIdCount++}__`);
  }
}

/** Destroys every template rendered since the last cleanup. */
export function cleanup(): void {
  const errors: unknown[] = [];
  for (const destroy of mounted) {
    try {
      destroy();
    } catch (err) {
      errors.push(err);
    }
  }

  if (errors.length === 1) throw errors[0];
  if (errors.length) {
    throw new AggregateError(errors, "Multiple templates failed to destroy.");
  }
}

// Mounted before any other template, so its queued updates come first.
const onFlush = Flush.mount({}, document.createElement("div")).value;

/** Waits for Marko to apply the updates queued so far and run their effects. */
export async function tick(): Promise<void> {
  await Promise.all([new Promise<void>(onFlush), classFlush()]);
}

/** Marko 5 queues class component updates separately. */
async function classFlush(): Promise<void> {
  if (!("renderSync" in ClassFlush)) return;
  // A component can't be reused here: when another one throws, Marko leaves the
  // rest of the queue pending, and a pending component isn't queued again.
  const component = (ClassFlush as unknown as ClassTemplate)
    .renderSync({})
    .appendTo(document.createElement("div"))
    .getComponent();
  await new Promise<void>((resolve) => {
    component.once("update", resolve);
    component.forceUpdate();
  });
  component.destroy();
}

/** Records a step in Vitest's trace view at the line that called `fn`. */
async function mark(
  locator: Locator,
  name: string,
  fn: (...args: never[]) => unknown,
): Promise<void> {
  const error = new Error(name);
  Error.captureStackTrace?.(error, fn);
  await locator.mark(name, { stack: error.stack });
}

// Marko 5's own `mount` hides the component, which emitted() needs.
function mountClassComponent(
  template: ClassTemplate,
  input: Input<Mountable>,
  target: Node,
  events: EventRecord,
) {
  const component = template
    // The class runtime clears `$global` on the input it receives.
    .renderSync({ ...input })
    .appendTo(target)
    .getComponent();
  const emit = component.emit;
  component.emit = function (type, ...args) {
    events.all.push({ type, args });
    const calls = events.byType.get(type);
    if (calls) calls.push(args);
    else events.byType.set(type, [args]);
    return emit.call(this, type, ...args);
  };
  return {
    update(newInput: Input<Mountable>) {
      // A story can supply input that was never passed to render().
      if (newInput === undefined) component.forceUpdate();
      else component.input = { ...newInput };
      component.update();
    },
    destroy() {
      component.destroy();
    },
  };
}
