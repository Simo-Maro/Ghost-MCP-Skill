# Ghost-MCP-Skill

A local-first, open-source toolkit for self-hosted **Ghost `6.x`** Sites combining:

1. **`ghost-cms-mcp`**: A lean, strictly local (`npx`, stdio) MCP server targeting Ghost Admin API `v6.0` (`Accept-Version: v6.0`), focused exclusively on content operations — **Sites, Posts, Pages, Tags, Feature Images & inline images, and Site Readiness Audits** — with deterministic lazy-loaded `sharp` WebP optimization, guaranteed metadata stripping across every non-ICO upload path, SVG active-content sanitization, hard rejection of Ghost-hosted video/audio, `custom_template` support, safety lock-down flags, MCP client `instructions` pointing to `ghost-writing`, and structured SEO/AdSense/prose guardrails (including `EM_DASH_OVERUSE`).
2. **`ghost-writing`**: A cross-agent Agent Skill compatible with **Antigravity, Claude Code, Codex, and OpenCode** that enforces a mandatory Site **Editorial Profile** (via a guided design-tree interview when missing), live primary-source research, human-sounding anti-AI-slop writing & transcreation guidelines, strict commercial-safe image copyright verification, external YouTube/SoundCloud Embeds, and Draft-first Google AdSense-compliant publishing.

## Requirements

- **Node.js `>= 20.9`** (development tests require Node `>= 20.19` or `>= 22.12`)
- A self-hosted **Ghost `6.x`** Site (tested against Ghost `6.77.0-alpine`)
- A Ghost **Custom Integration Admin API Key** (`Settings → Integrations → Add custom integration`, format `<24-hex-id>:<64-hex-secret>` — never the Content API Key)

## Quick Start: Install `ghost-cms-mcp`

Each MCP server process connects to **one Site** via `GHOST_URL` and `GHOST_ADMIN_API_KEY`. To manage multiple Sites safely, register a separate named MCP server per Site.

### Antigravity (`~/.gemini/antigravity/mcp_config.json`)

```json
{
  "mcpServers": {
    "ghost": {
      "command": "npx",
      "args": ["-y", "ghost-cms-mcp"],
      "env": {
        "GHOST_URL": "https://your-site.example",
        "GHOST_ADMIN_API_KEY": "000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
      }
    }
  }
}
```

### Claude Code (`~/.claude.json` or `.mcp.json`)

```json
{
  "mcpServers": {
    "ghost": {
      "command": "npx",
      "args": ["-y", "ghost-cms-mcp"],
      "env": {
        "GHOST_URL": "https://your-site.example",
        "GHOST_ADMIN_API_KEY": "000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
      }
    }
  }
}
```

### Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.ghost]
command = "npx"
args = ["-y", "ghost-cms-mcp"]

[mcp_servers.ghost.env]
GHOST_URL = "https://your-site.example"
GHOST_ADMIN_API_KEY = "000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
```

### OpenCode (`opencode.json`)

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "ghost": {
      "type": "local",
      "command": ["npx", "-y", "ghost-cms-mcp"],
      "environment": {
        "GHOST_URL": "https://your-site.example",
        "GHOST_ADMIN_API_KEY": "000000000000000000000000:0000000000000000000000000000000000000000000000000000000000000000"
      }
    }
  }
}
```

## Quick Start: Install the `ghost-writing` Skill

Install the cross-agent `ghost-writing` skill across Antigravity, Claude Code, Codex, or OpenCode using the Agent Skills CLI:

```bash
npx skills add Simo-Maro/Ghost-MCP-Skill --skill ghost-writing
```

### Required: Site Editorial Profile

`ghost-writing` stays 100% generic and requires a Site **Editorial Profile** before drafting or running any write tool. It resolves the profile in order:

1. `./ghost-profile.md` (this current folder, gitignored; takes precedence when both exist)
2. `~/.config/ghost-mcp/profiles/<site-hostname>.md` (global, keyed by the connected Site's hostname)

If neither file exists, `ghost-writing` pauses drafting and writes (read-only Site inspection remains allowed), runs a guided design-tree interview to align on your Site's niche, audience, language register, voice rules, em-dash policy, taxonomy, and Embed hosts, and then asks whether to save the profile **global** or in **this current folder**. Non-interactive/automated runs stop without writing and report that a profile is required.

`ghost-cms-mcp` also sends a concise MCP `instructions` hint during connection initialization advising clients to use the `ghost-writing` skill if installed (or suggest installing it).

## Safety Flags & Environment Variables

| Option | Effect |
| --- | --- |
| `--read-only` | Hides all mutating tools from `tools/list` (only the 8 read-only tools are registered). |
| `--draft-only` | Omits `delete_post`, `delete_page`, and `delete_tag`; restricts creates to `status: "draft"`; blocks updates targeting already `published` or `scheduled` Posts/Pages. |
| `--allow-insecure-http` | Explicitly allows `http://` for non-local LAN/Tailscale hosts (`http://localhost` and `http://127.0.0.1` are auto-allowed; remote hosts require `https://` by default). |
| `GHOST_UPLOAD_ROOT` | Optional directory jail restricting `upload_image` to local files inside that directory. |

## Scoped 18-Tool Surface

| Category | Tools | Highlights |
| --- | --- | --- |
| **Site & Readiness Audit (2)** | `get_site_info`, `audit_site_readiness` | Site orientation + compact SEO/AdSense Readiness Audit with toggleable (`checkLiveEndpoints`) short-timeout HTTP probes. |
| **Posts (5)** | `list_posts`, `get_post`, `create_post`, `update_post`, `delete_post` | Explicit pagination (never `limit=all`), `id` or `slug` lookup, `html`/`lexical`/`both`/`metadata_only` formats, safe metadata-only updates without `?source=html`, `updated_at` optimistic locking, `custom_template`, rejection of Ghost-hosted video/audio, and non-blocking `warnings[]` (including `EM_DASH_OVERUSE`). |
| **Pages (5)** | `list_pages`, `get_page`, `create_page`, `update_page`, `delete_page` | Symmetric Page CRUD plus `show_title_and_feature_image`, `custom_template`, and the same video/audio and prose/SEO guardrails. |
| **Tags (5)** | `list_tags`, `get_tag`, `create_tag`, `update_tag`, `delete_tag` | Public & `#internal` Tags, optional `includePostCount`, full Tag SEO/social/code-injection fields. |
| **Media (1)** | `upload_image` | Lazy-loaded `sharp` WebP conversion for static and animated rasters (`maxWidth: 1600`, `quality: 82`), auto `.avif` → `.webp` rescue, guaranteed metadata stripping (EXIF/XMP/IPTC/ICC/C2PA) on both `optimize: true` and `optimize: false` (reporting `metadataStripped`), SVG active-content rejection & metadata stripping, ICO passthrough (`purpose: "icon"`), and rejection of video/audio files with YouTube/SoundCloud Embed guidance. |

### Out of Scope by Design

Members, Newsletters, Invites, Tiers, Users, Offers, Roles, Webhooks, site-wide Settings writes, Ghost-hosted video/audio uploads, and Theme management are intentionally excluded.

## Google AdSense Readiness Guide

Run `audit_site_readiness` on your connected Site (pass `checkLiveEndpoints: false` for local Docker or staging Sites) to check:

- **HTTPS** on the public Site URL
- **Privacy Policy Page** containing mandatory third-party/Google cookie disclosures and opt-out/partner links (`google.com/settings/ads`, `aboutads.info/choices/`, `google.com/policies/privacy/partners/`)
- **About & Contact Pages** and **Author E-E-A-T profiles** (bio + profile image, inspected via Post `include=authors`)
- **Duplicate `meta_title` / `meta_description`** and **thin 1-post public Tags**
- **Live crawler files**: `/robots.txt` (ensuring `Googlebot` and `Mediapartners-Google` are allowed), `/sitemap.xml`, and `/ads.txt`

## Development & Manual Release Checklist

```bash
npm install
npm run typecheck
npm run lint
npm run build
npm test
npm pack --dry-run
```

Before manually publishing a new version to npm (`npm publish`):
1. Confirm `npm run prepublishOnly` passes cleanly on Node 20 and 22.
2. Confirm `npm pack --dry-run` contains **only** `dist/`, `README.md`, `LICENSE`, and `package.json`.
3. Tag the release and run `npm publish --access public`.

## Contributing (Issues Only)

Public contributions to this repository are **GitHub Issues only** — we do **not** accept public Pull Requests. See [CONTRIBUTING.md](CONTRIBUTING.md) for bug report and feature request guidelines, and [SECURITY.md](SECURITY.md) for security disclosures.

## License

MIT — see [LICENSE](LICENSE).
