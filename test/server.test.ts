import { expect, test, vi } from "vitest";

import { normalize, render } from "../src/server";
import Counter from "./fixtures/counter.marko";
import Throws from "./fixtures/throws.marko";

test("server output is unchanged and never executed", async () => {
  expect(typeof document).toBe("undefined");
  const result = await render(Counter, { initial: 4, label: "A & B" });
  expect(result.html).toContain("<script>");
  expect(result.html).toContain("A &amp; B");
  expect(result.container.querySelector("button")?.textContent).toBe(
    "A & B: 4",
  );
  expect(result.container).toMatchInlineSnapshot(`
    <button>
      A & B: 4
    </button>
  `);
  expect(result.container.querySelector("script")).toBeTruthy();
  expect(typeof document).toBe("undefined");
});

test("uses a stable page ID and preserves explicit render IDs", async () => {
  const input = Object.freeze({
    initial: 4,
    $global: Object.freeze({ renderId: "custom" }),
  });
  const first = await render(Counter, { initial: 4 });
  const custom = await render(Counter, input);
  const second = await render(Counter, { initial: 4 });
  expect(first.html).toContain("<!--M_");
  expect(custom.html).toContain("<!--Mcustom");
  expect(second.html).toBe(first.html);
});

test("normalizes ids in server containers and subtrees", async () => {
  const { container, debug } = await render(
    await import("./fixtures/markers.marko"),
    { name: "x" },
  );
  expect(container).toMatchInlineSnapshot(`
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
  expect(container.querySelector("input")).toMatchInlineSnapshot(`
    <input
      aria-labelledby="GENERATED-0"
    />
  `);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    debug();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("GENERATED-0"));
  } finally {
    log.mockRestore();
  }
});

test("keeps authored siblings, comments, whitespace and scripts", async () => {
  const html = "a<!--keep--><div>one two</div>b<script>self.user = 1</script>";
  const result = await render({ render: async () => html });
  expect(result.html).toBe(html);
  expect(result.container).toMatchInlineSnapshot(`
    a
    <!--keep-->
    <div>
      one two
    </div>
    b
    <script>
      self.user = 1
    </script>
  `);
  expect(normalize(result.container).querySelector("script")?.textContent).toBe(
    "self.user = 1",
  );
});

test("propagates rendering errors", async () => {
  await expect(render(Throws)).rejects.toThrow("render failed");
});

test("removes server markers without swallowing authored comments or scripts", async () => {
  const html =
    "<!--F#1[@option[]]--><!--M_[-->x<!--M_|5 #text/1--><!--M_]2--><!--M_}--><!--F/--><!--info-->" +
    '<script>M._.e={}</script><script>M._.j.a=_=>{}</script><script src="user.js"></script>';
  const { container } = await render({ render: () => html });
  const copy = normalize(container);
  expect(copy.childNodes).toHaveLength(3);
  expect(copy.querySelector("script")?.getAttribute("src")).toBe("user.js");
  expect(container.querySelectorAll("script")).toHaveLength(3);
});

test("keeps a separate document for each render", async () => {
  const [a, b] = await Promise.all([render(Counter), render(Counter)]);
  expect(a.container.ownerDocument).not.toBe(b.container.ownerDocument);
  expect(a.container.ownerDocument.defaultView).toBeTruthy();
});

test("preserves table rows and multiple roots in the query container", async () => {
  const { container } = await render({
    render: () => "<tr><td>A</td></tr><tr><td>B</td></tr>",
  });
  expect(container.querySelectorAll("td")).toHaveLength(2);
  expect(container.textContent).toBe("AB");
});
