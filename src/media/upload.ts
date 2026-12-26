import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative, resolve } from 'node:path';
import type sharpNamespace from 'sharp';
import {
  AUDIO_EXTENSIONS,
  HOSTED_AV_ERROR,
  VIDEO_EXTENSIONS,
} from '../guardrails/media-policy.js';
import { sanitizeSvgBuffer } from './svg.js';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_ANIMATED_PAGES = 300;
export const MAX_DECODED_PIXELS = 64_000_000; // 64 megapixels total across all decoded frames
export const DEFAULT_MAX_WIDTH = 1600;
export const DEFAULT_WEBP_QUALITY = 82;

export type ImagePurpose = 'image' | 'profile_image' | 'icon';
export type SharpLoader = () => Promise<{ default: typeof sharpNamespace }>;

export interface PrepareImageOptions {
  filePath: string;
  purpose?: ImagePurpose;
  filename?: string;
  optimize?: boolean;
  maxWidth?: number;
  quality?: number;
  uploadRoot?: string;
  loadSharp?: SharpLoader;
}

export interface PreparedImage {
  buffer: Buffer;
  filename: string;
  mimeType: string;
  optimized: boolean;
  metadataStripped: boolean;
  passthroughReason?: string;
  originalBytes: number;
  finalBytes: number;
  width?: number;
  height?: number;
}

export class MediaValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MediaValidationError';
  }
}

type DetectedFormat =
  | 'svg'
  | 'ico'
  | 'avif'
  | 'gif'
  | 'webp'
  | 'png'
  | 'jpeg'
  | 'tiff'
  | 'video'
  | 'audio'
  | 'unknown';

type SupportedImageFormat = Exclude<DetectedFormat, 'video' | 'audio' | 'unknown'>;

const FORMAT_META: Record<SupportedImageFormat, { mime: string; ext: string }> = {
  svg: { mime: 'image/svg+xml', ext: '.svg' },
  ico: { mime: 'image/x-icon', ext: '.ico' },
  avif: { mime: 'image/avif', ext: '.avif' },
  gif: { mime: 'image/gif', ext: '.gif' },
  webp: { mime: 'image/webp', ext: '.webp' },
  png: { mime: 'image/png', ext: '.png' },
  jpeg: { mime: 'image/jpeg', ext: '.jpg' },
  tiff: { mime: 'image/tiff', ext: '.tiff' },
};

const VIDEO_FTYP_BRANDS = new Set([
  'isom',
  'iso2',
  'mp41',
  'mp42',
  'avc1',
  'qt  ',
  'M4V ',
  'm4v ',
  'dash',
]);

const AUDIO_FTYP_BRANDS = new Set(['M4A ', 'm4a ']);

function detectFormat(buffer: Buffer, filePath: string): DetectedFormat {
  // Check magic bytes first
  if (buffer.length >= 4) {
    // PNG: 89 50 4E 47
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
      return 'png';
    }
    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'jpeg';
    }
    // GIF: GIF87a / GIF89a
    if (
      buffer[0] === 0x47 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x46 &&
      buffer[3] === 0x38
    ) {
      return 'gif';
    }
    // ICO: 00 00 01 00
    if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
      return 'ico';
    }
    // TIFF: II*\0 or MM\0*
    if (
      (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
      (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
    ) {
      return 'tiff';
    }
  }

  // WebP / WAV: RIFF....WEBP or RIFF....WAVE
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    const riffType = buffer.subarray(8, 12).toString('ascii');
    if (riffType === 'WEBP') {
      return 'webp';
    }
    if (riffType === 'WAVE') {
      return 'audio';
    }
  }

  // ISO BMFF (ftyp): check AVIF first, then video/audio brands (leaving HEIC brands out)
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      const headAscii = buffer.subarray(0, Math.min(buffer.length, 32)).toString('ascii');
      if (headAscii.includes('avif') || headAscii.includes('avis')) {
        return 'avif';
      }
    }
    if (AUDIO_FTYP_BRANDS.has(brand)) {
      return 'audio';
    }
    if (VIDEO_FTYP_BRANDS.has(brand) || brand.toLowerCase().startsWith('3gp')) {
      return 'video';
    }
  }

  // WebM / MKV (EBML): 1A 45 DF A3
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'video';
  }

  // MP3 (ID3 tag or MPEG audio frame sync FF Ex / FF Fx; JPEG FF D8 already matched above)
  if (
    (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') ||
    (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0)
  ) {
    return 'audio';
  }

  // Ogg: OggS
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'audio';
  }

  // FLAC: fLaC
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return 'audio';
  }

  // SVG: XML/text starting with <svg or <?xml ... <svg
  const headText = buffer.subarray(0, Math.min(buffer.length, 512)).toString('utf8').trimStart();
  if (/^(?:<\?xml[^>]*>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg\b/i.test(headText)) {
    return 'svg';
  }

  // Fallback to extension
  const ext = extname(filePath).toLowerCase();
  if (VIDEO_EXTENSIONS.has(ext)) {
    return 'video';
  }
  if (AUDIO_EXTENSIONS.has(ext)) {
    return 'audio';
  }
  switch (ext) {
    case '.svg':
      return 'svg';
    case '.ico':
      return 'ico';
    case '.avif':
      return 'avif';
    case '.gif':
      return 'gif';
    case '.webp':
      return 'webp';
    case '.png':
      return 'png';
    case '.jpg':
    case '.jpeg':
      return 'jpeg';
    case '.tif':
    case '.tiff':
      return 'tiff';
    default:
      return 'unknown';
  }
}

function sanitizeFilename(name: string, targetExt: string): string {
  const base = basename(name);
  const currentExt = extname(base);
  const stem = (currentExt ? base.slice(0, -currentExt.length) : base)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'image';
  return `${stem}${targetExt}`;
}

export async function prepareImageForUpload(
  options: PrepareImageOptions,
): Promise<PreparedImage> {
  const purpose: ImagePurpose = options.purpose ?? 'image';
  const optimize = options.optimize ?? true;
  const maxWidth = options.maxWidth ?? DEFAULT_MAX_WIDTH;
  const quality = options.quality ?? DEFAULT_WEBP_QUALITY;

  const resolvedPath = resolve(options.filePath);

  if (options.uploadRoot) {
    const resolvedRoot = await realpath(options.uploadRoot).catch(() => resolve(options.uploadRoot!));
    let realTarget: string;
    try {
      realTarget = await realpath(resolvedPath);
    } catch {
      throw new MediaValidationError(`File not found or inaccessible: "${options.filePath}".`);
    }
    const rel = relative(resolvedRoot, realTarget);
    if (rel.startsWith('..') || isAbsolute(rel)) {
      throw new MediaValidationError(
        `File path "${options.filePath}" is outside the allowed GHOST_UPLOAD_ROOT directory.`,
      );
    }
  }

  let fileStats;
  try {
    fileStats = await stat(resolvedPath);
  } catch {
    throw new MediaValidationError(`File not found or inaccessible: "${options.filePath}".`);
  }

  if (!fileStats.isFile()) {
    throw new MediaValidationError(
      `Path "${options.filePath}" is not a regular file. Provide a path to an image file.`,
    );
  }

  if (fileStats.size === 0) {
    throw new MediaValidationError(`File "${options.filePath}" is empty (0 bytes).`);
  }

  if (fileStats.size > MAX_UPLOAD_BYTES) {
    throw new MediaValidationError(
      `File "${options.filePath}" (${(fileStats.size / (1024 * 1024)).toFixed(1)} MB) exceeds Ghost's 50 MB upload limit.`,
    );
  }

  const rawBuffer = await readFile(resolvedPath);
  const detected = detectFormat(rawBuffer, resolvedPath);
  const desiredName = options.filename ?? basename(resolvedPath);

  if (detected === 'video' || detected === 'audio') {
    throw new MediaValidationError(HOSTED_AV_ERROR);
  }

  if (detected === 'unknown') {
    throw new MediaValidationError(
      `Unsupported or unrecognized image format for "${options.filePath}". Supported inputs: JPEG, PNG, WebP, GIF, SVG, AVIF (auto-converted to WebP), TIFF, and ICO (for purpose="icon").`,
    );
  }

  if (detected === 'ico' && purpose !== 'icon') {
    throw new MediaValidationError(
      'ICO files are only accepted by Ghost when purpose is "icon". Use purpose="icon" or provide a WebP/PNG/JPEG/SVG image.',
    );
  }

  // Sanitize SVG for both optimize=true and optimize=false without loading sharp
  if (detected === 'svg') {
    const sanitized = sanitizeSvgBuffer(rawBuffer, (msg) => new MediaValidationError(msg));
    const meta = FORMAT_META.svg;
    return {
      buffer: sanitized,
      filename: sanitizeFilename(desiredName, meta.ext),
      mimeType: meta.mime,
      optimized: false,
      metadataStripped: true,
      passthroughReason: 'svg_sanitized',
      originalBytes: rawBuffer.length,
      finalBytes: sanitized.length,
    };
  }

  // ICO passthrough (purpose="icon" only; libvips/sharp cannot decode ICO)
  if (detected === 'ico') {
    const meta = FORMAT_META.ico;
    return {
      buffer: rawBuffer,
      filename: sanitizeFilename(desiredName, meta.ext),
      mimeType: meta.mime,
      optimized: false,
      metadataStripped: false,
      passthroughReason: 'ico_passthrough',
      originalBytes: rawBuffer.length,
      finalBytes: rawBuffer.length,
    };
  }

  // Reject raw formats unsupported by Ghost Admin API when optimize=false
  if (!optimize) {
    if (detected === 'avif') {
      throw new MediaValidationError(
        'Ghost Admin API rejects raw .avif uploads. Retry with optimize: true (the default) to automatically convert AVIF to WebP.',
      );
    }
    if (detected === 'tiff') {
      throw new MediaValidationError(
        'Ghost Admin API rejects raw .tiff uploads. Retry with optimize: true (the default) to automatically convert TIFF to WebP.',
      );
    }
  }

  // Lazy-load sharp for all raster images (both optimize=true and optimize=false strip metadata)
  const loadSharp: SharpLoader =
    options.loadSharp ?? (() => import('sharp') as Promise<{ default: typeof sharpNamespace }>);

  let sharpFn: typeof sharpNamespace;
  try {
    const mod = await loadSharp();
    sharpFn = mod.default;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new MediaValidationError(
      `Metadata stripping requires the native "sharp" module, which failed to load: ${reason}. Reinstall or rebuild "sharp" for this platform; nothing was uploaded.`,
    );
  }

  return encodeRasterWithSharp(sharpFn, {
    rawBuffer,
    detected,
    desiredName,
    optimize,
    maxWidth,
    quality,
  });
}

type RasterFormat = Exclude<SupportedImageFormat, 'svg' | 'ico'>;

async function encodeRasterWithSharp(
  sharpFn: typeof sharpNamespace,
  params: {
    rawBuffer: Buffer;
    detected: RasterFormat;
    desiredName: string;
    optimize: boolean;
    maxWidth: number;
    quality: number;
  },
): Promise<PreparedImage> {
  const { rawBuffer, detected, desiredName, optimize, maxWidth, quality } = params;
  const headerMeta = await sharpFn(rawBuffer, {
    limitInputPixels: MAX_DECODED_PIXELS,
  }).metadata();

  const pages = detected === 'gif' || detected === 'webp' ? (headerMeta.pages ?? 1) : 1;
  if (pages > MAX_ANIMATED_PAGES) {
    throw new MediaValidationError(
      `Animated image has ${pages} frames, exceeding the safe limit of ${MAX_ANIMATED_PAGES} frames. Trim the animation or use an external YouTube Embed instead.`,
    );
  }

  const width = headerMeta.width ?? 0;
  const frameHeight = headerMeta.pageHeight ?? headerMeta.height ?? 0;
  const totalPixels = width * frameHeight * pages;
  if (totalPixels > MAX_DECODED_PIXELS) {
    throw new MediaValidationError(
      `Image dimensions (${width}x${frameHeight} across ${pages} frame(s), ${(totalPixels / 1_000_000).toFixed(1)} MP) exceed the safe decoded pixel limit of ${MAX_DECODED_PIXELS / 1_000_000} MP.`,
    );
  }

  const isAnimated = pages > 1;
  const sharpInputOpts = isAnimated
    ? { animated: true, limitInputPixels: MAX_DECODED_PIXELS }
    : { limitInputPixels: MAX_DECODED_PIXELS };

  let pipeline: ReturnType<typeof sharpNamespace>;
  let targetMeta: { mime: string; ext: string };

  if (!optimize) {
    targetMeta = FORMAT_META[detected];
    if (detected === 'gif') {
      pipeline = sharpFn(rawBuffer, sharpInputOpts).gif();
    } else if (detected === 'webp') {
      pipeline = isAnimated
        ? sharpFn(rawBuffer, sharpInputOpts).webp({ quality: 92 })
        : sharpFn(rawBuffer, sharpInputOpts).rotate().webp({ quality: 92 });
    } else if (detected === 'png') {
      pipeline = sharpFn(rawBuffer, sharpInputOpts).rotate().png();
    } else {
      pipeline = sharpFn(rawBuffer, sharpInputOpts).rotate().jpeg({ quality: 92 });
    }
  } else {
    targetMeta = FORMAT_META.webp;
    pipeline = isAnimated
      ? sharpFn(rawBuffer, sharpInputOpts)
          .resize({ width: maxWidth, withoutEnlargement: true })
          .webp({ quality })
      : sharpFn(rawBuffer, sharpInputOpts)
          .rotate()
          .resize({ width: maxWidth, withoutEnlargement: true })
          .webp({ quality });
  }

  const { data: encodedBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });

  return {
    buffer: encodedBuffer,
    filename: sanitizeFilename(desiredName, targetMeta.ext),
    mimeType: targetMeta.mime,
    optimized: optimize,
    metadataStripped: true,
    originalBytes: rawBuffer.length,
    finalBytes: encodedBuffer.length,
    width: info.width,
    height: isAnimated ? Math.round(info.height / pages) : info.height,
  };
}
