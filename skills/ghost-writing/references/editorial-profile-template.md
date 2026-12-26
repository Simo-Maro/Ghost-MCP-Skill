# Editorial Profile Template (`profile_version: 2`)

Save a Site's **Editorial Profile** to either:
- `./ghost-profile.md` (this current folder; takes precedence if both exist), or
- `~/.config/ghost-mcp/profiles/<site-hostname>.md` (global per Site hostname, e.g. `example.com.md`).

To create a new profile — or to top up an older profile missing `profile_version: 2` sections — follow the guided design-tree interview in `references/profile-interview.md`. Do **not** save without the user's confirmation and explicit choice of save location.

---

## Template (`ghost-profile.md`)

```markdown
---
profile_version: 2
last_reviewed: YYYY-MM-DD
---

# Editorial Profile: <Site Title>

- **Site URL**: https://example.com
- **Primary Language & Locale**: English (en-US)
- **Monetization & Review Posture**: Google AdSense compliant (human-reviewed Draft-first workflow)

## Niche & Content Pillars
- **Core pillars**: [e.g., Self-hosted DevOps, Linux Guides, Web Performance]
- **Out of scope**: [Topics explicitly excluded]

## Target Audience
- **Who they are**: [e.g., Independent developers and small-site operators]
- **Assumed knowledge**: [e.g., Intermediate technical literacy]
- **Reader goals**: [e.g., Practical setups they can deploy in under an hour]

## Language Register & Translation Rules
- **Register**: [e.g., Conversational-professional; for Arabic specify MSA vs dialect; for French specify tutoiement/vouvoiement]
- **Transcreation rules**: [e.g., Draft natively, localize idioms/units/examples, never translate English phrasing word-for-word]
- **Terminology preferences**: [Domain terms to keep in English vs localize]

## Editorial Voice & Style Rules
- **Tone**: [e.g., Direct, evidence-backed, practical, zero fluff]
- **Formatting preferences**: [e.g., Short paragraphs, concrete tables, real commands/examples]
- **Phrases & patterns to avoid**: [Site-specific banned words/clichés in addition to human-writing.md]
- **Em-dash policy**: None in body text (default; use commas, colons, parentheses, or full stops)
- **Voice sample(s)**:
  > [Paste 1–2 short representative paragraphs showing the exact rhythm and tone of this Site.]

## Authorship & E-E-A-T Identity
- **Author / Brand perspective**: [e.g., Written from first-hand engineering experience]
- **Standard disclosures**: [e.g., Affiliate or testing environment note if applicable]

## Ghost Taxonomy & Theme Conventions
- **Preferred public Tags**: [List canonical public Tags to reuse]
- **Internal Tags**: [e.g., #pillar, #needs-review]
- **Slug convention**: [e.g., Lowercase ASCII/English kebab-case (default), or localized slugs]
- **Custom templates (`custom_template`)**: [e.g., null (default), or custom-guide (without `.hbs`)]

## Media & Embed Policy
- **Allowed Embed hosts**: YouTube (`youtube-nocookie.com`), SoundCloud (plus any approved extras, e.g., Vimeo, Spotify)
- **Site channels**: [Optional YouTube channel URL / SoundCloud profile URL]
- **Image sourcing preferences**: [e.g., Original diagrams, user-provided screenshots, Unsplash/Pexels with commercial-safe license verified]
```
