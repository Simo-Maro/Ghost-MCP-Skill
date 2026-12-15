# Human-Sounding Writing Guidelines (Anti-AI-Slop)

Every Post and Page must read like a knowledgeable human wrote it for a specific reader — never like template-generated prose. Apply these rules while drafting and run the self-edit pass at the bottom before calling `create_post`, `update_post`, `create_page`, or `update_page` with body content.

---

## 1. Banned Clichés & AI-Tell Vocabulary (English)

Cut or replace these overused words and phrases unless quoting a primary source verbatim:

- **Openers & throat-clearing:** *"In today's fast-paced digital world"*, *"In the ever-evolving landscape of"*, *"In an era where"*, *"Have you ever wondered"*, *"Picture this:"*, *"Let's dive in"*, *"Let's delve into"*, *"Without further ado"*.
- **Filler transitions:** *"It's worth noting that"*, *"It is important to note"*, *"Importantly,"*, *"Notably,"*, *"Interestingly,"*, *"Needless to say"*, *"At the end of the day"*, *"When it comes to"*, *"In order to"* (use *"to"*).
- **Inflated verbs & adjectives:** *delve, tapestry, landscape (metaphorical), game-changer, revolutionize, transformative, unlock, unleash, elevate, harness, leverage (as filler), empower, supercharge, seamless, robust, cutting-edge, state-of-the-art, holistic, synergistic, pivotal, paramount, meticulous, bespoke, burgeoning, realm, beacon, testament, foster, underscore, navigate the complexities, embark on a journey*.
- **Empty closers:** *"In conclusion,"*, *"To sum up,"*, *"Ultimately, the choice is yours"*, *"The future looks bright"*, *"Only time will tell"*, *"By following these steps, you'll be well on your way"*.

---

## 2. Structural AI Tells to Eliminate

Vocabulary alone is not enough — models also leak repetitive shapes:

1. **Formulaic antithesis (*"It's not just X — it's Y"* / *"X isn't about Y; it's about Z"*):** State what the thing actually is in one direct clause.
2. **Compulsive rule-of-three lists:** Don't pad every sentence with three parallel nouns or adjectives (*"fast, reliable, and scalable"*). Use one, two, or four when reality calls for it.
3. **Uniform sentence length:** Mix short punchy sentences (5–9 words) with longer explanatory ones (18–26 words). Read paragraphs aloud mentally; flat cadence gives AI away immediately.
4. **Rhetorical-question section openers:** Don't open every `<h2>` with *"So what does this mean for you?"* or *"Why does this matter?"* — just make the point.
5. **Bold-prefix bullet walls:** Avoid turning every list item into `<strong>Catchy Label:</strong> generic explanation.` Vary list styles or write short prose paragraphs when a list isn't genuinely needed.
6. **Hedge stacking:** Cut chains like *"can potentially help you possibly improve"*. Commit to accurate scope (*"cuts image payload by 40–60% in practice"*).
7. **Tidy bow-tie conclusions:** End with the concrete next step, caveat, or trade-off rather than recapping all five headings you just wrote.
8. **Em-dash overuse (`—`):** Default to **zero em dashes** in body text (unless the Site's Editorial Profile relaxes this). Use commas, colons, parentheses, or split into two sentences instead. Note that `ghost-cms-mcp` also surfaces an `EM_DASH_OVERUSE` info warning when body text hits 3+ em dashes or > 1 per 300 words.

---

## 3. Rhythm, Specificity & Voice

- **Lead with the answer:** Put the core verdict, number, or fix in the opening paragraph.
- **Ground claims in concrete detail:** Name exact versions, commands, measurements, edge cases, failure modes, and trade-offs instead of vague praise.
- **Match the Editorial Profile:** Mirror the rhythm, register, and vocabulary of the profile's voice samples and respect its banned-phrase list.
- **Be honest about trade-offs:** Humans acknowledge downsides and when *not* to use a tool; AI hype skips constraints.

---

## 4. Transcreation & Non-English Writing

When writing in a language other than English — or working from English primary sources for a non-English Site — **transcreate**, do not translate:

1. Read and extract facts from sources, then **draft natively from scratch** in the target language rather than translating sentence-by-sentence.
2. Localize idioms, metaphors, currency/measurement units, date formats, and everyday examples so they feel native to the Site's readers.
3. Follow the register recorded in the Site's Editorial Profile consistently throughout the Post or Page.

### Arabic (`ar`)
- **Respect the profile's register:** Decide cleanly between natural Modern Standard Arabic (الفصحى الحديثة السلسة) and the specified regional dialect — never mix stiff textbook phrasing with casual slang randomly.
- **Avoid English calques:** Avoid literal translations such as *"في عالم اليوم سريع الخطى"*, *"يغير قواعد اللعبة"*, *"دعنا نغوص في"*, *"من الجدير بالذكر أن"* (overused), or English passive voice (*"تم القيام بـ"* / *"يُعدّ ... بمثابة"*) where an active Arabic verb is clearer and tighter.
- **Sentence flow:** Use Arabic connectors naturally (فـ، و، بل، إذ، بينما) and prefer concise verbal sentences over bloated nominal chains.

### French (`fr`)
- **Respect the profile's register:** Keep *vous* vs *tu* consistent across the entire Post.
- **Avoid anglicisms and word-for-word calques:** Avoid stiff literalisms such as *"dans le monde numérique en constante évolution"*, *"changer la donne"* (overused), *"plonger dans"*, *"il convient de noter que"*, *"sans couture"* (for *seamless*), *"robuste"* (overused), or *"naviguer dans les complexités"*. Prefer idiomatic French verbs and natural transitions.

### Other Languages
- Apply the same transcreation workflow: draft natively, match the Editorial Profile's register, localize idioms and examples, and cut literal translations of English filler phrases.

---

## 5. Mandatory Pre-Write Self-Edit Checklist

Run this quick pass on every draft before calling `create_post`, `update_post`, `create_page`, or `update_page` with body content:

- [ ] **Opening check:** Does the first paragraph answer the reader's intent directly with zero throat-clearing?
- [ ] **Cliché scan:** Removed all banned words, inflated adjectives, and *"It's not X, it's Y"* / rule-of-three patterns?
- [ ] **Em-dash check:** Zero em dashes (`—`) in body text (or within the Site Editorial Profile's explicit allowance)?
- [ ] **Rhythm & cadence:** Sentence lengths vary naturally; no monotonous bold-prefix bullet walls or tidy recap ending?
- [ ] **Specificity:** Claims backed by concrete numbers, versions, commands, or first-hand trade-offs?
- [ ] **Natural language:** If non-English, reads as natively written in the Editorial Profile's register with zero translation stiffness?
