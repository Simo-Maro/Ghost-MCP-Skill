# Editorial Profile Guided Interview

Use this methodology whenever no **Editorial Profile** exists for the connected Site, or when an existing profile is missing sections required by `profile_version: 2` (run a targeted top-up covering only the missing branches).

## Core Method: Design Tree in Frontier Rounds

Interview the user relentlessly until you reach a comprehensive, confirmed shared understanding of the Site. Map the profile as a **design tree**: every decision branches into the decisions that hang off it.

Work the tree in **rounds**:
- The **frontier** is every decision whose prerequisites are already settled — the questions you can ask *now* without guessing at answers you haven't heard yet.
- Ask the whole frontier in one round: number each question (`Q1`, `Q2`, …) and give your recommended answer.
- Word each question so **"yes"** accepts your recommended answer.
- Wait for the user's answers before the next round.
- Each round reshapes the tree: settled decisions push the frontier outward and unblock dependent questions. Never ask a question whose answer depends on another question still open in the same round.

### Round Format

```markdown
❓ **Q1** - **<question title>**: <question body, may be multiple paragraphs or multiple choices>

➡️ <your recommended answer>

---

❓ **Q2** - **<question title>**: <question body, may be multiple paragraphs or multiple choices>

➡️ <your recommended answer>
```

## Gather Facts Yourself First

Finding **facts** is your job, never the user's. Before asking Round 1, inspect the Site yourself using read-only tools:

- Call `get_site_info` (title, description, URL, hostname).
- Call `list_tags` (`includePostCount: true`) to see existing public and `#internal` Tags.
- Call `list_posts` (`limit: 15`, `order: "published_at desc"`) and `list_pages` (`limit: 15`) to infer existing topics, language, tone, slug patterns, `custom_template` usage, and whether About / Contact / Privacy Policy Pages already exist.
- Check local files if relevant (for example `.gitignore` in the current folder).

If your environment supports dispatching read-only sub-agents, you may delegate fact lookup to a fresh sub-agent; otherwise run the read-only tool calls directly yourself. Never ask the user for any fact you can read from the Site or current folder. The **decisions** are the user's: put each to them and wait.

## Design Tree Branches

Cover every branch below (skip or pre-fill recommendations using the facts you observed from the Site):

1. **Site Identity & Purpose**: Site title, URL, primary mission, and what makes it distinct from generic sites in its space.
2. **Niche, Content Pillars & Boundaries**: 3–5 core content pillars and explicit out-of-scope topics.
3. **Target Audience**: Who reads the Site, their experience level, goals, and pain points.
4. **Language, Locale & Register**: Primary language/locale; for non-English or multilingual Sites, register rules (e.g., Modern Standard Arabic vs regional dialect, formal vs conversational French) and transcreation preferences.
5. **Editorial Voice & Anti-Cliché Rules**: Desired tone, formatting habits, specific phrases/words to avoid, and 1–2 short writing samples (from existing Posts or supplied by the user) that anchor the voice.
6. **Em-Dash Policy**: Default is zero em dashes (`—`) in body text; confirm whether to keep the default or allow occasional use.
7. **Authorship & E-E-A-T Identity**: Who publishes/writes, first-hand perspective, credentials/experience to reflect, and standard disclosures (such as affiliate or testing environment notes).
8. **Monetization & Google AdSense Posture**: AdSense approval/compliance goals, restricted topic boundaries, and review workflow (Draft-first by default).
9. **Ghost Taxonomy, Slugs & Theme Conventions**: Canonical public Tags to reuse, `#internal` Tags, slug convention (lowercase ASCII kebab-case by default), and any theme `custom_template` values.
10. **Embed Hosts & Channels**: Default video/audio Embed hosts are YouTube (`youtube-nocookie.com`) and SoundCloud; record the Site's YouTube channel / SoundCloud account (if any) and whether additional Embed hosts (e.g., Vimeo, Spotify) are allowed.
11. **Image Sourcing Preferences**: Preferred visual style for Feature Images and inline visuals, preferred free-license stock sources (e.g., Unsplash, Pexels, Pixabay, original diagrams), and attribution conventions.

## Closing the Interview & Saving the Profile

The interview is done only when the frontier is empty — every branch visited, every fact looked up, nothing left silently assumed. Do **not** save or act on the original task until the user confirms you have reached a shared understanding.

Once confirmed, execute this exact save sequence:

1. **Present the complete drafted Editorial Profile** filled into the structure from `references/editorial-profile-template.md` (`profile_version: 2`, today's `last_reviewed` date) for final sign-off.
2. **Ask where to save the profile**, presenting exactly two options:
   - **Global:** `~/.config/ghost-mcp/profiles/<site-hostname>.md` (available from any folder whenever working on this Site).
   - **This current folder:** `./ghost-profile.md` (scoped to this current folder; overrides the global file if both exist).
3. **Create any missing parent directories** (for example `~/.config/ghost-mcp/profiles/`).
4. **Overwrite safety:** If a file already exists at the chosen path, show the differences and ask for explicit confirmation before overwriting.
5. **Git hygiene hint:** If the user chooses **this current folder** inside a git repository where `ghost-profile.md` is not ignored by `.gitignore`, mention once that they may want to add `ghost-profile.md` to `.gitignore` so personal editorial notes stay untracked.
6. Save the file, confirm the saved path, and proceed with the user's original request.
