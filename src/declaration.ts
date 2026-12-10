/**
 * WHAT AN APPLICATION SENDS TO GP1, DECLARED ONCE PER BUSINESS DOCUMENT.
 *
 * A declaration says which input it applies to (`match`), what it reads from it (`read`), the GP1 namespace the values
 * go to, the method, every GP1 key with the value it carries, and the files that go with them. A key is the name of
 * the GP1 field the value updates. A regex, optional per key, keeps a malformed value from leaving as if it were valid.
 * The library knows no business: the application writes the declarations and injects them when it instantiates the
 * publisher.
 */

export type Gp1Method = "POST" | "PUT" | "PATCH" | "DELETE";

/** A value sent under a GP1 key. */
export type Gp1Value = string | number | boolean | null | undefined | Gp1Value[] | { [key: string]: Gp1Value };

/**
 * A file handed to GP1 with the values: its content and the category it goes under. It goes through GED Messenger,
 * which keeps it and gives GP1 the link to download it.
 */
export type Gp1FileContent = {
  filename: string;
  mimeType: string;
  category: string;
  bytes: Uint8Array;
};

/** A file as GP1 receives it in a message, the entry GED Messenger delivers: GP1 downloads it from `url`. */
export type Gp1File = {
  id: string;
  category: string;
  filename: string;
  mimeType: string;
  size: number;
  sha256: string;
  url: string;
};

/**
 * The asset GED Messenger keeps the files of a record under: what it is about, the person at its origin, and whether
 * GED Messenger purges it once GP1 received all of it.
 */
export type Gp1Asset = {
  description?: string | null;
  actorId?: string | null;
  autoPurge?: boolean;
};

/** A namespace read from what was read, for a declaration whose namespace depends on its input. */
export type Gp1NamespaceOf<TRead> = { of(read: TRead): string }["of"];

export type Gp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value> = Record<string, Gp1Value>> = {
  /** The business label, for the logs: « titre de propriété ». */
  name: string;
  /** The GP1 namespace the values go to: `folder`, or the one read from the input. */
  namespace: string | Gp1NamespaceOf<NonNullable<TRead>>;
  method: Gp1Method;
  /** Optional: whether this declaration applies to the input. Without it, it applies to every input. */
  match?(input: TInput): boolean;
  /** What the declaration reads from the input. Nothing read (null, undefined): nothing leaves. */
  read(input: TInput): TRead | null | undefined;
  /** Each GP1 key with the value it carries, taken from what was read. */
  keys(read: NonNullable<TRead>): TKeys;
  /** Optional: the form a value must have to leave. A value that does not match is not sent. */
  regex?: { [K in keyof TKeys]?: RegExp };
  /**
   * Optional: the files that go with the values, taken from what was read. A declaration that has them goes through
   * GED Messenger, values and files in one message to GP1; one that has none goes straight onto GP1's bus.
   */
  files?(read: NonNullable<TRead>): Gp1FileContent[];
  /** Optional, through GED Messenger: the asset the files are kept under. */
  asset?(read: NonNullable<TRead>): Gp1Asset;
};

/** Any declaration of an input, whatever it reads: the list the publisher is instantiated with. */
export type Gp1DeclarationOf<TInput> = Gp1Declaration<TInput, unknown>;

/**
 * Declares a business document: the input, what is read and the keys are inferred, the regex keys are checked
 * against the keys.
 */
export function defineGp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value>>(
  declaration: Gp1Declaration<TInput, TRead, TKeys>
) {
  return declaration;
}

/** Declares the list of an application's declarations, all of one input: the list injected into the publisher. */
export function defineGp1Declarations<TInput>(declarations: readonly Gp1DeclarationOf<TInput>[]) {
  return declarations;
}
