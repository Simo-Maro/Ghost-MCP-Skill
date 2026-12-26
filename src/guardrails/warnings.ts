import {
  decodeHtmlEntities,
  HOSTED_AV_ERROR,
  isHostedAvUrl,
} from './media-policy.js';

export interface ContentWarning {
  code: string;
  severity: 'warning' | 'info';
  message: string;
}

export interface ContentValidationInput {
  title?: string;
  slug?: string;
  html?: string | null;
  lexical?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  custom_excerpt?: string | null;
  feature_image?: string | null;
  feature_image_alt?: string | null;
  canonical_url?: string | null;
  codeinjection_head?: string | null;
  codeinjection_foot?: string | null;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

export const MAX_CODEINJECTION_CHARS = 65535;

const HTML_TAG_REGEX = /<([a-zA-Z][a-zA-Z0-9:-]*)(\s+(?:[^>"']|"[^"]*"|'[^']*')*)?\s*\/?>/g;
const HTML_ATTR_REGEX =
  /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
const URL_BEARING_ATTRS = new Set(['src', 'href', 'data', 'poster', 'action']);
const AV_CLASS_REGEX = /\b(?:kg-video-card|kg-audio-card)\b/i;

function isHostedAvSrcset(rawSrcset: string): boolean {
  const decoded = decodeHtmlEntities(rawSrcset).trim();
  if (!decoded) {
    return false;
  }
  if (isHostedAvUrl(decoded)) {
    return true;
  }
  // Split srcset candidates on commas (works with or without trailing space;
  // data:video/... / data:audio/... segments before the base64 comma still match isHostedAvUrl)
  const candidates = decoded.split(',');
  for (const candidate of candidates) {
    const urlPart = candidate.trim().split(/\s+/, 1)[0] ?? '';
    if (urlPart && isHostedAvUrl(urlPart)) {
      return true;
    }
  }
  return false;
}

function assertNoHostedAudioVideoHtml(html: string): void {
  HTML_TAG_REGEX.lastIndex = 0;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = HTML_TAG_REGEX.exec(html)) !== null) {
    const tagLower = (tagMatch[1] ?? '').toLowerCase();
    if (tagLower === 'video' || tagLower === 'audio') {
      throw new ValidationError(HOSTED_AV_ERROR);
    }

    const attrsRaw = tagMatch[2] ?? '';
    if (!attrsRaw) {
      continue;
    }

    HTML_ATTR_REGEX.lastIndex = 0;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = HTML_ATTR_REGEX.exec(attrsRaw)) !== null) {
      const attrName = (attrMatch[1] ?? '').toLowerCase();
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? '';
      if (!attrVal) {
        continue;
      }

      if (attrName === 'class' && AV_CLASS_REGEX.test(decodeHtmlEntities(attrVal))) {
        throw new ValidationError(HOSTED_AV_ERROR);
      }

      if (
        attrName === 'type' &&
        (tagLower === 'source' || tagLower === 'object' || tagLower === 'embed') &&
        /^(?:video|audio)\//i.test(decodeHtmlEntities(attrVal).trim())
      ) {
        throw new ValidationError(HOSTED_AV_ERROR);
      }

      if (URL_BEARING_ATTRS.has(attrName) && isHostedAvUrl(attrVal)) {
        throw new ValidationError(HOSTED_AV_ERROR);
      }

      if (attrName === 'srcset' && isHostedAvSrcset(attrVal)) {
        throw new ValidationError(HOSTED_AV_ERROR);
      }
    }
  }
}

function assertNoHostedAudioVideoLexical(node: unknown): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      assertNoHostedAudioVideoLexical(item);
    }
    return;
  }

  if (!node || typeof node !== 'object') {
    return;
  }

  const record = node as Record<string, unknown>;
  if (typeof record.type === 'string') {
    const typeLower = record.type.toLowerCase();
    if (typeLower === 'video' || typeLower === 'audio') {
      throw new ValidationError(HOSTED_AV_ERROR);
    }
  }

  if (typeof record.html === 'string' && record.html.length > 0) {
    assertNoHostedAudioVideoHtml(record.html);
  }

  if (typeof record.src === 'string' && isHostedAvUrl(record.src)) {
    throw new ValidationError(HOSTED_AV_ERROR);
  }

  if (typeof record.url === 'string' && isHostedAvUrl(record.url)) {
    throw new ValidationError(HOSTED_AV_ERROR);
  }

  if (typeof record.srcset === 'string' && isHostedAvSrcset(record.srcset)) {
    throw new ValidationError(HOSTED_AV_ERROR);
  }

  for (const value of Object.values(record)) {
    if (value && typeof value === 'object') {
      assertNoHostedAudioVideoLexical(value);
    }
  }
}

export function assertCodeInjectionInvariants(
  head?: string | null,
  foot?: string | null,
): void {
  if (typeof head === 'string') {
    if (head.length > MAX_CODEINJECTION_CHARS) {
      throw new ValidationError(
        `Field "codeinjection_head" exceeds Ghost's ${MAX_CODEINJECTION_CHARS}-character limit (got ${head.length}).`,
      );
    }
    if (head.length > 0) {
      assertNoHostedAudioVideoHtml(head);
    }
  }

  if (typeof foot === 'string') {
    if (foot.length > MAX_CODEINJECTION_CHARS) {
      throw new ValidationError(
        `Field "codeinjection_foot" exceeds Ghost's ${MAX_CODEINJECTION_CHARS}-character limit (got ${foot.length}).`,
      );
    }
    if (foot.length > 0) {
      assertNoHostedAudioVideoHtml(foot);
    }
  }
}

export function assertContentInvariants(input: ContentValidationInput): void {
  if (input.html !== undefined && input.lexical !== undefined) {
    throw new ValidationError(
      'Provide either "html" or "lexical", not both. Omit both to perform a metadata-only update.',
    );
  }

  if (input.title !== undefined && input.title.length > 255) {
    throw new ValidationError(
      `Field "title" exceeds Ghost's 255-character limit (got ${input.title.length}).`,
    );
  }

  if (typeof input.meta_title === 'string' && input.meta_title.length > 300) {
    throw new ValidationError(
      `Field "meta_title" exceeds Ghost's 300-character limit (got ${input.meta_title.length}).`,
    );
  }

  if (typeof input.meta_description === 'string' && input.meta_description.length > 500) {
    throw new ValidationError(
      `Field "meta_description" exceeds Ghost's 500-character limit (got ${input.meta_description.length}).`,
    );
  }

  if (typeof input.custom_excerpt === 'string' && input.custom_excerpt.length > 300) {
    throw new ValidationError(
      `Field "custom_excerpt" exceeds Ghost's 300-character limit (got ${input.custom_excerpt.length}).`,
    );
  }

  if (typeof input.feature_image_alt === 'string' && input.feature_image_alt.length > 191) {
    throw new ValidationError(
      `Field "feature_image_alt" exceeds Ghost's 191-character limit (got ${input.feature_image_alt.length}).`,
    );
  }

  if (typeof input.canonical_url === 'string' && input.canonical_url.trim() !== '') {
    try {
      const parsed = new URL(input.canonical_url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Unsupported protocol');
      }
    } catch {
      throw new ValidationError(
        `Field "canonical_url" must be a valid http:// or https:// URL (got "${input.canonical_url}").`,
      );
    }
  }

  assertCodeInjectionInvariants(input.codeinjection_head, input.codeinjection_foot);

  if (typeof input.html === 'string' && input.html.length > 0) {
    assertNoHostedAudioVideoHtml(input.html);
  }

  if (typeof input.lexical === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.lexical) as unknown;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Not a JSON object');
      }
    } catch {
      throw new ValidationError('Field "lexical" must be a valid JSON string.');
    }
    assertNoHostedAudioVideoLexical(parsed);
  }
}

const KEBAB_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const H1_TAG_REGEX = /<h1(?:\s[^>]*)?>/i;
const IMG_TAG_REGEX = /<img\b[^>]*>/gi;
const ALT_ATTR_REGEX = /(?:^|[\s/])alt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ANCHOR_REGEX = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
const GENERIC_ANCHORS = new Set([
  'click here',
  'read more',
  'learn more',
  'more',
  'here',
  'link',
  'this link',
]);
const PLACEHOLDER_REGEX = /\b(?:TODO|TBD|FIXME|lorem\s+ipsum|coming\s+soon)\b/i;
const CODE_BLOCK_REGEX = /<pre\b[^>]*>[\s\S]*?<\/pre>|<code\b[^>]*>[\s\S]*?<\/code>/gi;
const EM_DASH_REGEX = /—|&mdash;|&#8212;|&#x2014;/gi;
const SCRIPT_BLOCK_REGEX = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const SCRIPT_OPEN_REGEX = /<script\b([^>]*)>/gi;
const INLINE_EVENT_ATTR_REGEX = /(?:^|[\s/])on[a-z]+\s*=/i;

function inspectCodeInjectionWarnings(
  fieldName: 'codeinjection_head' | 'codeinjection_foot',
  markup: string | null | undefined,
  warnings: ContentWarning[],
): void {
  if (!markup || markup.trim() === '') {
    return;
  }

  let hasExecutableScript = false;
  let hasInvalidJsonLd = false;

  const matchedOpenOffsets = new Set<number>();
  SCRIPT_BLOCK_REGEX.lastIndex = 0;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = SCRIPT_BLOCK_REGEX.exec(markup)) !== null) {
    matchedOpenOffsets.add(blockMatch.index);
    const attrs = blockMatch[1] ?? '';
    const body = blockMatch[2] ?? '';
    const typeMatch = /(?:^|[\s/])type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
    const scriptType = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').trim().toLowerCase();
    const hasSrc = /(?:^|[\s/])src\s*=/i.test(attrs);

    if (scriptType === 'application/ld+json' && !hasSrc) {
      try {
        JSON.parse(body.trim());
      } catch {
        hasInvalidJsonLd = true;
      }
    } else {
      hasExecutableScript = true;
    }
  }

  // Catch any unclosed <script> tags
  SCRIPT_OPEN_REGEX.lastIndex = 0;
  let openMatch: RegExpExecArray | null;
  while ((openMatch = SCRIPT_OPEN_REGEX.exec(markup)) !== null) {
    if (!matchedOpenOffsets.has(openMatch.index)) {
      hasExecutableScript = true;
    }
  }

  if (INLINE_EVENT_ATTR_REGEX.test(markup)) {
    hasExecutableScript = true;
  }

  if (hasInvalidJsonLd) {
    warnings.push({
      code: 'INVALID_JSON_LD',
      severity: 'warning',
      message: `${fieldName} contains a <script type="application/ld+json"> block with invalid JSON.`,
    });
  }

  if (hasExecutableScript) {
    warnings.push({
      code: 'CODE_INJECTION_SCRIPT_DETECTED',
      severity: 'warning',
      message: `${fieldName} contains executable JavaScript or inline event handlers. Verify the snippet is intentional and trusted (prefer supplementary application/ld+json structured data).`,
    });
  }
}

export function analyzeContentWarnings(input: {
  title?: string | null;
  slug?: string | null;
  html?: string | null;
  meta_title?: string | null;
  meta_description?: string | null;
  feature_image?: string | null;
  feature_image_alt?: string | null;
  codeinjection_head?: string | null;
  codeinjection_foot?: string | null;
}): ContentWarning[] {
  const warnings: ContentWarning[] = [];

  const metaTitle = input.meta_title?.trim() ?? '';
  if (!metaTitle) {
    warnings.push({
      code: 'MISSING_META_TITLE',
      severity: 'info',
      message:
        'Missing custom meta_title. Ghost falls back to the Post/Page title; set a concise 50-60 character meta_title for search snippets.',
    });
  } else if (metaTitle.length > 60) {
    warnings.push({
      code: 'META_TITLE_TOO_LONG',
      severity: 'info',
      message: `meta_title is ${metaTitle.length} characters (recommended 50-60 chars to avoid search result truncation).`,
    });
  }

  const metaDesc = input.meta_description?.trim() ?? '';
  if (!metaDesc) {
    warnings.push({
      code: 'MISSING_META_DESCRIPTION',
      severity: 'warning',
      message: 'Missing meta_description. Add a concise 120-160 character summary for search snippets.',
    });
  } else if (metaDesc.length < 120) {
    warnings.push({
      code: 'META_DESCRIPTION_TOO_SHORT',
      severity: 'info',
      message: `meta_description is ${metaDesc.length} characters (recommended 120-160 chars for search snippets).`,
    });
  } else if (metaDesc.length > 160) {
    warnings.push({
      code: 'META_DESCRIPTION_TOO_LONG',
      severity: 'info',
      message: `meta_description is ${metaDesc.length} characters (recommended 120-160 chars to avoid search snippet truncation).`,
    });
  }

  if (input.feature_image && (!input.feature_image_alt || input.feature_image_alt.trim() === '')) {
    warnings.push({
      code: 'MISSING_FEATURE_IMAGE_ALT',
      severity: 'warning',
      message: 'Feature Image is set without feature_image_alt. Add descriptive alt text (<= 191 chars) for accessibility and image SEO.',
    });
  }

  if (input.slug && !KEBAB_SLUG_REGEX.test(input.slug)) {
    warnings.push({
      code: 'NON_KEBAB_SLUG',
      severity: 'warning',
      message: `Slug "${input.slug}" is not lowercase kebab-case (e.g. "my-post-slug").`,
    });
  }

  inspectCodeInjectionWarnings('codeinjection_head', input.codeinjection_head, warnings);
  inspectCodeInjectionWarnings('codeinjection_foot', input.codeinjection_foot, warnings);

  const html = input.html ?? '';
  const visibleText = html
    ? html.replace(CODE_BLOCK_REGEX, ' ').replace(/<[^>]+>/g, ' ')
    : '';

  if (html) {
    if (H1_TAG_REGEX.test(html)) {
      warnings.push({
        code: 'BODY_CONTAINS_H1',
        severity: 'warning',
        message: 'Body HTML contains an <h1> tag. Ghost renders the Post/Page title as <h1>; start body headings at <h2>.',
      });
    }

    const imgTags = html.match(IMG_TAG_REGEX) ?? [];
    let missingAltCount = 0;
    for (const tag of imgTags) {
      const altMatch = ALT_ATTR_REGEX.exec(tag);
      const altText = (altMatch?.[1] ?? altMatch?.[2] ?? altMatch?.[3] ?? '').trim();
      if (!altMatch || altText === '') {
        missingAltCount += 1;
      }
    }
    if (missingAltCount > 0) {
      warnings.push({
        code: 'INLINE_IMAGE_MISSING_ALT',
        severity: 'warning',
        message: `Found ${missingAltCount} inline <img> tag(s) missing descriptive alt text.`,
      });
    }

    const genericAnchorsFound = new Set<string>();
    let anchorMatch: RegExpExecArray | null;
    ANCHOR_REGEX.lastIndex = 0;
    while ((anchorMatch = ANCHOR_REGEX.exec(html)) !== null) {
      const text = (anchorMatch[1] ?? '').replace(/<[^>]+>/g, '').trim().toLowerCase();
      if (GENERIC_ANCHORS.has(text)) {
        genericAnchorsFound.add(text);
      }
    }
    if (genericAnchorsFound.size > 0) {
      warnings.push({
        code: 'GENERIC_ANCHOR_TEXT',
        severity: 'warning',
        message: `Found generic link anchor text (${Array.from(genericAnchorsFound).join(', ')}). Use descriptive anchor text instead.`,
      });
    }

    const emDashMatches = visibleText.match(EM_DASH_REGEX) ?? [];
    const emDashCount = emDashMatches.length;
    if (emDashCount > 0) {
      const wordCount = visibleText
        .replace(EM_DASH_REGEX, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean).length;
      if (emDashCount >= 3 || emDashCount * 300 > wordCount) {
        warnings.push({
          code: 'EM_DASH_OVERUSE',
          severity: 'info',
          message: `Found ${emDashCount} em dash(es) in body text (~${wordCount} words). Prefer commas, colons, parentheses, or full stops to keep prose natural.`,
        });
      }
    }
  }

  const combinedText = `${input.title ?? ''}\n${visibleText}`;
  const placeholderMatch = PLACEHOLDER_REGEX.exec(combinedText);
  if (placeholderMatch) {
    warnings.push({
      code: 'PLACEHOLDER_TEXT_DETECTED',
      severity: 'warning',
      message: `Detected placeholder text ("${placeholderMatch[0]}"). Replace placeholders before publishing.`,
    });
  }

  return warnings;
}
