import type { Gp1Asset, Gp1Check, Gp1Declaration, Gp1File, Gp1Value } from "./declaration.js";

/** A value its check held back: the key and the check, never the value, which may be personal. */
export type Gp1RejectedValue = { key: string; check: string };

/** What one input carries under its declaration, as `readGp1Declaration` reads it. */
export type Gp1Read = {
  namespace: string;
  data: Record<string, Gp1Value>;
  keys: string[];
  rejected: Gp1RejectedValue[];
  files: readonly Gp1File[];
  asset: Gp1Asset;
};

/** Nothing read is not sent: an update never empties a GP1 field. */
function isRead(value: Gp1Value) {
  if (value === null || value === undefined || value === "") return false;
  return !Array.isArray(value) || value.length > 0;
}

/** A scalar passes a RegExp on its text; an object or a nested list never does. */
function scalarMatches(regex: RegExp, value: Gp1Value) {
  if (typeof value === "object" && value !== null) return false;
  regex.lastIndex = 0;
  return regex.test(String(value));
}

/** A list passes when every element passes; a function check sees the value whole. */
function passes(check: Gp1Check, value: Gp1Value) {
  if (!(check instanceof RegExp)) return check(value) === true;
  return Array.isArray(value) ? value.every((element) => scalarMatches(check, element)) : scalarMatches(check, value);
}

function checkOf(checks: object | undefined, key: string) {
  const check: unknown = checks ? Reflect.get(checks, key) : undefined;
  if (check instanceof RegExp) return { check, label: String(check) };
  if (typeof check !== "function") return null;
  const asked = (value: Gp1Value) => Reflect.apply(check, undefined, [value]) === true;
  return { check: asked, label: `function ${check.name || key}` };
}

/**
 * What one input carries under its declaration, or null when the declaration reads nothing from it: its namespace, the
 * values that pass their check (`data`, `keys`), what a check held back (`rejected`), the files and the asset.
 */
export function readGp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value>>(
  declaration: Gp1Declaration<TInput, TRead, TKeys>,
  input: TInput
) {
  const read = declaration.read(input);
  if (read === null || read === undefined) return null;
  const data: Record<string, Gp1Value> = {};
  const rejected: Gp1RejectedValue[] = [];
  for (const [key, value] of Object.entries<Gp1Value>(declaration.keys?.(read) ?? {})) {
    if (!isRead(value)) continue;
    const check = checkOf(declaration.checks, key);
    if (check && !passes(check.check, value)) {
      rejected.push({ key, check: check.label });
      continue;
    }
    data[key] = value;
  }
  const namespace = typeof declaration.namespace === "string" ? declaration.namespace : declaration.namespace(read);
  const files: readonly Gp1File[] = declaration.files?.(read) ?? [];
  return {
    namespace,
    data,
    keys: Object.keys(data),
    rejected,
    files,
    asset: declaration.asset?.(read) ?? {},
  } satisfies Gp1Read;
}
