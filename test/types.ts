import { render } from "../src";
import { render as renderServer } from "../src/server";
import Counter from "./fixtures/counter.marko";
import Effect from "./fixtures/effect.marko";

export async function inputAndValueTypes() {
  const screen = await render(Counter, { initial: 1 });
  const count: number = screen.value;
  // @ts-expect-error the tag variable is a number
  const invalid: string = screen.value;
  void invalid;
  await render(Counter);
  // @ts-expect-error input is checked against the template
  await render(Counter, { initial: "1" });
  // @ts-expect-error unknown input
  await render(Counter, { unknown: true });
  // @ts-expect-error rerender input is checked too
  await screen.rerender({ label: 1 });
  // @ts-expect-error required input cannot be omitted
  await render(Effect);
  // @ts-expect-error module imports preserve required input
  await render(await import("./fixtures/effect.marko"));
  const story = await render({ mount: Counter.mount }, { initial: 2 });
  const storyCount: number = story.value;
  // @ts-expect-error a mount-only template still checks input
  await render({ mount: Counter.mount }, { initial: "2" });
  const composed = {
    mount: Effect.mount,
    args: { log: [] },
    storyName: "Default",
  };
  await render(composed);
  // @ts-expect-error story overrides are still checked
  await render(composed, { log: 2 });
  return count + storyCount;
}

export async function serverTypes() {
  const result = await renderServer(Counter, { initial: 1 });
  const html: string = result.html;
  // @ts-expect-error input is checked against the template
  await renderServer(Counter, { initial: "1" });
  // @ts-expect-error required input cannot be omitted
  await renderServer(Effect);
  return html;
}

type Contact =
  | { kind: "email"; address: string }
  | { kind: "phone"; number: number };
declare const ContactForm: Marko.Template<Contact>;
declare const Optional: Marko.Template<{ kind?: "default" } | Contact>;

export async function unionInputs() {
  await render(ContactForm, { kind: "email", address: "a@example.com" });
  // @ts-expect-error the email variant requires an address
  await render(ContactForm, { kind: "email" });
  // @ts-expect-error a phone contact cannot take an email address
  await render(ContactForm, { kind: "phone", address: "a@example.com" });
  await render(Optional);
  await renderServer(Optional);
}
