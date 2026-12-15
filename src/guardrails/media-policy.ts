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

export const HOSTED_AV_ATTR_REGEX = new RegExp(
  `(?:src|href)\\s*=\\s*(?:"[^"]*\\.(?:${AV_EXTENSION_ALTERNATION})(?:[?#][^"]*)?"|'[^']*\\.(?:${AV_EXTENSION_ALTERNATION})(?:[?#][^']*)?'|[^\\s>]*\\.(?:${AV_EXTENSION_ALTERNATION})(?:[?#][^\\s>]*)?)`,
  'i',
);
