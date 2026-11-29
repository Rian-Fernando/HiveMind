# Changelog

All notable changes to HiveMind are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/), and the project aims to follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed
- Long pitches broke the layout. A single unbroken token — a pasted URL, a
  keyboard mash — widened the whole page, by 1356px on desktop and 1718px
  on mobile in testing, because grid and flex tracks size to their
  min-content and nothing was allowed to shrink below it. `min-w-0` on the
  tracks plus wrapping on every piece of user- and AI-authored text brings
  all five routes to zero horizontal overflow at both 1280px and 390px.
  Note that `break-words` alone was not enough: it wraps text visually but
  does not lower an element's min-content width, so the track stayed wide.
- The presenter header could not fit a phone; it now wraps and scales down
  rather than pushing the room code off-screen.

### Changed
- Groq is now the primary AI provider, with Gemini behind it. Google's free
  tier has been serving sustained 503 "high demand", so Gemini was burning
  its whole timeout on every request before failing over; Groq answers the
  same prompt in about four seconds. Gemini stays as the fallback because
  Groq's free tier is capped at 8k tokens per minute, which concurrent rooms
  can reach. Both paths were exercised: with a deliberately invalid Groq key
  the request falls through to Gemini as designed.

### Added
- Idea titles are capped in the prompt at 1-3 words and 28 characters, with
  worked examples, so they read as product names rather than sentences. The
  cap lives in the prompt rather than the response schema because Groq has
  no structured-output schema, and the prompt is the only lever that reaches
  both providers. Measured across 12 generated titles: longest 12
  characters, none over the cap, against a 32-character title before.
- Pitches over 280 characters are clamped in the live feed behind a Show
  more toggle, so one long entry can no longer bury the rest. The clamp and
  the toggle share a single threshold — clamping without offering the
  toggle would hide a pitch with no way to read it.
- The character counter now turns amber near the 600-character limit and
  red at it, instead of giving no feedback until typing silently stops.

- `/api/health` — a liveness probe that does a real read against Postgres,
  plus a scheduled workflow that hits it every half hour, opens an issue
  when it fails and closes it on recovery. The probe touching the database
  also keeps Supabase from treating the free project as idle, which is what
  caused the original outage. It does not call the AI providers, so it
  spends no free-tier quota.

### Fixed
- Neither AI call had a timeout. With Gemini's free tier returning 503
  under load, a request hung until Vercel's 60s cap killed it and the
  fallback barely got a turn — generation took over two minutes and
  returned nothing. Both providers now have explicit budgets (22s and 25s)
  that fail over fast and fit inside the platform ceiling; a real run now
  completes in about 27 seconds including the failover.

### Security
- Upgraded to Next 16, taking the audit to zero. Next 15.5.29 cleared a
  critical image-optimization RCE and four other advisories; the last two
  reached the postcss 8.4.31 that Next 15 pins internally, which Next 16
  replaces with 8.5.23. No code changes were needed for the major.

---

Earlier maintenance pass after an idle period.

### Fixed
- Groq fallback was dead: `llama-3.3-70b-versatile` has been decommissioned,
  so every fallback attempt returned "model does not exist". Switched to
  `openai/gpt-oss-120b`, verified to hold the `Anonymous #n` labels the
  privacy masking depends on. Gemini needed no change — the
  `gemini-flash-latest` alias has carried the app from 2.5-flash to
  3.8-flash on its own.

### Security
- Patched a critical Next.js advisory (unauthenticated RCE) plus high
  advisories in nanoid, sharp and source-map-js, all semver-safe. The RCE
  surface did not apply here — it needs the image optimizer, and this app
  uses no `next/image` — but the patch is free. Two advisories remain,
  both reaching postcss bundled inside Next and both requiring
  attacker-supplied CSS, which this app never parses.
- Enabled Dependabot vulnerability alerts on the repository.

### Changed
- Documented, at the point of submission and in the privacy docs, that
  pitches are sent to a third-party AI service — and that Google's unpaid
  Gemini tier may use submitted content to train its models and may have
  human reviewers read it. Noted that serving EEA/Switzerland/UK users
  requires Google's paid tier.
- Dependency refresh within semver: React 19.3, three.js stack, Supabase
  client.

## [1.0.0] — 2026-07-30

First tagged release. HiveMind is a group-ideation tool for hackathons: everyone
pitches one idea privately, AI fuses one element from every pitch into four new
ideas, and the team votes and gets a build plan.

### Rooms & pitching
- Host creates a room in one step — event name, group size (2–50), and an
  optional pitch countdown. No account, no sign-up, for anyone.
- Invites by shareable link, client-side QR code, or a readable six-letter code
  drawn from an alphabet with no ambiguous characters.
- One idea per person, submitted without seeing anyone else's first.
- Live pitch feed with 🔥💡😂 reactions, updating in real time as pitches land.
- Optional countdown (5–60 min) shown on every screen; fusion fires
  automatically at zero with whoever submitted, or the host can force it early.

### Privacy
- Two independent per-participant toggles: hide your name, hide your idea text,
  or both.
- Hidden pitches still shape every generated idea. Credits show the real name,
  "Anonymous", a "secret ingredient", or nothing at all, matching what that
  person chose.
- Enforced server-side: the `ideas` table has no browser read access, every read
  passes through a masking route, the AI receives placeholder labels instead of
  hidden participants' names, and results are masked before they are stored.

### AI
- Idea fusion that extracts the most distinctive element of each pitch — a
  mechanic, an audience, a technology, a constraint — and combines them into
  four hackathon-scoped concepts. One call per room, not per participant.
- Build plans generated on demand per idea: MVP features, a stack with
  reasoning, a role for each teammate, stretch goals and a first-hour checklist.
  Cached room-wide, so only the first click pays for it.
- Google Gemini primary with automatic Groq (Llama 3.3 70B) fallback, both on
  free tiers. Gemini uses constrained decoding so malformed JSON can't burn the
  primary provider.

### Results
- Live voting round: one changeable vote per device, real-time tallies, and the
  leading idea crowned as opinion moves.
- Build plans open in a modal, so opening one never reflows the results grid.
- Markdown export — copy or download — including votes and build plans.
- Confetti and a staggered reveal when results land.
- Presenter view at `/room/CODE/present` for projectors: a large QR code and a
  live submission counter, then oversized result cards with live tallies.

### Site
- Scroll-driven 3D landing page (three.js / React Three Fiber) staging the
  product story in four acts — scattered motes, the honeycomb forming, fusion
  igniting, four ideas crystallizing — with bloom, fog and pointer parallax.
- Guided demo at `/demo`: an eight-step walkthrough of a full session on sample
  data, covering all four privacy combinations. No database writes, no AI calls.
- Brand identity applied throughout: hex-spark mark, honey-on-ink palette,
  favicons, PWA manifest.

### Discoverability
- `sitemap.xml`, `robots.txt`, canonical URLs, and a permanent redirect from the
  raw `*.vercel.app` host so nothing is indexed twice.
- `/llms.txt` following the llms.txt convention, advertised in `<head>`.
- Fourteen AI crawlers allowed by name, so answer engines can read and cite the
  app rather than skipping it.
- `SoftwareApplication`, `FAQPage` and `HowTo` structured data.

### Engineering
- All writes flow through Next.js API routes using the Supabase service-role
  key; the browser's anon key can only read the `rooms` table.
- Host identity is a one-time key held only in the host's browser and stored
  only as a SHA-256 hash.
- Race-safe generation: a conditional `open → generating` status update
  guarantees exactly one AI run when every client notices a full room at once,
  and a stale claim expires after two minutes.
- 3D is loaded dynamically, gated on a WebGL capability check, reduced on
  low-power devices, paused when the tab is hidden, and frozen to a still frame
  under `prefers-reduced-motion`.
- CI on every push: typecheck, production build, and a check that the public
  discovery routes were generated.

[1.0.0]: https://github.com/Rian-Fernando/HiveMind/releases/tag/v1.0.0
