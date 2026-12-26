---
status: accepted
---

# Strip metadata on every upload path and reject Ghost-hosted video/audio

Every non-ICO image uploaded through `ghost-cms-mcp`'s `upload_image` tool is re-encoded through `sharp` or sanitized (SVG) so all embedded metadata (EXIF, XMP, IPTC, ICC, C2PA/JUMBF) is stripped, and both `upload_image` and content write tools (`create_post`, `update_post`, `create_page`, `update_page`) reject self-hosted video and audio in favor of external Embeds (YouTube, SoundCloud). This partially supersedes [ADR-0002](./0002-mcp-owned-image-optimization-pipeline.md) on SVG/animated passthroughs and `optimize: false`.

## Considered Options

- **Keep raw passthrough on `optimize: false`, SVG, and animated GIF/WebP (ADR-0002 baseline)**: Rejected. Leaving raw bytes untouched leaks EXIF/XMP/IPTC/C2PA metadata on three paths, exposes Sites to stored XSS via `<script>` / `on*=` attributes in SVGs, and skips major payload savings on animated GIFs.
- **Implement a custom in-house binary metadata stripper as a no-`sharp` fallback**: Rejected. Maintaining custom chunk/segment parsers for JPEG, PNG, GIF, and WebP carries a high risk of subtle parsing bugs or missed metadata blocks compared to re-encoding through `sharp`/libvips.
- **Reject ICO files outright**: Rejected. `sharp`/libvips cannot decode ICO, so rejecting ICO would break Ghost favicon uploads (`purpose: "icon"`). Keeping ICO as the sole documented passthrough—and reporting `metadataStripped: false` explicitly in `upload_image`'s structured output—preserves favicon support honestly without hiding the exception.
- **Warn instead of rejecting Ghost-hosted video/audio**: Rejected. Direct video and audio files severely degrade page speed and server bandwidth on self-hosted Ghost Sites; hard rejection on `upload_image` and body writes (while exempting metadata-only updates so legacy posts remain editable) enforces external Embeds consistently.

## Consequences

- `optimize: true` (default) converts both static rasters and multi-frame animated GIF/WebP to WebP with all metadata stripped.
- `optimize: false` preserves original Ghost-compatible format (JPEG, PNG, WebP, GIF) and dimensions while still re-encoding via `sharp` to strip metadata; if `sharp` fails to load, `upload_image` fails with an actionable error and uploads nothing (the MCP server itself still cold-starts without loading `sharp`).
- SVGs are parsed with a strict XML allowlist sanitizer and re-serialized from the validated AST without loading `sharp`: it rejects `<!DOCTYPE>`/`<!ENTITY>`/`<![CDATA[`, `<script>` (including namespaced prefixes), `<style>`, `<foreignObject>`, SMIL animation elements, `<image>`/`<a>`, `on*=` event attributes, non-fragment `href`/`xlink:href` or `url(...)` references (blocking `javascript:`, `data:`, external, and relative URLs), and strips comments, `<?xml-stylesheet?>`, `<metadata>`, `<title>`, `<desc>`, `data-*`, and editor namespaces (Inkscape, Sodipodi, Illustrator, RDF).
- `upload_image` exposes `metadataStripped: boolean` in its output schema (`true` for every raster and SVG; `false` only for `ico_passthrough`).
- Video and audio files passed to `upload_image`, as well as `<video>`, `<audio>`, `kg-video-card`, `kg-audio-card`, `/content/media/` URLs, video/audio file links, and Lexical `video`/`audio` nodes sent in `create_*`/`update_*`, are rejected with guidance to use YouTube or SoundCloud Embeds.
