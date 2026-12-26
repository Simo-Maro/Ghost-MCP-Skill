import { mkdtemp, open, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectTestMcp, jsonResponse, verifyGhostJwt } from './helpers/mcp-harness.js';

let tempDir: string;
let outsideDir: string;
let largePngPath: string;
let exifJpegPath: string;
let avifPath: string;
let svgPath: string;
let animatedGifPath: string;
let icoPath: string;

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'ghost-mcp-media-'));
  outsideDir = await mkdtemp(join(tmpdir(), 'ghost-mcp-outside-'));

  // 1. Large PNG (2200x1100)
  largePngPath = join(tempDir, 'hero-raw.png');
  await sharp({
    create: { width: 2200, height: 1100, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } },
  })
    .png()
    .toFile(largePngPath);

  // 2. JPEG with EXIF metadata
  exifJpegPath = join(tempDir, 'photo-exif.jpg');
  await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 100, b: 50 } },
  })
    .withExif({ IFD0: { Artist: 'Secret Camera User', Make: 'TestCam' } })
    .jpeg()
    .toFile(exifJpegPath);

  // 3. Real AVIF
  avifPath = join(tempDir, 'modern-shot.avif');
  await sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 180, b: 90 } },
  })
    .avif()
    .toFile(avifPath);

  // 4. SVG
  svgPath = join(tempDir, 'diagram.svg');
  await writeFile(
    svgPath,
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40" fill="blue"/></svg>',
    'utf8',
  );

  // 5. Multi-frame animated GIF (2 distinct 32x32 frames: red then blue)
  animatedGifPath = join(tempDir, 'spinner.gif');
  const framePixels = Buffer.alloc(32 * 64 * 4);
  for (let i = 0; i < 32 * 32; i++) {
    framePixels[i * 4] = 255; // R
    framePixels[i * 4 + 3] = 255; // A
  }
  for (let i = 32 * 32; i < 32 * 64; i++) {
    framePixels[i * 4 + 2] = 255; // B
    framePixels[i * 4 + 3] = 255; // A
  }
  await sharp(framePixels, {
    raw: { width: 32, height: 64, channels: 4, pageHeight: 32 },
  })
    .gif({ delay: [100, 100] })
    .toFile(animatedGifPath);

  // 6. Minimal valid ICO header
  icoPath = join(tempDir, 'favicon.ico');
  const icoBytes = Buffer.from([
    0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10, 0x00, 0x00, 0x01, 0x00, 0x20, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  await writeFile(icoPath, icoBytes);
});

afterAll(async () => {
  await rm(tempDir, { recursive: true, force: true });
  await rm(outsideDir, { recursive: true, force: true });
});

async function extractUploadedFile(body: RequestInit['body']) {
  expect(body).toBeInstanceOf(FormData);
  const fd = body as FormData;
  const file = fd.get('file');
  expect(file).toBeInstanceOf(Blob);
  const blob = file as File;
  const bytes = Buffer.from(await blob.arrayBuffer());
  return {
    bytes,
    name: blob.name,
    type: blob.type,
    purpose: fd.get('purpose'),
    ref: fd.get('ref'),
  };
}

describe('upload_image media pipeline (real fixtures + real sharp)', () => {
  it('converts and downscales a 2200px PNG to 1600px WebP with SEO filename override', async () => {
    let uploaded: Awaited<ReturnType<typeof extractUploadedFile>> | undefined;
    const ctx = await connectTestMcp({}, async (req) => {
      verifyGhostJwt(req.headers.get('authorization'));
      expect(req.headers.get('accept-version')).toBe('v6.0');
      expect(req.headers.get('content-type')).toBeNull();
      uploaded = await extractUploadedFile(req.body);
      return jsonResponse({
        images: [{ url: 'https://example.ghost.test/content/images/seo-hero.webp', ref: 'ref-1' }],
      });
    });

    try {
      const res = await ctx.client.callTool({
        name: 'upload_image',
        arguments: {
          filePath: largePngPath,
          filename: 'SEO Hero Image.png',
          ref: 'ref-1',
        },
      });
      expect(res.isError).toBeFalsy();
      expect(uploaded).toBeDefined();
      expect(uploaded?.name).toBe('seo-hero-image.webp');
      expect(uploaded?.type).toBe('image/webp');
      expect(uploaded?.purpose).toBe('image');
      expect(uploaded?.ref).toBe('ref-1');

      const outMeta = await sharp(uploaded!.bytes).metadata();
      expect(outMeta.format).toBe('webp');
      expect(outMeta.width).toBe(1600);
      expect(outMeta.height).toBe(800);
    } finally {
      await ctx.close();
    }
  });

  it('strips EXIF metadata from JPEG and honors maxWidth/quality overrides', async () => {
    let uploadedBytes: Buffer | undefined;
    const ctx = await connectTestMcp({}, async (req) => {
      const file = await extractUploadedFile(req.body);
      uploadedBytes = file.bytes;
      return jsonResponse({
        images: [{ url: 'https://example.ghost.test/content/images/photo.webp', ref: null }],
      });
    });

    try {
      const res = await ctx.client.callTool({
        name: 'upload_image',
        arguments: {
          filePath: exifJpegPath,
          maxWidth: 400,
          quality: 65,
        },
      });
      expect(res.isError).toBeFalsy();
      const meta = await sharp(uploadedBytes!).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.width).toBe(400);
      expect(meta.exif).toBeUndefined();
    } finally {
      await ctx.close();
    }
  });

  it('auto-converts .avif to WebP when optimize=true, and rejects raw .avif when optimize=false', async () => {
    let uploadedName = '';
    const ctx = await connectTestMcp({}, async (req) => {
      const file = await extractUploadedFile(req.body);
      uploadedName = file.name;
      return jsonResponse({
        images: [{ url: 'https://example.ghost.test/content/images/modern-shot.webp', ref: null }],
      });
    });

    try {
      const okRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: avifPath },
      });
      expect(okRes.isError).toBeFalsy();
      expect(uploadedName).toBe('modern-shot.webp');

      const rawRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: avifPath, optimize: false },
      });
      expect(rawRes.isError).toBe(true);
      const text = (rawRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(text).toMatch(/\.avif/i);
    } finally {
      await ctx.close();
    }
  });

  it('sanitizes SVGs, rejects active SVG content, converts animated GIF to animated WebP, and passes ICO through honestly', async () => {
    const metadataSvgPath = join(tempDir, 'with-meta.svg');
    await writeFile(
      metadataSvgPath,
      '<!-- generator comment --><svg xmlns="http://www.w3.org/2000/svg" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="100" height="100"><sodipodi:namedview id="nv1"/><metadata><rdf:RDF>secret author</rdf:RDF></metadata><circle inkscape:label="c" cx="50" cy="50" r="40" fill="blue"/><inkscape:perspective id="p1">meta</inkscape:perspective></svg>',
      'utf8',
    );
    const scriptSvgPath = join(tempDir, 'xss-script.svg');
    await writeFile(
      scriptSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      'utf8',
    );
    const onloadSvgPath = join(tempDir, 'xss-onload.svg');
    await writeFile(
      onloadSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
      'utf8',
    );
    const externalUseSvgPath = join(tempDir, 'xss-use.svg');
    await writeFile(
      externalUseSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/payload.svg#x"/></svg>',
      'utf8',
    );
    const dualHrefSvgPath = join(tempDir, 'xss-dual-href.svg');
    await writeFile(
      dualHrefSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use href="#local" xlink:href="https://evil.example/payload.svg#x"/></svg>',
      'utf8',
    );
    const commentSplitScriptSvgPath = join(tempDir, 'xss-comment-split.svg');
    await writeFile(
      commentSplitScriptSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg"><scr<!--x-->ipt>alert(1)</scr<!--x-->ipt></svg>',
      'utf8',
    );
    const commentSplitJsHrefSvgPath = join(tempDir, 'xss-comment-js.svg');
    await writeFile(
      commentSplitJsHrefSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="java<!--x-->script:alert(1)"><rect width="10" height="10"/></a></svg>',
      'utf8',
    );

    const uploads: Array<{ name: string; type: string; bytes: Buffer }> = [];
    const ctx = await connectTestMcp({}, async (req) => {
      const file = await extractUploadedFile(req.body);
      uploads.push({ name: file.name, type: file.type, bytes: file.bytes });
      return jsonResponse({
        images: [{ url: `https://example.ghost.test/content/images/${file.name}`, ref: null }],
      });
    });

    try {
      const svgRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: svgPath },
      });
      expect(svgRes.isError).toBeFalsy();
      const svgOut = svgRes.structuredContent as {
        optimized: boolean;
        metadataStripped: boolean;
        passthroughReason: string;
      };
      expect(svgOut.optimized).toBe(false);
      expect(svgOut.metadataStripped).toBe(true);
      expect(svgOut.passthroughReason).toBe('svg_sanitized');

      const metaSvgRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: metadataSvgPath },
      });
      expect(metaSvgRes.isError).toBeFalsy();
      const cleanedSvg = uploads[uploads.length - 1]!.bytes.toString('utf8');
      expect(cleanedSvg).not.toContain('<metadata>');
      expect(cleanedSvg).not.toContain('secret author');
      expect(cleanedSvg).not.toContain('generator comment');
      expect(cleanedSvg).not.toContain('inkscape:');
      expect(cleanedSvg).not.toContain('sodipodi:');
      expect(cleanedSvg).toContain('<circle');

      for (const badSvg of [
        scriptSvgPath,
        onloadSvgPath,
        externalUseSvgPath,
        dualHrefSvgPath,
        commentSplitScriptSvgPath,
        commentSplitJsHrefSvgPath,
      ]) {
        const badRes = await ctx.client.callTool({
          name: 'upload_image',
          arguments: { filePath: badSvg },
        });
        expect(badRes.isError).toBe(true);
      }

      const gifRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: animatedGifPath },
      });
      expect(gifRes.isError).toBeFalsy();
      const gifOut = gifRes.structuredContent as {
        optimized: boolean;
        metadataStripped: boolean;
        mimeType: string;
        passthroughReason?: string;
      };
      expect(gifOut.optimized).toBe(true);
      expect(gifOut.metadataStripped).toBe(true);
      expect(gifOut.mimeType).toBe('image/webp');
      expect(gifOut.passthroughReason).toBeUndefined();
      const uploadedGif = uploads[uploads.length - 1]!;
      expect(uploadedGif.type).toBe('image/webp');
      const gifMeta = await sharp(uploadedGif.bytes, { animated: true }).metadata();
      expect(gifMeta.format).toBe('webp');
      expect(gifMeta.pages).toBe(2);

      const icoOk = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: icoPath, purpose: 'icon' },
      });
      expect(icoOk.isError).toBeFalsy();
      const icoOut = icoOk.structuredContent as {
        metadataStripped: boolean;
        passthroughReason: string;
      };
      expect(icoOut.metadataStripped).toBe(false);
      expect(icoOut.passthroughReason).toBe('ico_passthrough');

      const icoBadPurpose = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: icoPath, purpose: 'image' },
      });
      expect(icoBadPurpose.isError).toBe(true);
    } finally {
      await ctx.close();
    }
  });

  it('strips EXIF when optimize=false while preserving original format, and rejects video/audio files with Embed guidance', async () => {
    const fakeMp4Path = join(tempDir, 'clip.mp4');
    await writeFile(
      fakeMp4Path,
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00]),
    );
    const fakeMp3Path = join(tempDir, 'recording.mp3');
    await writeFile(fakeMp3Path, Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'binary'));

    let uploaded: { type: string; bytes: Buffer } | undefined;
    const ctx = await connectTestMcp({}, async (req) => {
      const file = await extractUploadedFile(req.body);
      uploaded = { type: file.type, bytes: file.bytes };
      return jsonResponse({
        images: [{ url: `https://example.ghost.test/content/images/${file.name}`, ref: null }],
      });
    });

    try {
      const res = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: exifJpegPath, optimize: false },
      });
      expect(res.isError).toBeFalsy();
      const out = res.structuredContent as {
        mimeType: string;
        optimized: boolean;
        metadataStripped: boolean;
        passthroughReason?: string;
      };
      expect(out.mimeType).toBe('image/jpeg');
      expect(out.optimized).toBe(false);
      expect(out.metadataStripped).toBe(true);
      expect(out.passthroughReason).toBeUndefined();
      expect(uploaded?.type).toBe('image/jpeg');
      const meta = await sharp(uploaded!.bytes).metadata();
      expect(meta.format).toBe('jpeg');
      expect(meta.exif).toBeUndefined();

      const mp4Res = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: fakeMp4Path },
      });
      expect(mp4Res.isError).toBe(true);
      const mp4Text = (mp4Res.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(mp4Text).toMatch(/YouTube/);

      const mp3Res = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: fakeMp3Path },
      });
      expect(mp3Res.isError).toBe(true);
      const mp3Text = (mp3Res.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(mp3Text).toMatch(/SoundCloud/);
    } finally {
      await ctx.close();
    }
  });

  it('enforces directory check, 50 MB size cap, and GHOST_UPLOAD_ROOT jail', async () => {
    const outsideFile = join(outsideDir, 'escape.svg');
    await writeFile(outsideFile, '<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');

    const oversizedFile = join(tempDir, 'huge.png');
    const fh = await open(oversizedFile, 'w');
    try {
      await fh.truncate(50 * 1024 * 1024 + 1024);
    } finally {
      await fh.close();
    }

    const ctx = await connectTestMcp({ uploadRoot: tempDir });
    try {
      const dirRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: tempDir },
      });
      expect(dirRes.isError).toBe(true);

      const bigRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: oversizedFile },
      });
      expect(bigRes.isError).toBe(true);
      const bigText = (bigRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(bigText).toMatch(/50 MB/i);

      const escapeRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: outsideFile },
      });
      expect(escapeRes.isError).toBe(true);
      const text = (escapeRes.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(text).toMatch(/GHOST_UPLOAD_ROOT/i);
    } finally {
      await ctx.close();
    }
  });

  it('boots without loading sharp and refuses to upload unstripped rasters when lazy sharp import fails', async () => {
    let sharpLoadAttempts = 0;
    let uploadRequests = 0;
    const ctx = await connectTestMcp(
      {},
      () => {
        uploadRequests += 1;
        return jsonResponse({ images: [{ url: 'https://example.ghost.test/x.svg', ref: null }] });
      },
      {
        loadSharp: async () => {
          sharpLoadAttempts += 1;
          throw new Error('Could not load sharp native binary');
        },
      },
    );

    try {
      // Listing tools must not load sharp
      await ctx.client.listTools();
      expect(sharpLoadAttempts).toBe(0);

      // SVG sanitization must not load sharp
      const svgRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: svgPath },
      });
      expect(svgRes.isError).toBeFalsy();
      expect(sharpLoadAttempts).toBe(0);
      expect(uploadRequests).toBe(1);

      // Raster with optimize=true triggers lazy sharp load and uploads nothing
      const failOptTrue = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: largePngPath, optimize: true },
      });
      expect(sharpLoadAttempts).toBe(1);
      expect(failOptTrue.isError).toBe(true);
      const textTrue = (failOptTrue.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(textTrue).toMatch(/nothing was uploaded/i);
      expect(textTrue).not.toMatch(/optimize:\s*false/i);

      // Raster with optimize=false also requires sharp for metadata stripping and uploads nothing
      const failOptFalse = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: largePngPath, optimize: false },
      });
      expect(sharpLoadAttempts).toBe(2);
      expect(failOptFalse.isError).toBe(true);
      const textFalse = (failOptFalse.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(textFalse).toMatch(/nothing was uploaded/i);
      expect(uploadRequests).toBe(1);
    } finally {
      await ctx.close();
    }
  });

  it('blocks SVG parser/XSS bypasses, strips title/desc/data-*, allows internal #id refs, and caps animated frames/pixels', async () => {
    const richMetaSvgPath = join(tempDir, 'rich-meta.svg');
    await writeFile(
      richMetaSvgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><defs><linearGradient id="g1"><stop offset="0%" stop-color="red"/></linearGradient><circle id="dot" cx="10" cy="10" r="5"/></defs><title>AI generated secret prompt</title><desc>Author: Secret</desc><g data-prompt="hidden" data-model="secret"><use href="#dot"/><rect width="20" height="20" fill="url(#g1)"/></g></svg>',
      'utf8',
    );

    const maliciousSvgs: Array<[string, string]> = [
      ['entity-js.svg', '<svg xmlns="http://www.w3.org/2000/svg"><use href="&#106;avascript:alert(1)"/></svg>'],
      ['tab-js.svg', '<svg xmlns="http://www.w3.org/2000/svg"><use href="java\tscript:alert(1)"/></svg>'],
      ['newline-js.svg', '<svg xmlns="http://www.w3.org/2000/svg"><use href="java\nscript:alert(1)"/></svg>'],
      ['ns-script.svg', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>'],
      ['smil-set.svg', '<svg xmlns="http://www.w3.org/2000/svg"><set attributeName="href" to="&#106;avascript:alert(1)"/></svg>'],
      ['style-import.svg', '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/track.css)</style><rect width="10" height="10"/></svg>'],
      ['data-svg-use.svg', '<svg xmlns="http://www.w3.org/2000/svg"><use href="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="/></svg>'],
      ['relative-use.svg', '<svg xmlns="http://www.w3.org/2000/svg"><use href="/other.svg#x"/></svg>'],
      ['embedded-jpeg-exif.svg', '<svg xmlns="http://www.w3.org/2000/svg"><image href="data:image/jpeg;base64,/9j/4AAQSkZJRg=="/></svg>'],
      ['doctype-entity.svg', '<!DOCTYPE svg [<!ENTITY xxe "secret">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>'],
      ['external-css-url.svg', '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill: url(https://evil.example/a.svg#x)" width="10" height="10"/></svg>'],
    ];

    const badPaths: string[] = [];
    for (const [name, content] of maliciousSvgs) {
      const p = join(tempDir, name);
      await writeFile(p, content, 'utf8');
      badPaths.push(p);
    }

    const uploadedSvgs: string[] = [];
    const ctx = await connectTestMcp({}, async (req) => {
      const file = await extractUploadedFile(req.body);
      uploadedSvgs.push(file.bytes.toString('utf8'));
      return jsonResponse({
        images: [{ url: `https://example.ghost.test/content/images/${file.name}`, ref: null }],
      });
    });

    try {
      const okRes = await ctx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: richMetaSvgPath },
      });
      expect(okRes.isError).toBeFalsy();
      const cleaned = uploadedSvgs[0] ?? '';
      expect(cleaned).not.toContain('AI generated secret prompt');
      expect(cleaned).not.toContain('Author: Secret');
      expect(cleaned).not.toContain('<title');
      expect(cleaned).not.toContain('<desc');
      expect(cleaned).not.toContain('data-prompt');
      expect(cleaned).not.toContain('data-model');
      expect(cleaned).toContain('href="#dot"');
      expect(cleaned).toContain('fill="url(#g1)"');

      for (const badPath of badPaths) {
        const res = await ctx.client.callTool({
          name: 'upload_image',
          arguments: { filePath: badPath },
        });
        expect(res.isError, `Expected SVG to be rejected: ${badPath}`).toBe(true);
      }
      expect(uploadedSvgs).toHaveLength(1);
    } finally {
      await ctx.close();
    }

    // Animated frame-count and decoded-pixel DoS caps
    let mockMeta: { pages?: number; width?: number; height?: number; pageHeight?: number } = {
      pages: 350,
      width: 64,
      height: 64,
    };
    const fakeSharp = (() => ({
      metadata: async () => mockMeta,
    })) as unknown as typeof sharp;

    const dosCtx = await connectTestMcp({}, undefined, {
      loadSharp: async () => ({ default: fakeSharp }),
    });

    try {
      const tooManyFrames = await dosCtx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: animatedGifPath },
      });
      expect(tooManyFrames.isError).toBe(true);
      const frameMsg = (tooManyFrames.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(frameMsg).toMatch(/350 frames/i);

      mockMeta = { pages: 10, width: 4000, height: 4000, pageHeight: 4000 };
      const tooManyPixels = await dosCtx.client.callTool({
        name: 'upload_image',
        arguments: { filePath: animatedGifPath },
      });
      expect(tooManyPixels.isError).toBe(true);
      const pixelMsg = (tooManyPixels.content as Array<{ text?: string }>)[0]?.text ?? '';
      expect(pixelMsg).toMatch(/decoded pixel limit/i);
      expect(dosCtx.requests).toHaveLength(0);
    } finally {
      await dosCtx.close();
    }
  });
});
