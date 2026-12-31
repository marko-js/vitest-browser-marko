// A reference to the renderer’s copy of Marko in the declarations would
// merge its global types into projects using a different Marko installation.
export interface Mountable {
  mount(
    input: any,
    reference: Node,
  ): {
    readonly value: unknown;
    update(input: unknown): void;
    destroy(): void;
  };
}

export type Input<T extends Mountable> = Parameters<T["mount"]>[0];

// A union can have an input-free variant. Templates with no parameter
// have undefined as their first parameter type.
export type InputArgs<T, Tail extends unknown[] = []> = {} extends T
  ? [input?: T, ...Tail]
  : undefined extends T
    ? [input?: T, ...Tail]
    : [input: T, ...Tail];
