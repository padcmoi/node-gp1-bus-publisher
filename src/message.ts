import { randomUUID } from "node:crypto";
import type { Gp1Declaration, Gp1File, Gp1FileContent, Gp1Value } from "./declaration.js";

/**
 * The message GP1's rabbit_bus reads:
 *   { namespace: '<namespace>:<METHOD>', correlationId, args: { pk, data, files } }
 */
export type Gp1Message = {
  namespace: string;
  correlationId: string;
  args: { pk: number | string; data: Record<string, Gp1Value>; files: Gp1File[] };
};

/** A value the regex of its key refused: the key and the regex, never the value, which may be personal. */
export type Gp1RejectedValue = { key: string; regex: string };

/** Nothing read is not sent: an update never empties a GP1 field. */
function isRead(value: Gp1Value) {
  if (value === null || value === undefined || value === "") return false;
  return !Array.isArray(value) || value.length > 0;
}

/** A scalar matches on its text, an object or a nested list never. */
function scalarMatches(regex: RegExp, value: Gp1Value) {
  if (typeof value === "object" && value !== null) return false;
  regex.lastIndex = 0;
  return regex.test(String(value));
}

/** A list matches when every element matches. */
function matches(regex: RegExp, value: Gp1Value) {
  return Array.isArray(value) ? value.every((element) => scalarMatches(regex, element)) : scalarMatches(regex, value);
}

function regexOf(regexes: object | undefined, key: string) {
  const regex: unknown = regexes ? Reflect.get(regexes, key) : undefined;
  return regex instanceof RegExp ? regex : undefined;
}

/**
 * What one input carries under its declaration, or null when the declaration reads nothing from it: its namespace, the
 * keys it carries a value for, each checked against its regex (`data`, `keys`), what a regex held back (`rejected`),
 * the files the declaration takes from it and the asset they are kept under.
 */
export function readGp1Declaration<TInput, TRead, TKeys extends Record<string, Gp1Value>>(
  declaration: Gp1Declaration<TInput, TRead, TKeys>,
  input: TInput
) {
  const read = declaration.read(input);
  if (read === null || read === undefined) return null;
  const data: Record<string, Gp1Value> = {};
  const rejected: Gp1RejectedValue[] = [];
  for (const [key, value] of Object.entries<Gp1Value>(declaration.keys(read))) {
    if (!isRead(value)) continue;
    const regex = regexOf(declaration.regex, key);
    if (regex && !matches(regex, value)) {
      rejected.push({ key, regex: String(regex) });
      continue;
    }
    data[key] = value;
  }
  const namespace = typeof declaration.namespace === "string" ? declaration.namespace : declaration.namespace(read);
  const files: Gp1FileContent[] = declaration.files?.(read) ?? [];
  return { namespace, data, keys: Object.keys(data), rejected, files, asset: declaration.asset?.(read) ?? {} };
}

/**
 * The message of one input under its declaration as it goes straight onto GP1's bus, values only, or null when the
 * declaration reads nothing from it. `keys` lists what leaves, `rejected` what a regex held back.
 */
export function buildGp1Message<TInput, TRead, TKeys extends Record<string, Gp1Value>>(
  declaration: Gp1Declaration<TInput, TRead, TKeys>,
  pk: number | string,
  input: TInput,
  correlationId: string = randomUUID()
) {
  const read = readGp1Declaration(declaration, input);
  if (!read) return null;
  const message: Gp1Message = {
    namespace: `${read.namespace}:${declaration.method}`,
    correlationId,
    args: { pk, data: read.data, files: [] },
  };
  return { message, keys: read.keys, rejected: read.rejected };
}
