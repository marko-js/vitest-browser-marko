import type { SnapshotSerializer } from "vitest";

// Empty text separators, class component and fragment boundaries, and
// resumable node markers emitted by the tags runtime.
const marker = /^(?:$|[MF][#/^]|M_[\w$]*[!#$%&'()*+,[\]{}|])/;
const resumeScript = /^(?:\$(?:MC|M_C)\s*=|M\.[\w$]+\.[bejrsw]\b)/;
const tagsId = /^[cs]M_(?:[0-9]+_)?[0-9a-z]+(?=-|$)/;
// Everything rendered into, and those of them made here, whose snapshots
// print only their contents.
const containers = new WeakSet<Node>();
const wrappers = new WeakSet<Node>();

function isResumeScript(code: string): boolean {
  // Class component data and subsequent Tags stream flushes.
  if (resumeScript.test(code)) return true;
  // Both Tags walkers install the render on self. Names and whitespace
  // differ between debug and optimized output.
  return (
    code.startsWith("(") &&
    code.includes(".createTreeWalker(") &&
    /(?:\bself\.[\w$]+\|\|=\{\},\d+\)|\(self\[\w+\]\s*\|\|=)/.test(code)
  );
}

export function trackContainer(
  container: HTMLElement,
  isWrapper: boolean,
): void {
  containers.add(container);
  if (isWrapper) wrappers.add(container);
}

// Only ID references should follow a renamed id. Values such as tabindex="1"
// and fill="#c12" are meaningful even when the document has a matching id.
const idReferences = new Set([
  "aria-activedescendant",
  "aria-controls",
  "aria-describedby",
  "aria-details",
  "aria-errormessage",
  "aria-flowto",
  "aria-labelledby",
  "aria-owns",
  "commandfor",
  "for",
  "form",
  "headers",
  "interestfor",
  "itemref",
  "list",
  "popovertarget",
]);
const urlReferences = new Set([
  "clip-path",
  "cursor",
  "fill",
  "filter",
  "marker",
  "marker-end",
  "marker-mid",
  "marker-start",
  "mask",
  "stroke",
  "style",
]);
let inertDocument: Document | undefined;

/**
 * Returns a copy of `node` without Marko's implementation details: comment
 * markers and generated test ids are removed, adjacent text is merged, and
 * generated ids become `GENERATED-0`, `GENERATED-1`, … in document order,
 * along with references to them. Marko 6 `<id>` values (`cM_0`) and Marko 5
 * component ids and `:scoped` values (`c12-name`) keep any suffix after the
 * generated part. Other ids are left alone unless they match the random
 * id format used by makeup-next-id.
 */
export function normalize<T extends Element | DocumentFragment>(node: T): T {
  // A copy in an inert document loads no images or other resources.
  const clone = (inertDocument ||=
    node.ownerDocument.implementation.createHTMLDocument("")).importNode(
    node,
    true,
  );
  const ids = new Map<string, string>();
  const replaceId = (value: string) => {
    const base = generatedId(value);
    if (!base) return value;
    let generated = ids.get(base);
    if (!generated) ids.set(base, (generated = `GENERATED-${ids.size}`));
    return generated + value.slice(base.length);
  };
  const references: Attr[] = [];
  visit(clone);
  function visit(clone: Element | DocumentFragment) {
    const walker = clone.ownerDocument.createTreeWalker(
      clone,
      129 /* SHOW_ELEMENT | SHOW_COMMENT */,
    );
    let current: Node | null = clone;
    while (current) {
      const item: Node = current;
      current = walker.nextNode();
      if (item.nodeType === 8) {
        if (marker.test(item.nodeValue || ""))
          item.parentNode?.removeChild(item);
      } else if (item.nodeType === 1) {
        const element = item as Element;
        if (
          element.localName === "script" &&
          !element.hasAttribute("src") &&
          isResumeScript(element.textContent || "")
        ) {
          element.remove();
          continue;
        }
        // Named controls can shadow any form property, including attributes.
        const attrs: NamedNodeMap =
          element.localName === "form"
            ? Reflect.get(Object.getPrototypeOf(element), "attributes", element)
            : element.attributes;
        for (let i = 0; i < attrs.length; i++) {
          const attr = attrs[i];
          const { name, value } = attr;
          if (
            /^data-(w-|widget$|marko(-|$))/.test(name) ||
            /^__vitest_\d+__$/.test(value)
          ) {
            attrs.removeNamedItem(name);
            i--;
          } else if (name === "id") {
            attr.value = replaceId(value);
          } else {
            references.push(attr);
          }
        }
        if (element.localName === "template" && "content" in element) {
          visit((element as HTMLTemplateElement).content);
        }
      }
    }
    clone.normalize();
  }

  // Resolve references after collecting ids, including forward references.
  for (const attr of references) {
    const { name, value } = attr;
    let updated: string;
    if (idReferences.has(name)) {
      updated = value.replace(/\S+/g, replaceId);
    } else if (name === "name") {
      // Marko 5 radio groups can use name:scoped without a matching id.
      updated = replaceId(value);
    } else if (name === "href" || name === "xlink:href" || name === "usemap") {
      if (!value.startsWith("#")) continue;
      updated = "#" + replaceId(value.slice(1));
    } else if (urlReferences.has(name)) {
      // Keep quotes and whitespace around local url(#id) references.
      updated = value.replace(
        /(\burl\(\s*(["']?)#)([^\s"')]+)(?=\2\s*\))/gi,
        (_, prefix, _quote, id) => prefix + replaceId(id),
      );
    } else continue;
    if (updated !== value) attr.value = updated;
  }

  return clone;
}

/**
 * Normalizes rendered subtrees and prints the contents of synthetic roots.
 */
export const snapshotSerializer: SnapshotSerializer = {
  test(val) {
    if (val?.nodeType !== 1) return false;
    // Copies made by `normalize` are detached, so they never match.
    for (let node: Node | null = val; node; node = node.parentNode) {
      if (containers.has(node)) return true;
    }
    return false;
  },
  serialize(val, config, indentation, depth, refs, printer) {
    const copy = normalize(val);
    if (wrappers.has(val)) {
      return Array.from(copy.childNodes, (child) =>
        printer(child, config, indentation, depth, refs),
      ).join("\n");
    }
    return printer(copy, config, indentation, depth, refs);
  },
};

/** Match generated prefixes, leaving authored ids such as step-1 visible. */
function generatedId(value: string): string | undefined {
  // Marko 5: a component id from a counter (`c12`), which also starts nested
  // component ids and `:scoped` values (`c12-name`).
  const marko5 = /^[cs]\d+(?=-|$)/.exec(value);
  if (marko5) return marko5[0];

  // Marko 6 uses a base-36 counter after the runtime and render ids.
  // The render id is `_` by default or `_N_` for additional mounts.
  const marko6 = tagsId.exec(value);
  if (marko6) return marko6[0];

  // makeup-next-id generates a random three-character segment per page load.
  if (/^nid-[a-z][a-z0-9]{2}-\d+$/.test(value)) return value;
}
