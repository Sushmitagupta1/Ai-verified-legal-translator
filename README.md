# Nyayadoot

**Gujarati → English legal translation, verified.**

A translation pipeline for court orders, judgments, legal notices and
applications — built on the premise that in legal work, *a fluent document is
not the same as a correct one.*

> ⚠️ **Not a certified translation service.** Output is machine-assisted and
> must be reviewed by a qualified legal professional. See
> [Disclaimer](#disclaimer).

---

## Why it exists

Generic translation produces text that *reads* well and quietly loses things:
the decimal in an amount, the section number, the difference between *accused*
and *complainant*, the scope of a negation. Those are not cosmetic defects.

Nyayadoot treats translation as something to be **checked**, not merely
generated. Every document goes through deterministic checks alongside a model
pass, and every anomaly becomes an explicit finding rather than a silent error.

---

## Features

- **Verified alignment** — exactly one target segment per source segment, in
  order. Omissions, additions, merges, splits and renumbering are findings, not
  invisible drift.
- **Datum preservation** — currency, dates, statute references, party names,
  judges, courts and institutions are tracked across the translation.
- **Gujarati-native preprocessing** — lakh/crore digit grouping, ambiguous
  numeric dates, abbreviation-terminated markers, and script-aware homographs.
- **Legal terminology control** — a glossary with required equivalents,
  forbidden terms and per-document consistency checking.
- **Two-layer quality gate** — mechanical checks plus a semantic judge pass for
  negation, modality, scope and legal meaning.
- **Fidelity indicator** — a grade with components, never an uncertified
  accuracy claim.
- **Human review before certification** — nothing is marked ready without the
  gate being passed.
- **Report in minutes, not after the audit** — the Word file and a draft report
  are written the moment the translation is committed; the meaning-level audit
  runs behind a hard time budget and replaces the draft.
- **Multi-format in and out** — PDF, DOCX and text in; TXT, PDF and DOCX out.
- **Fully local deployment** — run entirely on-premise with Ollama. No case
  material ever leaves the machine.

---

## How it works

```
upload → extract/OCR → classify → segment → translate (word file + draft report)
       → deterministic checks → fast semantic screen → escalate flagged blocks
       → final report → export
```

### The core invariant

> **Exactly one target segment per source segment, in order.**

A translation model is free to merge, split or drop sentences. Nyayadoot never
allows that silently — the 1:1 mapping is re-verified after every stage, and a
broken invariant blocks certification.

### What gets checked

| Check | Example it catches |
|---|---|
| `datum.currency_changed` | `₹50,000` rendered as `₹5,00,000` |
| `datum.date_ambiguous` | `03/12/2024` read as 3 Dec vs 12 Mar |
| `datum.section_ref_changed` | wrong IPC / CrPC / BNS section number |
| `datum.person_name_changed` | party or judge name altered |
| `terminology.literal_translation` | `વકાલતનામું` rendered with no gloss |
| `terminology.inconsistent_target` | one term rendered two ways across blocks |
| `structure.missing_segment` | a source sentence dropped entirely |
| `structure.hallucinated_segment` | a sentence with no source counterpart |
| `coverage.stunted_block` | suspiciously short output for a long input |

### Gujarati-specific handling

- **Digit grouping** — `૫૦,૦૦૦` is 50,000; `૫,૦૦,૦૦૦` is 5,00,000. The
  western three-digit grouping does not apply, and getting this wrong changes
  the amount by an order of magnitude.
- **Ambiguous dates** — `03/12/2024` is genuinely 3 Dec or 12 Mar depending on
  convention, so it is flagged rather than guessed.
- **Abbreviation traps** — `રૂ.`, `તા.` and `નં.` end in a full stop. Naive
  sentence splitting shatters them; Nyayadoot masks them first.
- **Homographs** — `જામીન` (bail) and `જમીન` (land) are near-identical on the
  page and must not be conflated.

### Fidelity, not accuracy

Reports carry a **fidelity indicator** with components and a grade of
`green` / `yellow` / `red`, gating on `ready_for_certification` or
`blocked_by_findings`. Anything not green routes to human review.

The number is a triage signal for reviewers, not a claim that the document is
correct.

---

## Installation

```bash
git clone https://github.com/Sushmitagupta1/Ai-verified-legal-translator.git
cd Ai-verified-legal-translator
npm install
```

Requires **Node.js 20+**.

---

## Configuration

Everything is environment variables — there is no config file to commit.

### Choose a provider

```bash
# Fully offline. No API key, no cost, no data leaves your machine.
NYD_LLM_PROVIDER=ollama
NYD_LLM_MODEL=qwen2.5:14b
```

| Provider | Value | Notes |
|---|---|---|
| **Ollama** | `ollama` | Local, free, air-gapped. Best for privileged documents. |
| **Anthropic** | `anthropic` / `claude` | Highest quality on Gujarati legal text. |
| **OpenAI** | `openai` | Cost-efficient, OpenAI-compatible endpoint. |
| **Fixture** | `fixture` | Deterministic known-good pairs for regression tests. |
| **Stub** | `stub` | Deliberately weak output; proves the checks catch errors. |

### Running locally with Ollama

```bash
# one-time setup
curl -fsSL https://ollama.com/install.sh | sh   # Linux
ollama pull qwen2.5:7b                           # ~4.7 GB

# The context window a local model gets. Ollama's default of 4096 is smaller
# than one translation prompt, and a truncated prompt produces a short,
# off-schema reply - the whole chunk comes back untranslated.
#
# On an 8 GiB GPU, 8192 context with a quantised KV cache leaves room for
# several concurrent chunks. Match NYD_CONCURRENCY to OLLAMA_NUM_PARALLEL; if
# the model spills to CPU, lower both.
export OLLAMA_CONTEXT_LENGTH=8192
export OLLAMA_NUM_PARALLEL=4
export OLLAMA_FLASH_ATTENTION=1
export OLLAMA_KV_CACHE_TYPE=q8_0

# run the pipeline
export NYD_LLM_PROVIDER=ollama
export NYD_LLM_MODEL=qwen2.5:7b
export NYD_CONCURRENCY=4
npx tsx scripts/probe-pipeline.ts
```

`NYD_LLM_BASE_URL` defaults to `http://127.0.0.1:11434/v1` and does not need to
be set. **No API key is required for Ollama.**

### Fast first pass, second opinion only where it matters

A 12B model on an 8 GiB GPU takes half an hour on a 23-page deed. A 7B model
does the same document in a few minutes, but it drops receipt numbers, repeats
one stamp line for several segments, and truncates the occasional clause —
on exactly the pages a registrar reads most closely.

So run the fast model first and re-ask the stronger model only about the
segments that fail a cheap check (missing source numbers, Gujarati residue, an
empty or far-too-short answer, or identical English for two different sources):

```bash
export NYD_LLM_MODEL=qwen2.5:7b          # first pass: fast
export NYD_LLM_REPAIR_MODEL=qwen2.5:7b   # second opinion for flagged segments
export NYD_JUDGE_FAST_MODEL=qwen2.5:7b   # screen every block
export NYD_JUDGE_MODEL=qwen2.5:7b        # escalated blocks and report
```

On a small GPU the second opinion must fit in the same memory as the first
pass. A 12B model is 8.2 GB on an 8 GiB card: it spills to CPU, and the
"second opinion" then takes longer than the translation it is checking. The
7B model keeps the pass on the GPU. A 12B repair model is worth using only
when it fits alongside the configured parallelism (12 GiB or more); do not run
it concurrently with four 7B slots.

The second opinion runs after the translation is written, adopts an answer only
when it removes a flag, and is bounded by a segment cap and a wall-clock budget.
It also replaces the fast model's own pass over half-translated segments; if it
stops early, that pass runs as a fallback. Leave `NYD_LLM_REPAIR_MODEL` empty to
disable it and use a single model for everything.

Up to `NYD_LLM_REPAIR_CONCURRENCY` second-opinion requests are prefetched at
once, but their answers are adopted in batch order, so duplicate detection sees
the same document state a one-at-a-time run would see. Keep it at `1` on a single
GPU: four concurrent 7B repair requests run about four times slower each and are
more likely to abort into a repetition loop. A segment that still has no English
after every retry is never exported as an empty paragraph: Latin content already
in the source (receipt numbers, stamp text) is preserved, otherwise an explicit
marker is written and reported as `structure.translation_missing`.

Measured on the 23-page sale deed (209 segments, RTX 5050 8 GiB, `qwen2.5:7b`
for all four roles, `NYD_CONCURRENCY=4`):

| Stage | Time |
|---|---|
| Extract (text layer + OCR fallback) | 17.9 s |
| Translate, including second opinion | 401.6 s |
| Semantic audit (bounded) | 107.2 s |
| **Word file + draft report** | **424.7 s (7.1 min)** |
| **Final report** | **530.7 s (8.8 min)** |

That run produced 289 findings (48 critical), fidelity 0.649 (data 0.699,
terminology 0.967, coverage 1.000, semantic 0.196) and no empty blocks. The
meaning-level review covered 29 of 45 blocks inside its budget; the footer of the
report says so. A second-opinion prefetch experiment with four repair requests
in flight was *slower* (490 s of repair instead of 168 s) because the GPU
serialised them and the model aborted into repetition loops, so repair
concurrency defaults to 1.

### A report that arrives with the file, not ten minutes later

The Word file is the deliverable, so it is written as soon as the translation is
committed. The report is written at the same point from the deterministic
checks, marked `draft` / `pending`, and the document page shows it immediately.
The meaning-level audit then runs and replaces the draft with the final report.

That audit is two-tier:

1. A small model (`NYD_JUDGE_FAST_MODEL`, e.g. `qwen2.5:7b`) screens every block.
2. Only blocks it marks unfaithful, is unsure about (below
   `NYD_JUDGE_ESCALATE_BELOW`), or failed to answer are re-asked of the strong
   judge (`NYD_JUDGE_MODEL`). On an 8 GiB GPU the strong judge is also a 7B
   model; use a 12B only when it fits without spilling to CPU.

The whole pass is bounded by `NYD_JUDGE_BUDGET_MS` (4 minutes by default). Any
block not judged inside that window is reported as partial coverage rather than
holding the report open — the report says exactly what was and was not checked.
Blocks with a critical deterministic finding, or a major finding in a category
that changes legal meaning (amounts, dates, legal references, names, coverage),
always go to the strong judge and are reviewed first. The fast screen is useful,
but it cleared a page-6 sale-price contradiction on the 23-page benchmark; the
deterministic evidence is what made the strong judge look at it.
If `NYD_JUDGE_FAST_MODEL` is empty, every block goes to the strong judge, which
preserves the old single-model behaviour.

The report narrative is assembled from counts the pipeline already has. It is
written in milliseconds and says the same thing a model would; set
`NYD_REPORT_LLM=1` to have a model phrase it instead (at a cost of minutes).

> Local models are honest about their trade-off: they are free and private, but
> they produce more findings than a hosted model. Budget human review
> accordingly.

> **Parallel slots, not one model at a time.** Ollama serves several requests
> concurrently when `OLLAMA_NUM_PARALLEL` and its context budget allow it. On an
> 8 GiB card, four 7B slots at 8192 context with a q8 KV cache fit; set
> `NYD_CONCURRENCY=4` to use them. If a larger model is configured, or the GPU
> starts evicting layers to CPU, set both to `1` — parallel chunks then only
> make each other slower and are the first to cross the per-request timeout.

### All variables

| Variable | Default | Purpose |
|---|---|---|
| **Model** | | |
| `NYD_LLM_PROVIDER` | `stub` | `ollama`, `anthropic`, `openai`, `fixture`, `stub` |
| `NYD_LLM_MODEL` | *(provider default)* | Model name or tag |
| `NYD_LLM_API_KEY` | — | Required for hosted providers only |
| `NYD_LLM_BASE_URL` | *(provider default)* | OpenAI-compatible endpoint |
| `NYD_LLM_TEMPERATURE` | `0` | Kept at 0 — this is not a creative task |
| `NYD_LLM_RETRIES` | `4` | Retry attempts with exponential backoff |
| `NYD_LLM_TIMEOUT_MS` | `600000` | Per-request timeout; must outlast one translation chunk on a local model |
| `NYD_JUDGE_MODEL` | *(same as model)* | Use a stronger model for the semantic pass |
| `NYD_LLM_REPAIR_MODEL` | *(empty — disabled)* | Second-opinion model that re-asks only the segments the first pass got wrong; use a model that fits on the GPU |
| `NYD_LLM_REPAIR_SEGMENTS` | `48` | Hard cap on flagged segments re-asked per document |
| `NYD_LLM_REPAIR_BATCH` | `8` | Flagged segments per second-opinion request |
| `NYD_LLM_REPAIR_CONCURRENCY` | `1` | Second-opinion requests in flight; keep at 1 on a single GPU |
| `NYD_LLM_REPAIR_BUDGET_MS` | `360000` | Wall-clock budget for the whole second-opinion pass |
| `NYD_JUDGE_FAST_MODEL` | *(empty)* | Small model that screens every block before the strong judge; leave empty for single-model judging |
| `NYD_JUDGE_FAST_BATCH` | `12` | Blocks per fast-screen request |
| `NYD_JUDGE_BATCH` | `8` | Blocks per strong-judge request when escalating |
| `NYD_JUDGE_ESCALATE_BELOW` | `0.86` | Escalate a block when the fast judge's confidence is below this |
| `NYD_JUDGE_BUDGET_MS` | `240000` | Wall-clock budget for the whole semantic pass; unjudged blocks are reported as partial coverage |
| `NYD_JUDGE_TIMEOUT_MS` | `180000` | Per-request cap for one judge call |
| `NYD_REPORT_LLM` | `0` | Set to `1` to write the report narrative with a model instead of deterministically |
| `NYD_QUEUE_CONCURRENCY` | `1` | Document jobs allowed to run at once; extra uploads wait in a visible queue |
| `NYD_JOB_TIMEOUT_MS` | `10800000` | Hard stop for a single run so a stuck model cannot pin a queue slot |
| `NYD_CONCURRENCY` | `1` | Parallel model calls inside one document job; match it to `OLLAMA_NUM_PARALLEL` (e.g. `4`) when the model fits several GPU slots |
| **Chunking** | | |
| `NYD_CHUNK_TOKENS` | `1400` | Target tokens per translation chunk; a local model on one GPU does better with a smaller chunk than the budget allows |
| `NYD_CHUNK_MAX_SEGMENTS` | `14` | Max segments per chunk; bounds output size, which a token budget on the source alone does not |
| `NYD_MAX_PAGES` | `400` | Page ceiling per document |
| `NYD_MAX_UPLOAD_MB` | `64` | Upload size limit |
| **Storage** | | |
| `NYD_DATA_DIR` | `./data` | Uploads and exports root |
| `NYD_DB_PATH` | `./data/nyayadoot.db` | SQLite database location |
| **OCR** | | |
| `NYD_OCR_PROVIDER` | `auto` | `paddle`, `tesseract`, `none` |
| `NYD_PADDLE_URL` | — | Local PaddleOCR service endpoint |
| `NYD_TESSERACT_LANGS` | `guj+eng` | OCR language data |
| `NYD_OCR_CONFIDENCE_FLOOR` | `0.72` | Below this, translation is blocked pending human source review |
| `NYD_OCR_PAGE_REVIEW` | `0.8` | Per-page threshold marking a page "needs source review" |
| `NYD_RENDER_DPI` | `300` | DPI used when rasterising a scanned page |
| `NYD_MAX_DPI` | `400` | Upper bound on the above |
| `NYD_OCR_CONCURRENCY` | `2` | Scanned pages OCR'd at once; raise for a multi-core host, lower for a shared OCR service |
| `NYD_BIN_DIRS` | — | Extra directories to search for `tesseract` and `pdftoppm` when they are installed outside `PATH` (semicolon-separated on Windows) |
| `TESSDATA_PREFIX` | — | Directory containing `guj.traineddata` when the language pack is installed outside Tesseract's own `tessdata` folder |
| **Access** | | |
| `NYD_ACCESS_PASSWORD` | *(empty — gate disabled)* | Password required for every page and API route when the app is reachable outside localhost. Set this before publishing a tunnel or opening a firewall port; blank is only safe on a trusted LAN |

---

## Web application

One step: drop a Gujarati PDF or Word file on the home page and download the
English translation as an editable Word file. The report, the findings and the
segment-by-segment review are still there behind the file name for anyone who
wants to audit a run, but nothing in the main flow asks for them.

```bash
export NYD_LLM_PROVIDER=ollama
export NYD_LLM_MODEL=qwen2.5:7b
export NYD_LLM_REPAIR_MODEL=qwen2.5:7b
export NYD_JUDGE_MODEL=qwen2.5:7b
export NYD_JUDGE_FAST_MODEL=qwen2.5:7b
export NYD_CONCURRENCY=4
export NYD_OCR_CONCURRENCY=3
npm run dev        # http://localhost:3100
```

| Route | Purpose |
|---|---|
| `POST /api/documents` | Upload — multipart `file`, optional `type` to override detection |
| `GET /api/documents` | List documents |
| `GET /api/documents/:id` | Document, job progress, report, timings, queue position, segments and findings |
| `POST /api/documents/:id/run` | Start or restart the pipeline |
| `POST /api/documents/:id/cancel` | Cancel a queued or running job; anything already written is kept |
| `GET /api/documents/:id/timings` | Stage-by-stage durations for the run |
| `GET /api/documents/:id/word` | The deliverable: the English translation as an editable `.docx` |
| `GET /api/documents/:id/export/:fmt` | Title-clearance report or clean translation as `txt`, `pdf` or `docx` (`?kind=translation` for the translation; the default is the report) |
| `GET /api/health` | Provider, judge/repair models, narrative mode, queue depth and OCR backend |

Jobs run outside the request: `POST .../run` returns `202` immediately, progress
is written to the `jobs` table, and the page polls until the pipeline finishes.
The Word file is handed over as soon as the translation is committed to disk —
a draft report is written at the same moment, and the final report follows the
bounded semantic pass. The deliverable never waits for the audit. On the 23-page
benchmark (209 source segments, 45 blocks, 7B models on an 8 GiB RTX 5050) the
Word file and draft report arrived together at about 7 minutes, and the final
report followed under 2 minutes later; the audit stops at its budget and reports
what it covered. A run produces one ordered target segment per source segment, so
the segment list on the review page is the alignment, not a summary of it.

Uploads beyond the first wait in an in-process queue with a visible position, so
two people do not halve each other's GPU throughput. The document page shows each
stage's duration, the report's `draft`/`final` state and what the meaning-level
audit actually covered.

### Production and free public access

The app is a single Next.js process plus local SQLite, uploads and exports. It
does not fit a serverless host (Vercel/Netlify) without replacing storage and the
job queue, so run it on the machine that has the GPU and the data:

```bash
npm run build
npm run start                      # http://localhost:3100 and http://<LAN-IP>:3100
```

Set `NYD_ACCESS_PASSWORD` before anyone outside your network can reach it; the
login gate protects every page and API route except `/api/health`.

For a free public URL without an account, a Cloudflare Quick Tunnel proxies to
the local port:

```bash
cloudflared tunnel --url http://127.0.0.1:3100
```

The `https://*.trycloudflare.com` address is temporary, changes on every restart
and only works while this machine and the tunnel process stay running. Case
files are still stored and processed locally; Cloudflare only forwards requests.
For an address that survives restarts, use a named Cloudflare tunnel or a
reverse proxy on a server you control instead.

---

## Project structure

```
src/app/       Next.js App Router — pages and API routes
src/lib/
  domain/      Gujarati NLP — segmentation, numerals, dates, glossary, statutes
  llm/         Providers: ollama, anthropic, openai, fixture, stub
  pipeline/    extract → classify → translate → verify → report → export
  server/      Long-running job runner for the web app
  verify/      Datum, terminology and alignment checks
scripts/       End-to-end CLI probes
tests/         Regression suite
```

---

## Testing

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint
npm test            # vitest
```

The suite is deliberately regression-heavy. It guards the failures that matter:
a crash on any document naming a surety, a datum primary-key collision, split
currency amounts, cross-block terminology leakage, and one court named two ways
being reported as a changed institution.

---

## Roadmap

- **Reviewer sign-off** — reviewer identity, lock a segment as final, and carry
  both onto the printed report.
- **Certified export package** — source digest, translator declaration and
  reviewer sign-off in a single bundle.
- **Diff-aware re-verification** — re-run checks without re-translating when the
  glossary changes.

---

## Disclaimer

This AI-generated translation is provided for informational and
document-processing purposes and should be reviewed by a qualified legal
professional where legally required. It does not constitute a certified or
court-certified translation unless separately verified and certified by an
authorized professional.

The fidelity indicator is a review-triage signal, not an accuracy guarantee.
No legal advice is offered or implied.

---

## License

[MIT](./LICENSE)