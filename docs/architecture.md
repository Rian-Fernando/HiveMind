# Architecture

HiveMind is a single Next.js 16 App Router application on Vercel, backed by
Supabase Postgres, with two interchangeable AI providers. There is no separate
backend service and no build step outside `next build`.

The design constraint that shapes everything: **participants can mark their name
and their idea private independently, and those choices must hold even against
someone reading the database or the network traffic.** That is why the browser
never talks to the data layer directly for anything sensitive.

## Request flow

```mermaid
flowchart LR
  subgraph Clients["Participants · phones and laptops"]
    H["Host"]
    P["Pitchers"]
  end

  subgraph App["Next.js 16 · Vercel"]
    R["/api/rooms<br/>/api/ideas<br/>/api/votes"]
    PR["/api/progress<br/>masks every row"]
    G["/api/generate<br/>/api/deepdive"]
  end

  subgraph Data["Supabase"]
    DB[("Postgres<br/>rooms · ideas · votes · reactions")]
    RT["Realtime<br/>rooms row only"]
  end

  subgraph AI["AI · free tiers"]
    GRQ["Groq · gpt-oss-120b<br/>primary"]
    GEM["Gemini<br/>fallback"]
  end

  H --> R
  P --> R
  R -->|service-role key| DB
  DB --> RT
  RT -->|"something changed"| Clients
  Clients -->|poll on signal| PR
  PR -->|masked view| Clients
  G -->|placeholder labels| GRQ
  GRQ -.->|rate limited or malformed| GEM
  GRQ --> G
  GEM --> G
  G -->|"masked results"| DB
```

## Trust boundaries

| Actor | Can read | Can write |
|---|---|---|
| Browser (anon key) | `rooms` only | nothing |
| API routes (service-role key) | everything | everything |
| AI provider | pitch text with placeholder labels | — |

Row Level Security is on for every table. `rooms` has a permissive `select`
policy for the anon role because it holds nothing sensitive: the host key is
stored only as a SHA-256 hash, and `results` are already privacy-masked before
they are written. `ideas`, `votes` and `reactions` have **no** select policy at
all, so the browser cannot read them under any circumstance.

## Why Realtime only watches `rooms`

Supabase Realtime broadcasts row payloads to subscribers. Publishing the `ideas`
table would hand every connected browser the raw pitch text, defeating the
privacy model. Instead only `rooms` is published, and every write that should
wake clients up (a pitch, a reaction, a vote, a cached build plan) also bumps
`rooms.updated_at`. Clients treat that as a content-free "something changed"
signal and refetch the masked view from `/api/progress`. A five-second poll
covers dropped websockets.

## Exactly-once generation

When the last pitch lands, every connected client notices at the same moment and
fires `/api/generate`. Only one of them may actually call the AI.

```mermaid
sequenceDiagram
  participant A as Client A
  participant B as Client B
  participant API as /api/generate
  participant DB as Postgres
  participant AI as Gemini → Groq

  A->>API: generate(code)
  B->>API: generate(code)
  API->>DB: UPDATE rooms SET status='generating'<br/>WHERE status='open'
  DB-->>API: 1 row (A wins)
  DB-->>API: 0 rows (B loses)
  API-->>B: {status: "generating"}
  API->>AI: one fusion call
  AI-->>API: four ideas
  API->>DB: mask credits, store, status='done'
  DB-->>B: realtime bump → refetch
```

The conditional update is the lock — Postgres decides the winner, so no
coordination or queue is needed. If the function crashes mid-generation the
`generating` claim goes stale after two minutes and the host can retry.

## AI layer

Both providers are called over plain REST, so there is no SDK to keep current.
Model identifiers are constants at the top of [`lib/ai.ts`](../lib/ai.ts).

- **Groq** leads, using `response_format: json_object`. It answers in a few
  seconds and is the provider actually carrying traffic.
- **Gemini** sits behind it, using `responseSchema` constrained decoding, which
  guarantees structurally valid JSON. It was the primary until Google's free
  tier began serving sustained 503 "high demand" — which burnt the full timeout
  on every request before failing over. It is still worth keeping, because
  Groq's free tier is capped at 8k tokens per minute and a couple of concurrent
  rooms can reach that, where Gemini has far more headroom.
- Any failure of the primary — rate limit, outage, missing key, unparseable
  response — falls through to the fallback transparently. Participants never see
  which one served them; the results footer records it.
- Running the softer-guarantee provider first is deliberate but not free: Groq's
  JSON mode is a weaker promise than a schema, so every response is parsed and
  validated before it is accepted, and a malformed reply falls through to
  Gemini rather than reaching anyone.

Generation runs **once per room**, and a build plan runs **once per idea** and is
cached in `rooms.results`, so a busy event costs a handful of calls rather than
one per person.

## The landing page

The landing page is server-rendered semantic HTML. The WebGL scene is a fixed,
`aria-hidden`, pointer-events-none canvas layered behind it, dynamically
imported so it never enters the initial bundle — first load stays around 110 kB
while the three.js chunks load afterwards.

The scene is driven by one number: scroll position through the story container,
normalised to 0–1. A damper eases the rendered value toward that target each
frame, so fast scrolling glides rather than snapping. Guards: WebGL capability
check, reduced quality on coarse-pointer or low-core devices, render loop paused
when the tab is hidden, and a frozen still frame under `prefers-reduced-motion`.

See [`privacy-model.md`](privacy-model.md) for the masking rules in detail.
