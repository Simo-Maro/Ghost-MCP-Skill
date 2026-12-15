const SVG_FORBIDDEN_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  { regex: /<script\b/i, reason: '<script> element' },
  { regex: /<foreignObject\b/i, reason: '<foreignObject> element' },
  { regex: /[\s/]on[a-z]+\s*=/i, reason: 'inline event handler attribute (on*=)' },
  { regex: /javascript\s*:/i, reason: 'javascript: URL' },
  { regex: /data\s*:\s*text\/html/i, reason: 'data:text/html URL' },
];

const SVG_LINKING_TAG_REGEX = /<(?:use|image|a)\b[^>]*>/gi;
const SVG_HREF_ATTR_REGEX = /(?:^|[\s/])(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;

function assertSafeSvgMarkup(markup: string, createError: (message: string) => Error): void {
  for (const { regex, reason } of SVG_FORBIDDEN_PATTERNS) {
    if (regex.test(markup)) {
      throw createError(
        `SVG rejected for security: contains disallowed active content (${reason}). Remove active scripts/handlers or rasterize the graphic to PNG/WebP before uploading.`,
      );
    }
  }

  const linkingTags = markup.match(SVG_LINKING_TAG_REGEX) ?? [];
  for (const tag of linkingTags) {
    for (const hrefMatch of tag.matchAll(SVG_HREF_ATTR_REGEX)) {
      const hrefValue = (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '').trim();
      if (/^(?:https?:|\/\/)/i.test(hrefValue)) {
        throw createError(
          'SVG rejected for security: contains an external href/xlink:href on <use>, <image>, or <a>. Inline referenced elements or rasterize the graphic before uploading.',
        );
      }
    }
  }
}

function stripSvgMetadataOnce(markup: string): string {
  return markup
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml-stylesheet\b[\s\S]*?\?>/gi, '')
    .replace(/<metadata\b[^>]*\/>/gi, '')
    .replace(/<metadata\b(?:\s[^>]*[^/])?>[\s\S]*?<\/metadata\s*>/gi, '')
    .replace(/<(?:sodipodi|inkscape):[a-zA-Z0-9_-]+\b[^>]*\/>/gi, '')
    .replace(
      /<((?:sodipodi|inkscape):[a-zA-Z0-9_-]+)\b(?:\s[^>]*[^/])?>[\s\S]*?<\/\1\s*>/gi,
      '',
    )
    .replace(/\s+xmlns:(?:sodipodi|inkscape|i|x)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/\s+(?:sodipodi|inkscape|i|x):[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .trim();
}

export function sanitizeSvgBuffer(
  rawBuffer: Buffer,
  createError: (message: string) => Error,
): Buffer {
  const source = rawBuffer.toString('utf8');

  // Check raw input first so disallowed active markup is never silently stripped away
  assertSafeSvgMarkup(source, createError);

  // Strip comments, metadata, and editor namespaces until stable (fixed point)
  let cleaned = source;
  for (let pass = 0; pass < 5; pass += 1) {
    const next = stripSvgMetadataOnce(cleaned);
    if (next === cleaned) {
      break;
    }
    cleaned = next;
  }

  // Re-check sanitized output to block comment-split or nested reassembly XSS payloads
  assertSafeSvgMarkup(cleaned, createError);

  if (!/<svg\b/i.test(cleaned)) {
    throw createError(
      'SVG rejected: file does not contain a valid <svg> root element after sanitization.',
    );
  }

  return Buffer.from(cleaned, 'utf8');
}
