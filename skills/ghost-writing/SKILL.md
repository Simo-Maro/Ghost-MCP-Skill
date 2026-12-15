---
name: ghost-writing
description: Research, write, optimize, and publish human-sounding, SEO-ready, Google AdSense-compliant Posts and Pages on a self-hosted Ghost 6.x Site using ghost-cms-mcp. Use when drafting or updating Ghost Posts or Pages, auditing a Site for AdSense readiness, preparing Feature Images or Embeds, or creating a Site Editorial Profile.
license: MIT
metadata:
  author: Simo-Maro
  version: "0.2.0"
---

# Ghost Writing Skill

Write accurate, original, natural-sounding, SEO-ready, and Google AdSense-compliant Posts and Pages for a self-hosted Ghost `6.x` Site using the connected `ghost-cms-mcp` tools.

> Use the canonical MCP tool names below regardless of any client-specific tool prefix (for example, `mcp__ghost__create_post` or `create_post`).

## 1. Mandatory Editorial Profile Gate (Always First)

Before drafting, editing, uploading images, or taking any write action on the Site:

1. Call `get_site_info` to confirm the connected Site's title, description, URL, and hostname.
2. Resolve the Site's **Editorial Profile** in strict precedence order:
   - First check `./ghost-profile.md` in the current folder (takes priority when both exist).
   - Next check `~/.config/ghost-mcp/profiles/<site-hostname>.md` (using the hostname from `get_site_info.url`, e.g., `example.com.md`).
3. **If an Editorial Profile exists**:
   - Read it completely before doing anything else and follow every preference it defines (niche, voice, language register, banned phrasing, em-dash policy, preferred Embed hosts, taxonomy, slug convention, and `custom_template`).
   - If the profile has no `profile_version`, has a `profile_version` older than `2`, or is missing required sections from [references/editorial-profile-template.md](references/editorial-profile-template.md), run a short targeted top-up interview using [references/profile-interview.md](references/profile-interview.md) covering **only** the missing sections, then update the saved profile after user approval.
4. **If no Editorial Profile exists (hard gate)**:
   - **Allowed (read-only only):** `get_site_info`, `list_tags`, `list_posts`, `list_pages`, `get_post`, `get_page`, `get_tag`, and `audit_site_readiness` so you can gather facts about the Site without asking the user to look them up.
   - **Blocked:** Do **not** draft a Post or Page, and do **not** call any mutating tool (`create_*`, `update_*`, `delete_*`, `upload_image`) until an Editorial Profile is created, confirmed, and saved.
   - **Interactive sessions:** Pause the original request and run the design-tree interview in [references/profile-interview.md](references/profile-interview.md) until you and the user confirm a shared understanding. Then ask whether to save the profile **global** (`~/.config/ghost-mcp/profiles/<site-hostname>.md`) or **this current folder** (`./ghost-profile.md`), save it using [references/editorial-profile-template.md](references/editorial-profile-template.md), and resume the original request.
   - **Non-interactive / automated sessions** (scheduled runs or explicit automated-publish requests): Stop immediately with zero writes and report that an Editorial Profile must be created first.
5. After the Editorial Profile is loaded, call `list_tags` (`includePostCount: true`) and `list_posts` (`limit: 15`, `order: "published_at desc"`) as needed to orient to existing taxonomy and internal link targets.

## 2. Live Primary-Source Research (No Guessing)

Every factual claim, statistic, version number, release date, pricing detail, or policy statement must be verified against current primary sources (official documentation, standards bodies, vendor changelogs, or peer-reviewed/first-party data):

- Use whatever live web search and page-fetching capabilities your environment provides.
- **If live web search is disabled, offline, or restricted to a stale cache**: stop and inform the user before inventing facts. Either ask the user to supply primary sources/notes or proceed strictly with verified facts from the user's input and clearly mark any unverified sections as needing human verification before publishing.
- Synthesize original value: add structure, concrete examples, comparisons, edge cases, and clear takeaways ("Who, How, Why" E-E-A-T). Never paraphrase a single competitor piece or publish thin summaries.

## 3. Human-Sounding Writing Craft & Ghost 6.x HTML Formatting

Follow [references/human-writing.md](references/human-writing.md) for prose quality and [references/ghost-html-formatting.md](references/ghost-html-formatting.md) when producing the `html` field for `create_post`, `update_post`, `create_page`, or `update_page`:

- Open directly and answer the reader's intent in the first two sentences. Cut clichés, filler, formulaic contrasts (*"It's not X, it's Y"*), rule-of-three lists, and neat summary closers.
- **Em-dash policy:** Default to **zero em dashes (`—`)** in body text (use commas, colons, parentheses, or full stops instead) unless the Site's Editorial Profile explicitly allows them.
- **Non-English & cross-language work:** Never translate literally. Draft natively or transcreate idiomatically in the Site's target language and register (for example Modern Standard Arabic vs regional dialect, natural French without calques), localizing idioms, units, and examples.
- **Mandatory self-edit pass:** Before calling `create_post`, `update_post`, `create_page`, or `update_page` with body text (`html` or `lexical`), run the self-edit checklist in [references/human-writing.md](references/human-writing.md) to strip AI tells, verify rhythm, and check em-dash usage.
- Start body headings at `<h2>` and nest cleanly (`<h2>` → `<h3>`). Never put `<h1>` inside body HTML (Ghost renders the title as `<h1>`).
- Wrap every inline image in `<figure><img src="..." width="..." height="..." alt="Descriptive alt text"><figcaption>...</figcaption></figure>` using the `width` and `height` returned by `upload_image` to prevent layout shift (CLS).
- Ghost emits `Article` JSON-LD automatically—never duplicate it. Only use `codeinjection_head` for valid supplementary JSON-LD (`FAQPage`, `HowTo`) that matches visible on-page content.
- When updating metadata only (SEO fields, Tags, `feature_image`, or `custom_template`), omit both `html` and `lexical` on `update_post` / `update_page` so the existing Lexical body stays untouched. Always pass the latest `updated_at` timestamp from `get_post` / `get_page`.

## 4. Media Hygiene, Copyright & Embeds

### Images (`upload_image`)
1. Every Feature Image and inline image must pass through `upload_image` with `optimize: true` (the default) so rasters (including `.avif` and animated GIF/WebP) are converted to compressed WebP (`maxWidth: 1600`, `quality: 82`) with all metadata (EXIF, XMP, IPTC, ICC, C2PA) stripped, and SVGs are sanitized against active content. Use `optimize: false` only when a Ghost-compatible format must be preserved verbatim (it still strips all metadata via `sharp`).
2. **Web-sourced images (strict AdSense copyright gate):**
   - Never hotlink third-party images and never upload an image that may be copyrighted or lacks a clear license safe for commercial Site use.
   - Verify the license directly on the source page **before** downloading:
     - **Allowed:** Public Domain, CC0, Unsplash / Pexels / Pixabay licenses, and CC BY / CC BY-SA (only with a visible attribution `<figcaption>` naming author, source, and license).
     - **Rejected:** All rights reserved, unknown or missing license, CC BY-NC (ad-monetized Sites are commercial), CC BY-ND (resizing/re-encoding counts as modification), "fair use" screenshots of third-party content, or any watermarked stock photo.
     - If the license cannot be verified on the source page, do **not** download or use the image.
   - Download approved web images locally (inside `GHOST_UPLOAD_ROOT` if set, otherwise a temporary folder), then upload via `upload_image` with `optimize: true` and a descriptive lowercase kebab-case `filename`.
3. **User-provided images:** Assume the user holds the rights to local images they hand you. If a provided image looks clearly third-party (stock watermark, news wire photo, third-party brand logo), ask once to confirm rights before uploading.
4. Prefer a 16:9 landscape aspect ratio at ≥ 1200px wide (e.g., `1200×675` or `1600×900`) for Feature Images. Always write concise `feature_image_alt` (≤ 191 chars) and descriptive `alt` text plus `width`/`height` on every inline `<img>`.

### Video & Audio (External Embeds Only)
- **Never** upload video or audio files to Ghost and **never** insert `<video>`, `<audio>`, `kg-video-card`, `kg-audio-card`, `/content/media/` URLs, or direct `.mp4`/`.mp3`/`.wav` links (`ghost-cms-mcp` rejects them).
- Recommend uploading videos to **YouTube** and audio/recordings to **SoundCloud** (or another Embed host listed in the Site's Editorial Profile), then insert only the external **Embed** link using the `<figure class="kg-card kg-embed-card">` templates in [references/ghost-html-formatting.md](references/ghost-html-formatting.md).

## 5. SEO, Taxonomy & Google AdSense Compliance

Consult [references/seo-and-adsense-checklist.md](references/seo-and-adsense-checklist.md) before saving or publishing:

- Complete `meta_title` (50–60 chars recommended, ≤ 300 hard cap), `meta_description` (120–160 chars recommended, ≤ 500 hard cap), `custom_excerpt` (≤ 300 chars), lowercase ASCII kebab-case `slug`, and `feature_image_alt` (≤ 191 chars). For non-Latin languages, use concise lowercase ASCII/English kebab-case slugs unless the Editorial Profile specifies otherwise.
- Reuse existing public Tags from `list_tags` whenever possible. Avoid creating single-post public Tags (thin tag archive pages); use `#internal` Tags for private organization.
- Add 2–4 contextual internal links to relevant published Posts or Pages using **only** real URLs returned by `list_posts` or `list_pages`—never guess or fabricate internal Site paths.
- Respect Google AdSense publisher policies: original human-reviewed value, zero placeholder text (`TODO`, `TBD`, `lorem ipsum`), accurate disclosures, and no prohibited content categories.
- When checking Site-wide AdSense readiness, run `audit_site_readiness` (pass `checkLiveEndpoints: false` for local/staging Sites) and fix all `blocker` findings before `warning` findings.

## 6. Draft-First Publishing Workflow

- **Interactive sessions (default):** Always create new Posts and Pages with `status: "draft"`. After `create_post` / `create_page` / `update_post` / `update_page`, inspect returned `warnings[]` (including `EM_DASH_OVERUSE`) and fix actionable items. Then present a concise review summary to the user:
  - Title, slug, status (`draft`), Tags, and `custom_template` (if set)
  - SEO `meta_title`, `meta_description`, Feature Image + `alt`, and any Embeds
  - Verified primary sources used
  - Remaining `warnings[]` (if any) and confirmation before changing status to `published` or `scheduled`
- **Explicit automated publishing:** Only pass `status: "published"` or `status: "scheduled"` directly when an Editorial Profile already exists, the user explicitly requests automated live publishing, **and** all factual, metadata, copyright, and placeholder checks pass with zero blockers.
