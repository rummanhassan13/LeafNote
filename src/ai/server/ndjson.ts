/** NDJSON helpers: one JSON value per line, `application/x-ndjson`. Shared by server and client. */

export const NDJSON_CONTENT_TYPE = 'application/x-ndjson';

/** Encode an async iterable of values into a byte stream (one JSON per line). */
export function encodeNDJSON<T>(
  source: AsyncIterable<T>,
  opts: { onError?: (e: unknown) => T | null } = {},
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const iterator = source[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await iterator.next();
        if (done) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      } catch (e) {
        const last = opts.onError?.(e);
        if (last != null) controller.enqueue(encoder.encode(`${JSON.stringify(last)}\n`));
        controller.close();
      }
    },
    async cancel() {
      await iterator.return?.();
    },
  });
}

/** Incremental line splitter: feed text chunks, get complete JSON values back. */
export function createNDJSONParser() {
  let buffer = '';
  const parseLine = (line: string): unknown[] => {
    const t = line.trim();
    if (!t) return [];
    try {
      return [JSON.parse(t)];
    } catch {
      return [];
    }
  };
  return {
    push(chunk: string): unknown[] {
      buffer += chunk;
      const out: unknown[] = [];
      let idx = buffer.indexOf('\n');
      while (idx >= 0) {
        out.push(...parseLine(buffer.slice(0, idx)));
        buffer = buffer.slice(idx + 1);
        idx = buffer.indexOf('\n');
      }
      return out;
    },
    flush(): unknown[] {
      const rest = buffer;
      buffer = '';
      return parseLine(rest);
    },
  };
}

/** Parse an NDJSON byte stream into values (handles chunk boundaries mid-line and mid-codepoint). */
export async function* decodeNDJSON(
  stream: ReadableStream<Uint8Array>,
  signal?: AbortSignal,
): AsyncGenerator<unknown> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const parser = createNDJSONParser();
  try {
    while (true) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      if (done) break;
      for (const v of parser.push(decoder.decode(value, { stream: true }))) yield v;
    }
    for (const v of parser.push(decoder.decode())) yield v;
    for (const v of parser.flush()) yield v;
  } finally {
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
    reader.releaseLock?.();
  }
}

/** Parse a complete NDJSON text body. */
export function parseNDJSONText(text: string): unknown[] {
  const parser = createNDJSONParser();
  return [...parser.push(text), ...parser.flush()];
}
