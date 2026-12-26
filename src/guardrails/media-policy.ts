export const HOSTED_AV_ERROR =
  'Ghost-hosted video/audio is not allowed. Upload videos to YouTube or audio to SoundCloud and embed the link in the Post/Page.';

export const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v']);

export const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.flac', '.aac']);

const AV_EXTENSION_ALTERNATION = Array.from([...VIDEO_EXTENSIONS, ...AUDIO_EXTENSIONS])
  .map((ext) => ext.slice(1))
  .join('|');

export const HOSTED_AV_URL_REGEX = new RegExp(
  `(?:\\/content\\/media\\/|\\.(?:${AV_EXTENSION_ALTERNATION})(?:[?#]|$))`,
  'i',
);

const HTML_NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  colon: ':',
  sol: '/',
  period: '.',
  num: '#',
  quest: '?',
  tab: '\t',
  newline: '\n',
};

export function decodeHtmlEntities(raw: string): string {
  return raw.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z]+);?/g,
    (match, ref: string) => {
      if (ref.startsWith('#x') || ref.startsWith('#X')) {
        const cp = Number.parseInt(ref.slice(2), 16);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      if (ref.startsWith('#')) {
        const cp = Number.parseInt(ref.slice(1), 10);
        return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
      }
      const mapped = HTML_NAMED_ENTITIES[ref.toLowerCase()];
      return mapped ?? match;
    },
  );
}

function stripControlAndWhitespace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) > 0x20) {
      out += value[i];
    }
  }
  return out;
}

export function isHostedAvUrl(rawUrl: string): boolean {
  const decoded = decodeHtmlEntities(rawUrl).trim();
  if (!decoded) {
    return false;
  }

  const compact = stripControlAndWhitespace(decoded).toLowerCase();
  if (compact.startsWith('data:video/') || compact.startsWith('data:audio/')) {
    return true;
  }

  if (HOSTED_AV_URL_REGEX.test(decoded) || HOSTED_AV_URL_REGEX.test(compact)) {
    return true;
  }

  try {
    const percentDecoded = decodeURIComponent(decoded);
    if (HOSTED_AV_URL_REGEX.test(percentDecoded)) {
      return true;
    }
  } catch {
    // Ignore malformed percent-encoding
  }

  return false;
}
