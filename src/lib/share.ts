/**
 * Share links: data travels in the URL fragment (`#s=…`), which browsers never
 * send to the server. The payload is JSON, deflate-compressed and base64url
 * encoded, wrapped with its data version so older links can be migrated.
 */

const HASH_PREFIX = "#s=";

interface SharePayload {
  v: number;
  d: unknown;
}

export class ShareError extends Error {
  override name = "ShareError";
}

/** Far more than any real data; a small link could otherwise unpack to gigabytes. */
const MAX_BYTES = 5_000_000;

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: GenericTransformStream) {
  const input = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  let size = 0;
  const output = input.pipeThrough(stream).pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.byteLength;
        if (size > MAX_BYTES) controller.error(new Error("Too much data"));
        else controller.enqueue(chunk);
      },
    }),
  );
  return new Uint8Array(await new Response(output).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.codePointAt(0) ?? 0);
}

/** Compresses `data` into a URL-safe token. */
export async function encodeShare(data: unknown, version: number): Promise<string> {
  const json = JSON.stringify({ v: version, d: data } satisfies SharePayload);
  const compressed = await pipe(
    new TextEncoder().encode(json),
    new CompressionStream("deflate-raw"),
  );
  return toBase64Url(compressed);
}

/** Reverses {@link encodeShare}; throws ShareError for anything unreadable. */
export async function decodeShare(token: string): Promise<{ version: number; data: unknown }> {
  try {
    const bytes = await pipe(fromBase64Url(token), new DecompressionStream("deflate-raw"));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as Partial<SharePayload>;
    if (typeof payload.v !== "number" || !("d" in payload)) throw new Error("No payload");
    return { version: payload.v, data: payload.d };
  } catch (error) {
    throw new ShareError("The shared link could not be read.", { cause: error });
  }
}

/** The page URL with `token` as its fragment. */
export function shareUrl(
  token: string,
  location: Pick<Location, "href"> = window.location,
): string {
  const url = new URL(location.href);
  url.hash = HASH_PREFIX.slice(1) + token;
  return url.href;
}

/** The share token in a location hash, if any. */
export function shareTokenOf(hash: string): string | undefined {
  return hash.startsWith(HASH_PREFIX) ? hash.slice(HASH_PREFIX.length) : undefined;
}

/** Removes the share fragment from the address bar without reloading. */
export function clearShareHash(): void {
  if (shareTokenOf(window.location.hash) === undefined) return;
  history.replaceState(history.state, "", window.location.pathname + window.location.search);
}
