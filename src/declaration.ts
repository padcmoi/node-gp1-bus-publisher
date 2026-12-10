/**
 * WHAT AN APPLICATION HANDS GP1 THROUGH GED MESSENGER, DECLARED ONCE PER BUSINESS DOCUMENT.
 *
 * A declaration is a template: which input it applies to (`match`), what it reads from it (`read`), the GP1 namespace
 * and method of the record, and what goes to it: GP1 keys with their values (`keys`), files under a category (`files`),
 * or both. A key is the name of the GP1 field the value updates; a check, optional per key, a RegExp or a function,
 * keeps a malformed value from leaving. The library knows no business: the application writes its declarations, one
 * file each, and injects them when it instantiates the publisher.
 */

export type Gp1Method = "POST" | "PUT" | "PATCH" | "DELETE";

/** A value sent under a GP1 key. */
export type Gp1Value = string | number | boolean | null | undefined | Gp1Value[] | { [key: string]: Gp1Value };

/** What a value must satisfy to leave: a RegExp its text matches, or a function that says yes. */
export type Gp1Check = RegExp | ((value: Gp1Value) => boolean);

/** A file deposited in GED Messenger under a category of the namespace; GP1 downloads it from GED Messenger. */
export type Gp1File = {
  filename: string;
  mimeType: string;
  category: string;
  bytes: Uint8Array;
};

/**
 * The asset GED Messenger keeps the record under: what it is about, the person at its origin, and whether GED
 * Messenger purges it once GP1 received all of it.
 */
export type Gp1Asset = {
  description?: string | null;
  actorId?: string | null;
  autoPurge?: boolean;
};

/** A namespace read from what was read; a method type, so that any declaration fits the list of its input. */
export type Gp1NamespaceOf<TRead> = { of(read: TRead): string }["of"];

export type Gp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value> = Record<string, Gp1Value>> = {
  /** The business label, for the logs and the answer: « titre de propriété ». */
  name: string;
  /** The GED Messenger namespace of the record: `folder`, or the one read from the input. */
  namespace: string | Gp1NamespaceOf<NonNullable<TRead>>;
  /** The verb GP1 receives the record under. */
  method: Gp1Method;
  /** Optional: whether this declaration applies to the input. Without it, it applies to every input. */
  match?(input: TInput): boolean;
  /** What the declaration reads from the input. Nothing read (null, undefined): nothing leaves. */
  read(input: TInput): TRead | null | undefined;
  /** Optional: each GP1 key with the value it carries. An unread value (null, undefined, '', []) never leaves. */
  keys?(read: NonNullable<TRead>): TKeys;
  /** Optional: what a value must satisfy to leave, per key. A value that fails is held back, never sent. */
  checks?: { [K in keyof TKeys]?: Gp1Check };
  /** Optional: the files deposited in the asset, each under its category. */
  files?(read: NonNullable<TRead>): readonly Gp1File[];
  /** Optional: the asset's description, person at the origin and purge. */
  asset?(read: NonNullable<TRead>): Gp1Asset;
};

/** Any declaration of an input, whatever it reads: the list the publisher is instantiated with. */
export type Gp1DeclarationOf<TInput> = Gp1Declaration<TInput, unknown>;

/** Declares a business document: the input, what is read and the keys are inferred, the checks typed on the keys. */
export function defineGp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value>>(
  declaration: Gp1Declaration<TInput, TRead, TKeys>
) {
  return declaration;
}

/** Declares the list of an application's declarations, all of one input: the list injected into the publisher. */
export function defineGp1Declarations<TInput>(declarations: readonly Gp1DeclarationOf<TInput>[]) {
  return declarations;
}
