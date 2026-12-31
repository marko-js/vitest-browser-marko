import { expect, test, vi } from "vitest";

import { normalize, render } from "../src";
import Markers from "./fixtures/markers.marko";

test("preserves forms when control names shadow DOM properties", () => {
  const div = document.createElement("div");
  div.innerHTML =
    '<form id="edit"><input type="hidden" name="id"><input name="attributes"><input name="getAttribute"></form><form><input name="id"></form>';
  expect(normalize(div).innerHTML).toBe(div.innerHTML);
});

test("normalizes nested template contents without changing the original", () => {
  const template = document.createElement("template");
  template.innerHTML = '<label for="sM_1">A<!---->B</label><input id="sM_1">';
  const copy = normalize(template);
  expect(copy.innerHTML).toBe(
    '<label for="GENERATED-0">AB</label><input id="GENERATED-0">',
  );
  expect(template.content.querySelector("input")!.id).toBe("sM_1");
});

test("shares id numbering and forward references across template boundaries", () => {
  const div = document.createElement("div");
  div.innerHTML =
    '<b id="cM_1"></b><template><input aria-labelledby="cM_2"><template><b id="cM_3"></b></template></template>' +
    '<label id="cM_2"></label><button interestfor="cM_3"></button>';
  expect(normalize(div).innerHTML).toBe(
    '<b id="GENERATED-0"></b><template><input aria-labelledby="GENERATED-2"><template><b id="GENERATED-1"></b></template></template>' +
      '<label id="GENERATED-2"></label><button interestfor="GENERATED-1"></button>',
  );
});

test("snapshots leave out Marko's markers and generated ids", async () => {
  const screen = await render(Markers, { name: "x" });
  expect(screen.container).toMatchInlineSnapshot(`
    <label
      id="GENERATED-0"
    >
      Name x
    </label>
    <input
      aria-labelledby="GENERATED-0"
    />
    <a
      href="#GENERATED-0"
    >
      Name
    </a>
    <p
      id="step-1"
    >
      shown
    </p>
    <li>
      a
    </li>
    <li>
      b
    </li>
  `);
});

test("a snapshot of part of a template renames the ids it refers to", async () => {
  const screen = await render(Markers, { name: "x" });
  expect(screen.getByRole("textbox").element()).toMatchInlineSnapshot(`
    <input
      aria-labelledby="GENERATED-0"
    />
  `);
});

test("normalize copies the DOM and leaves the rendered DOM alone", async () => {
  const screen = await render(Markers, { name: "x" });
  const html = screen.container.innerHTML;

  normalize(screen.container);

  expect(html).toContain("<!---->");
  expect(screen.container.innerHTML).toBe(html);
});

test("debug prints normalized DOM", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const screen = await render(Markers, { name: "x" });

  screen.debug();
  screen.debug(screen.getByRole("textbox"));

  const [[all], [input]] = log.mock.calls;
  log.mockRestore();
  // The output is colored, so match the values alone.
  expect(all).toContain("GENERATED-0");
  expect(all).not.toContain("cM_");
  expect(all).not.toContain("<!--");
  expect(input).toContain("GENERATED-0");
});

test("DOM outside rendered templates is printed as is", async () => {
  await render(Markers, { name: "x" });
  const el = document.body.appendChild(document.createElement("p"));
  el.id = "cM_0";
  el.append(document.createComment("kept"));

  try {
    expect(el).toMatchInlineSnapshot(`
      <p
        id="cM_0"
      >
        <!--kept-->
      </p>
    `);
  } finally {
    el.remove();
  }
});

test("normalize keeps what follows a Marko id and replaces other generated ids", () => {
  const el = document.createElement("div");
  el.innerHTML = `
    <label id="cM_a">A</label>
    <input id="cM_a-input" aria-labelledby="cM_a" aria-describedby="cM_10">
    <a href="#cM_a-input">Input</a>
    <span id="c3-c0-name" for="c3-c0-name">Marko 5</span>
    <input type="radio" name="c3-choice" class="c3-choice">
    <p id="nid-x7k-3" aria-controls="nid-x7k-3 step-2">Other ids</p>
  `;

  expect(normalize(el).innerHTML.replace(/\s+</g, "<").trim()).toBe(
    [
      '<label id="GENERATED-0">A</label>',
      '<input id="GENERATED-0-input" aria-labelledby="GENERATED-0" aria-describedby="GENERATED-3">',
      '<a href="#GENERATED-0-input">Input</a>',
      '<span id="GENERATED-1-c0-name" for="GENERATED-1-c0-name">Marko 5</span>',
      '<input type="radio" name="GENERATED-1-choice" class="c3-choice">',
      '<p id="GENERATED-2" aria-controls="GENERATED-2 step-2">Other ids</p>',
    ].join(""),
  );
});

test("a reference to another generated id outside the copy is replaced", () => {
  const target = document.body.appendChild(document.createElement("p"));
  const ref = document.body.appendChild(document.createElement("span"));
  target.id = "nid-x7k-9";
  ref.setAttribute("aria-describedby", "nid-x7k-9 step-2");

  try {
    expect(normalize(ref).getAttribute("aria-describedby")).toBe(
      "GENERATED-0 step-2",
    );
  } finally {
    target.remove();
    ref.remove();
  }
});

test("a fragment link keeps an authored id even when its target exists", () => {
  const target = document.body.appendChild(document.createElement("p"));
  target.id = "nid-a2";
  const link = document.createElement("a");
  link.setAttribute("href", "#nid-a2");
  try {
    expect(normalize(link).getAttribute("href")).toBe("#nid-a2");
  } finally {
    target.remove();
  }
});

test("multiple renders keep label references within each template", async () => {
  const first = await render(Markers, { name: "first" });
  const second = await render(Markers, { name: "second" });
  expect(first.container.querySelector("label")!.id).not.toBe(
    second.container.querySelector("label")!.id,
  );
  await expect
    .element(second.locator.getByRole("textbox"))
    .toHaveAccessibleName("Name second");
});

test("respects a caller-supplied render id on additional mounts", async () => {
  await render(Markers, { name: "first" });
  const second = await render(Markers, {
    name: "second",
    $global: { renderId: "custom" },
  });
  expect(second.container.querySelector("label")!.id).toContain("custom");
});

test("keeps literal labels and form values that resemble generated ids", () => {
  const el = document.createElement("div");
  el.innerHTML =
    '<input aria-label="Version c3" value="s1" title="cM_a" data-testid="c3">';
  expect(normalize(el).innerHTML).toBe(el.innerHTML);
});

test("keeps authored numeric ids, their references and unrelated attributes", () => {
  const el = document.createElement("div");
  el.innerHTML =
    '<input id="1" tabindex="1" data-version="c3" aria-valuenow="1">' +
    '<a href="c3" aria-controls="1">Relative URL</a>';
  expect(normalize(el).innerHTML).toBe(el.innerHTML);
});

test("keeps SVG paint and clip references in sync with normalized ids", () => {
  const el = document.createElement("div");
  el.innerHTML = `<svg>
    <defs><linearGradient id="cM_a-gradient"></linearGradient><clipPath id="cM_b"></clipPath></defs>
    <path fill="url(#cM_a-gradient)" clip-path="url('#cM_b')" stroke="#c12"/>
    <use href="#cM_a-gradient" style="filter: url(#cM_b); fill: url(sprite.svg#c3)"/>
  </svg>`;
  const copy = normalize(el);
  const path = copy.querySelector("path")!;
  expect(path.getAttribute("fill")).toBe("url(#GENERATED-0-gradient)");
  expect(path.getAttribute("clip-path")).toBe("url('#GENERATED-1')");
  expect(path.getAttribute("stroke")).toBe("#c12");
  const use = copy.querySelector("use")!;
  expect(use.getAttribute("href")).toBe("#GENERATED-0-gradient");
  expect(use.getAttribute("style")).toBe(
    "filter: url(#GENERATED-1); fill: url(sprite.svg#c3)",
  );
});

test("resolves references within the same shadow root", () => {
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML =
    '<label id="nid-x7k-9"></label><input aria-labelledby="nid-x7k-9">';
  expect(
    normalize(root.querySelector("input")!).getAttribute("aria-labelledby"),
  ).toBe("GENERATED-0");
});

test("a fragment keeps forward references in document order and merges split text", () => {
  const template = document.createElement("template");
  template.innerHTML =
    '<input aria-labelledby="cM_b cM_a"><span id="cM_a">A<!---->B</span><span id="cM_b">C</span>';
  const copy = normalize(template.content);
  expect(copy.querySelector("input")!.getAttribute("aria-labelledby")).toBe(
    "GENERATED-1 GENERATED-0",
  );
  const label = copy.querySelector("span")!;
  expect(label.childNodes).toHaveLength(1);
  expect(label.textContent).toBe("AB");
});

test("keeps a caller's mount element", async () => {
  const section = document.createElement("section");
  document.body.append(section);
  try {
    const { container, unmount } = await render(
      Markers,
      { name: "x" },
      { container: section },
    );
    expect(container).toMatchInlineSnapshot(`
      <section>
        <label
          id="GENERATED-0"
        >
          Name x
        </label>
        <input
          aria-labelledby="GENERATED-0"
        />
        <a
          href="#GENERATED-0"
        >
          Name
        </a>
        <p
          id="step-1"
        >
          shown
        </p>
        <li>
          a
        </li>
        <li>
          b
        </li>
      </section>
    `);
    await unmount();
  } finally {
    section.remove();
  }
});
