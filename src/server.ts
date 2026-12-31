import { JSDOM } from "jsdom";
import { expect } from "vitest";

import { normalize, snapshotSerializer, trackContainer } from "./normalize.js";
import type { InputArgs } from "./types.js";

export { normalize, snapshotSerializer };

expect.addSnapshotSerializer(snapshotSerializer);

export interface RenderResult {
  /** The exact server response, including Marko's resume data. */
  readonly html: string;
  /** The parsed HTML. No DOM globals are installed and no scripts run. */
  readonly container: HTMLElement;
  debug(node?: Element | DocumentFragment): void;
}

export interface ServerTemplate {
  render(input: any): unknown;
  renderToString?(
    input: any,
    callback: (err: unknown, result: string) => void,
  ): void;
}

type Input<T extends ServerTemplate> = T extends {
  args: unknown;
  storyName: string;
}
  ? Partial<Parameters<T["render"]>[0]>
  : Parameters<T["render"]>[0];

export async function render<T extends ServerTemplate>(
  template: T | { default: T },
  ...args: InputArgs<Input<T>>
): Promise<RenderResult> {
  const html = await renderToString(
    "default" in template ? template.default : template,
    args[0] ?? {},
  );
  const { document } = new JSDOM().window;
  const container = document.createElement("div");
  // Parse as a fragment first so roots like <tr> survive outside a table.
  container.append(document.importNode(JSDOM.fragment(html), true));
  trackContainer(container, true);
  return {
    html,
    container,
    debug(node = container) {
      const div = document.createElement("div");
      const copy = normalize(node);
      div.append(...(node === container ? copy.childNodes : [copy]));
      console.log(div.innerHTML);
    },
  };
}

async function renderToString(
  template: ServerTemplate,
  input: { $global?: object },
): Promise<string> {
  if (template.renderToString) {
    return new Promise((resolve, reject) => {
      // The class runtime clears `$global` on the input it receives.
      template.renderToString!({ ...input }, (err, html) =>
        err ? reject(err) : resolve(String(html)),
      );
    });
  }
  // Marko randomizes the render ID for embeds that may share a document.
  // Each test render owns its document, so use the page default.
  const $global = { renderId: "_", ...input.$global };
  return String(await template.render({ ...input, $global }));
}
