import { createHash } from "node:crypto";

/**
 * Canonical JSON (a JCS-style subset) and SHA-256.
 * Objects sort by UTF-16 code unit, arrays keep their order, and there is no
 * insignificant whitespace. The same value always produces the same bytes,
 * which is what the hash chain and the Convergent Solid idempotency key commit to.
 */

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function serialize(value) {
  if (value === null) return "null";

  const type = typeof value;
  if (type === "boolean") return value ? "true" : "false";
  if (type === "string") return JSON.stringify(value);
  if (type === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("canonical JSON rejects non-finite numbers");
    }
    if (Object.is(value, -0)) return "0";
    if (Number.isInteger(value)) return String(value);
    return JSON.stringify(value);
  }
  if (type === "bigint" || type === "undefined" || type === "function" || type === "symbol") {
    throw new TypeError(`canonical JSON rejects ${type}`);
  }

  if (Array.isArray(value)) {
    const parts = new Array(value.length);
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.prototype.hasOwnProperty.call(value, index)) {
        throw new TypeError("canonical JSON rejects sparse arrays");
      }
      parts[index] = serialize(value[index]);
    }
    return `[${parts.join(",")}]`;
  }

  if (!isPlainObject(value)) {
    throw new TypeError("canonical JSON rejects non-plain objects");
  }

  const keys = Object.keys(value).sort((left, right) => {
    if (left < right) return -1;
    if (left > right) return 1;
    return 0;
  });

  const parts = [];
  for (const key of keys) {
    const child = value[key];
    if (child === undefined) {
      throw new TypeError(`canonical JSON rejects undefined at key ${key}`);
    }
    parts.push(`${JSON.stringify(key)}:${serialize(child)}`);
  }
  return `{${parts.join(",")}}`;
}

/** @param {unknown} value */
export function canonicalStringify(value) {
  return serialize(value);
}

/** @param {string} text UTF-8 text. Returns lowercase hex. */
export function sha256(text) {
  if (typeof text !== "string") {
    throw new TypeError("sha256 expects a string");
  }
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function isPlainObjectValue(value) {
  return isPlainObject(value);
}
