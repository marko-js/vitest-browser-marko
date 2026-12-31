import { expect, test } from "vitest";

import { render } from "../../src/server";
import Markers from "./fixtures/markers.marko";

test("normalizes class component markers and scoped references", async () => {
  const result = await render(
    Markers,
    Object.freeze({ name: "x", $global: {} }),
  );
  expect(result.html).toContain("<!--M#");
  expect(result.container).toMatchInlineSnapshot(`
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
