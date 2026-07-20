import { lookup } from "node:dns/promises";
import { isPrivateNetworkHost, isSafePublicProductUrl } from "./resolve";

const MAX_HTML_BYTES = 1_500_000;
const MAX_IMAGE_BYTES = 8_000_000;
const MAX_REDIRECTS = 3;
const ALLOWED_IMAGE_TYPES = new Set(["image/avif", "image/gif", "image/jpeg", "image/png", "image/webp"]);

function readAttribute(tag: string, attribute: string): string {
  const match = tag.match(new RegExp(`\\b${attribute}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
}

function decodeHtmlAttribute(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
}

export function extractProductImageUrl(html: string, pageUrl: string): string | null {
  const candidates: Array<{ priority: number; value: string }> = [];
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = (readAttribute(tag, "property") || readAttribute(tag, "name")).toLowerCase();
    const content = decodeHtmlAttribute(readAttribute(tag, "content"));
    if (!content) continue;
    if (key === "og:image:secure_url") candidates.push({ priority: 0, value: content });
    else if (key === "og:image") candidates.push({ priority: 1, value: content });
    else if (key === "twitter:image" || key === "twitter:image:src") candidates.push({ priority: 2, value: content });
  }

  for (const candidate of candidates.sort((a, b) => a.priority - b.priority)) {
    try {
      const url = new URL(candidate.value, pageUrl).toString();
      if (isSafePublicProductUrl(url)) return url;
    } catch {
      // Try the next metadata candidate.
    }
  }
  return null;
}

async function assertPublicDns(url: URL): Promise<void> {
  if (isPrivateNetworkHost(url.hostname)) throw new Error("Private-network media sources are blocked.");
  const addresses = await lookup(url.hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateNetworkHost(address))) {
    throw new Error("The media source did not resolve to a public address.");
  }
}

async function readLimited(response: Response, limit: number): Promise<Buffer> {
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > limit) throw new Error("The remote media response is too large.");
  if (!response.body) return Buffer.alloc(0);

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("The remote media response is too large.");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function fetchPublic(urlValue: string, accept: string, redirects = 0): Promise<{ response: Response; finalUrl: string }> {
  if (!isSafePublicProductUrl(urlValue)) throw new Error("Only public HTTPS product media is allowed.");
  const url = new URL(urlValue);
  await assertPublicDns(url);
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
    headers: {
      accept,
      "user-agent": "MayIAgent/0.1 product-media preview",
    },
  });
  if (response.status >= 300 && response.status < 400) {
    if (redirects >= MAX_REDIRECTS) throw new Error("The media source redirected too many times.");
    const location = response.headers.get("location");
    if (!location) throw new Error("The media source returned an invalid redirect.");
    return fetchPublic(new URL(location, url).toString(), accept, redirects + 1);
  }
  if (!response.ok) throw new Error(`The product page returned ${response.status}.`);
  return { response, finalUrl: url.toString() };
}

export interface ProductMedia {
  bytes: Buffer;
  contentType: string;
  sourcePage: string;
  sourceImage: string;
}

export async function fetchProductMedia(productUrl: string): Promise<ProductMedia> {
  const page = await fetchPublic(productUrl, "text/html,application/xhtml+xml");
  const pageType = page.response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
  if (!pageType.includes("html")) throw new Error("The linked page is not HTML.");
  const html = (await readLimited(page.response, MAX_HTML_BYTES)).toString("utf8");
  const imageUrl = extractProductImageUrl(html, page.finalUrl);
  if (!imageUrl) throw new Error("The product page does not expose a preview image.");

  const image = await fetchPublic(imageUrl, "image/avif,image/webp,image/png,image/jpeg,image/gif");
  const contentType = image.response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() ?? "";
  if (!ALLOWED_IMAGE_TYPES.has(contentType)) throw new Error("The product preview uses an unsupported image type.");
  return {
    bytes: await readLimited(image.response, MAX_IMAGE_BYTES),
    contentType,
    sourcePage: page.finalUrl,
    sourceImage: image.finalUrl,
  };
}
