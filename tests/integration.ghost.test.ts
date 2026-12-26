import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseConfig } from '../src/config.js';
import { createServer } from '../src/server.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnvIfNeeded(): void {
  if (process.env.GHOST_URL && process.env.GHOST_ADMIN_API_KEY) {
    return;
  }
  const envPath = join(REPO_ROOT, '.env');
  if (!existsSync(envPath)) {
    return;
  }
  const raw = readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const RUN_LIVE = process.env.GHOST_INTEGRATION_TEST === '1';
if (RUN_LIVE) {
  loadDotEnvIfNeeded();
}

describe.skipIf(!RUN_LIVE)('Live Ghost 6.x integration tests (opt-in)', () => {
  let client: Client;
  let closeServer: () => Promise<void>;
  let tempDir: string;
  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  beforeAll(async () => {
    const config = parseConfig({ env: process.env, argv: [] });
    const server = createServer(config);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'ghost-live-integration-client', version: '1.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    closeServer = async () => {
      await client.close();
      await server.close();
    };
    tempDir = await mkdtemp(join(tmpdir(), 'ghost-mcp-live-it-'));
  }, 30_000);

  afterAll(async () => {
    if (closeServer) {
      await closeServer();
    }
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it('connects to live Ghost 6.x via get_site_info and completes audit_site_readiness with live probes', async () => {
    const siteRes = await client.callTool({ name: 'get_site_info', arguments: {} });
    expect(siteRes.isError).toBeFalsy();
    const site = siteRes.structuredContent as { title: string; url: string; version: string };
    expect(site.title.length).toBeGreaterThan(0);
    expect(site.url).toMatch(/^https?:\/\//i);
    expect(site.version).toMatch(/^6\./);

    const auditRes = await client.callTool({
      name: 'audit_site_readiness',
      arguments: { checkLiveEndpoints: true, timeoutMs: 10000 },
    });
    expect(auditRes.isError).toBeFalsy();
    const report = auditRes.structuredContent as {
      site: { version: string; https: boolean };
      liveEndpointProbes: { checked: boolean; results: Array<{ endpoint: string; status: number | null }> };
    };
    expect(report.site.version).toMatch(/^6\./);
    expect(report.liveEndpointProbes.checked).toBe(true);
    expect(report.liveEndpointProbes.results.map((r) => r.endpoint)).toEqual([
      '/robots.txt',
      '/sitemap.xml',
      '/ads.txt',
    ]);
  }, 30_000);

  it('creates, reads by slug, preserves Lexical body on metadata-only update, enforces optimistic locking, and deletes a Draft Post', async () => {
    const slug = `mcp-it-post-${runId}`;
    let createdId: string | undefined;

    try {
      const createRes = await client.callTool({
        name: 'create_post',
        arguments: {
          title: `MCP Integration Post ${runId}`,
          slug,
          status: 'draft',
          meta_title: 'MCP Integration Test Post',
          meta_description:
            'Temporary integration test draft created by ghost-cms-mcp to verify Ghost v6.0 HTML conversion, optimistic locking, and cleanup.',
          html: [
            '<h2>Overview</h2>',
            '<p>Temporary integration test content verified against live Ghost 6.x.</p>',
            '<figure class="kg-card kg-embed-card"><iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" title="Demo video" frameborder="0" loading="lazy" allowfullscreen></iframe></figure>',
          ].join(''),
        },
      });
      expect(createRes.isError).toBeFalsy();
      const created = (
        createRes.structuredContent as {
          post: { id: string; slug: string; status: string; updated_at: string };
        }
      ).post;
      createdId = created.id;
      expect(created.slug).toBe(slug);
      expect(created.status).toBe('draft');

      // Fetch by slug with both html and lexical
      const getRes = await client.callTool({
        name: 'get_post',
        arguments: { slug, format: 'both' },
      });
      expect(getRes.isError).toBeFalsy();
      const fetched = (
        getRes.structuredContent as {
          post: { id: string; updated_at: string; html: string | null; lexical: string | null };
        }
      ).post;
      expect(fetched.id).toBe(createdId);
      expect(fetched.html).toContain('Temporary integration test content');
      expect(fetched.lexical).toBeTruthy();
      const originalLexical = fetched.lexical!;

      // Stale updated_at MUST be rejected on metadata-only update (closing Ghost 6.77.0 gap)
      const staleRes = await client.callTool({
        name: 'update_post',
        arguments: {
          id: createdId,
          updated_at: '2020-01-01T00:00:00.000Z',
          meta_title: 'Should Fail',
        },
      });
      expect(staleRes.isError).toBe(true);

      // Valid metadata-only update MUST succeed and preserve Lexical body verbatim
      const updateRes = await client.callTool({
        name: 'update_post',
        arguments: {
          id: createdId,
          updated_at: fetched.updated_at,
          meta_title: 'Updated Integration Meta Title',
        },
      });
      expect(updateRes.isError).toBeFalsy();

      const afterUpdate = await client.callTool({
        name: 'get_post',
        arguments: { id: createdId, format: 'both' },
      });
      expect(afterUpdate.isError).toBeFalsy();
      const updatedPost = (
        afterUpdate.structuredContent as { post: { meta_title: string | null; lexical: string | null } }
      ).post;
      expect(updatedPost.meta_title).toBe('Updated Integration Meta Title');
      expect(updatedPost.lexical).toBe(originalLexical);
    } finally {
      if (createdId) {
        const delRes = await client.callTool({
          name: 'delete_post',
          arguments: { id: createdId },
        });
        expect(delRes.isError).toBeFalsy();
      }
    }
  }, 30_000);

  it('creates, fetches by slug, updates metadata, and deletes a Draft Page', async () => {
    const slug = `mcp-it-page-${runId}`;
    let pageId: string | undefined;

    try {
      const createRes = await client.callTool({
        name: 'create_page',
        arguments: {
          title: `MCP Integration Page ${runId}`,
          slug,
          status: 'draft',
          show_title_and_feature_image: false,
          html: '<h2>Standalone Page</h2><p>Temporary Page for Ghost 6.x integration test.</p>',
        },
      });
      expect(createRes.isError).toBeFalsy();
      const created = (
        createRes.structuredContent as {
          page: { id: string; updated_at: string; show_title_and_feature_image?: boolean };
        }
      ).page;
      pageId = created.id;

      const getRes = await client.callTool({
        name: 'get_page',
        arguments: { slug, format: 'html' },
      });
      expect(getRes.isError).toBeFalsy();
      const fetched = (getRes.structuredContent as { page: { id: string; updated_at: string } }).page;
      expect(fetched.id).toBe(pageId);

      const updateRes = await client.callTool({
        name: 'update_page',
        arguments: {
          id: pageId,
          updated_at: fetched.updated_at,
          meta_title: 'Updated Page Meta',
        },
      });
      expect(updateRes.isError).toBeFalsy();
    } finally {
      if (pageId) {
        const delRes = await client.callTool({
          name: 'delete_page',
          arguments: { id: pageId },
        });
        expect(delRes.isError).toBeFalsy();
      }
    }
  }, 30_000);

  it('creates, reads, updates with optimistic locking, and deletes an #internal Tag', async () => {
    const tagName = `#mcp-it-${runId}`;
    let tagId: string | undefined;

    try {
      const createRes = await client.callTool({
        name: 'create_tag',
        arguments: {
          name: tagName,
          description: 'Temporary integration test tag',
        },
      });
      expect(createRes.isError).toBeFalsy();
      const created = (
        createRes.structuredContent as {
          tag: { id: string; slug: string; visibility: string; updated_at?: string };
        }
      ).tag;
      tagId = created.id;
      expect(created.visibility).toBe('internal');

      const getRes = await client.callTool({
        name: 'get_tag',
        arguments: { slug: created.slug, includePostCount: true },
      });
      expect(getRes.isError).toBeFalsy();
      const fetched = (
        getRes.structuredContent as { tag: { id: string; updated_at?: string; post_count?: number } }
      ).tag;
      expect(fetched.id).toBe(tagId);
      expect(fetched.post_count).toBe(0);

      if (fetched.updated_at) {
        const staleRes = await client.callTool({
          name: 'update_tag',
          arguments: {
            id: tagId,
            updated_at: '2020-01-01T00:00:00.000Z',
            description: 'Should fail',
          },
        });
        expect(staleRes.isError).toBe(true);
      }

      const updateRes = await client.callTool({
        name: 'update_tag',
        arguments: {
          id: tagId,
          ...(fetched.updated_at ? { updated_at: fetched.updated_at } : {}),
          description: 'Updated temporary integration tag',
        },
      });
      expect(updateRes.isError).toBeFalsy();
    } finally {
      if (tagId) {
        const delRes = await client.callTool({
          name: 'delete_tag',
          arguments: { id: tagId },
        });
        expect(delRes.isError).toBeFalsy();
      }
    }
  }, 30_000);

  it('uploads EXIF-stripped WebP, sanitized SVG, and animated WebP to live Ghost 6.x and verifies served bytes', async () => {
    const exifJpg = join(tempDir, `it-exif-${runId}.jpg`);
    await sharp({
      create: { width: 320, height: 240, channels: 3, background: { r: 30, g: 140, b: 210 } },
    })
      .withExif({ IFD0: { Artist: 'Secret Author', Make: 'SecretCam' } })
      .jpeg()
      .toFile(exifJpg);

    const svgFile = join(tempDir, `it-vector-${runId}.svg`);
    await writeFile(
      svgFile,
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><title>Secret AI Prompt</title><desc>Secret Author</desc><metadata><rdf:RDF>hidden</rdf:RDF></metadata><circle data-secret="1" cx="40" cy="40" r="30" fill="#2563eb"/></svg>',
      'utf8',
    );

    const animGif = join(tempDir, `it-anim-${runId}.gif`);
    const framePixels = Buffer.alloc(16 * 32 * 4);
    for (let i = 0; i < 16 * 16; i++) {
      framePixels[i * 4] = 240;
      framePixels[i * 4 + 3] = 255;
    }
    for (let i = 16 * 16; i < 16 * 32; i++) {
      framePixels[i * 4 + 2] = 240;
      framePixels[i * 4 + 3] = 255;
    }
    await sharp(framePixels, { raw: { width: 16, height: 32, channels: 4, pageHeight: 16 } })
      .gif({ delay: [100, 100] })
      .toFile(animGif);

    // 1. EXIF JPEG -> WebP with zero EXIF on live Ghost
    const jpgRes = await client.callTool({
      name: 'upload_image',
      arguments: { filePath: exifJpg },
    });
    expect(jpgRes.isError).toBeFalsy();
    const jpgOut = jpgRes.structuredContent as {
      url: string;
      mimeType: string;
      optimized: boolean;
      metadataStripped: boolean;
    };
    expect(jpgOut.mimeType).toBe('image/webp');
    expect(jpgOut.optimized).toBe(true);
    expect(jpgOut.metadataStripped).toBe(true);
    expect(jpgOut.url).toMatch(/^https?:\/\/.+\.webp$/i);

    const fetchedWebp = await fetch(jpgOut.url);
    expect(fetchedWebp.ok).toBe(true);
    const webpBuf = Buffer.from(await fetchedWebp.arrayBuffer());
    const webpMeta = await sharp(webpBuf).metadata();
    expect(webpMeta.format).toBe('webp');
    expect(webpMeta.exif).toBeUndefined();

    // 2. Sanitized SVG -> no title/desc/metadata/data-* on live Ghost
    const svgRes = await client.callTool({
      name: 'upload_image',
      arguments: { filePath: svgFile },
    });
    expect(svgRes.isError).toBeFalsy();
    const svgOut = svgRes.structuredContent as { url: string; metadataStripped: boolean };
    expect(svgOut.metadataStripped).toBe(true);

    const fetchedSvg = await fetch(svgOut.url);
    expect(fetchedSvg.ok).toBe(true);
    const svgBody = await fetchedSvg.text();
    expect(svgBody).not.toContain('Secret AI Prompt');
    expect(svgBody).not.toContain('Secret Author');
    expect(svgBody).not.toContain('data-secret');
    expect(svgBody).toContain('<circle');

    // 3. Animated GIF -> animated WebP accepted by live Ghost
    const animRes = await client.callTool({
      name: 'upload_image',
      arguments: { filePath: animGif },
    });
    expect(animRes.isError).toBeFalsy();
    const animOut = animRes.structuredContent as { url: string; mimeType: string; metadataStripped: boolean };
    expect(animOut.mimeType).toBe('image/webp');
    expect(animOut.metadataStripped).toBe(true);
  }, 45_000);
});
