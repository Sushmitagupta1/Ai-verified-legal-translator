import path from "node:path";
import fs from "node:fs";

const ROOT = process.cwd();

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

export const config = {
  root: ROOT,
  dataDir: process.env.NYD_DATA_DIR ?? path.join(ROOT, "data"),
  get dbPath() {
    return process.env.NYD_DB_PATH ?? path.join(this.dataDir, "nyayadoot.db");
  },
  get uploadDir() {
    return path.join(this.dataDir, "uploads");
  },
  get exportDir() {
    return path.join(this.dataDir, "exports");
  },
  maxUploadBytes: envInt("NYD_MAX_UPLOAD_MB", 64) * 1024 * 1024,
  maxPages: envInt("NYD_MAX_PAGES", 400),

  /**
   * Extra directories searched for external binaries (tesseract, pdftoppm).
   *
   * Windows installers often put the binary under Program Files without adding
   * it to PATH, which made the pipeline report "OCR: none" on a machine where
   * Tesseract was in fact installed. Semicolon-separated on Windows,
   * colon-separated elsewhere.
   */
  extraBinDirs: (process.env.NYD_BIN_DIRS ?? "")
    .split(path.delimiter)
    .map((dir) => dir.trim())
    .filter(Boolean),

  /**
   * Target token budget per translation chunk (Gujarati source side).
   *
   * 1400 is what a local model on an 8 GiB GPU actually manages. Measured on a
   * 23-page sale deed, translated by gemma3:12b and judged by qwen2.5:14b:
   * 1400-token chunks produced 155 findings and a 0.935 fidelity score in
   * 32 minutes, while 1800-token chunks produced 240 findings and a 0.774
   * score in 54 minutes. A bigger chunk asks for a longer reply, and the
   * longer the reply the more the model drifts, the more it is re-read, and
   * the more likely a single segment is dropped.
   */
  chunkTokenBudget: envInt("NYD_CHUNK_TOKENS", 1400),
  /**
   * Maximum segments per translation chunk.
   *
   * Token budget alone does not bound the *output*: each returned segment adds
   * ~45 tokens of JSON boilerplate, so a budget-satisfying chunk of 130 short
   * segments asks a local 14B model for ~8k output tokens. It degenerates into
   * a repetition loop and Ollama aborts with "token repeat limit reached",
   * which arrives as a short, off-schema response.
   *
   * The cookie jars to a 4096-token context too: a Q4 14B on an 8 GiB GPU has
   * no room for a bigger num_ctx, so prompt + response must both fit 4096.
   */
  chunkMaxSegments: envInt("NYD_CHUNK_MAX_SEGMENTS", 14),

  /**
   * Below this OCR word-confidence the pipeline refuses to treat extracted text as
   * trustworthy and blocks translation until a human corrects the source text.
   */
  ocrConfidenceFloor: Number(process.env.NYD_OCR_CONFIDENCE_FLOOR ?? 0.72),
  /** Per-page OCR confidence below this marks the page "needs manual source review". */
  ocrPageReviewThreshold: Number(process.env.NYD_OCR_PAGE_REVIEW ?? 0.8),

  llm: {
    provider: process.env.NYD_LLM_PROVIDER ?? "stub",
    model: process.env.NYD_LLM_MODEL ?? "",
    apiKey: process.env.NYD_LLM_API_KEY ?? "",
    baseUrl: process.env.NYD_LLM_BASE_URL ?? "",
    temperature: Number(process.env.NYD_LLM_TEMPERATURE ?? 0),
    maxRetries: envInt("NYD_LLM_RETRIES", 4),
    /**
     * Per-request timeout.
     *
     * A local model translating a 1,400-token chunk emits several hundred JSON
     * tokens at 10-30 tok/s, so a chunk legitimately takes two to five minutes
     * on a single consumer GPU. A 300s cap does not make a slow chunk fast, it
     * aborts a healthy one - the request is cancelled mid-generation, the reply
     * is unparseable, and every segment in that chunk is reported as an
     * omission. The timeout must outlast the slowest realistic chunk, not the
     * fastest one.
     */
    timeoutMs: envInt("NYD_LLM_TIMEOUT_MS", 600_000),
    /** Judge pass runs at a different (usually stronger) model when configured. */
    judgeModel: process.env.NYD_JUDGE_MODEL ?? "",

    /**
     * Fast screening judge.
     *
     * The semantic pass is the last thing between a translated document and a
     * final report. Sending every block to a strong-but-slow model is what made
     * a 23-page deed sit for twelve minutes after the Word file was ready. A
     * small model screens every block first; only blocks it flags (or is unsure
     * about) are escalated to `judgeModel`.
     *
     * Empty disables the screen and keeps the single-model behaviour.
     */
    judgeFastModel: process.env.NYD_JUDGE_FAST_MODEL ?? "",
    /** Blocks per fast-screen request. Small models handle more blocks per call. */
    judgeFastBlocksPerCall: envInt("NYD_JUDGE_FAST_BATCH", 12),
    /** Blocks per strong-model request when escalating. */
    judgeBlocksPerCall: envInt("NYD_JUDGE_BATCH", 8),
    /**
     * Escalate a block when the fast judge is less confident than this, even if
     * it marked the block faithful. 0..1.
     */
    judgeEscalateBelow: envNumber("NYD_JUDGE_ESCALATE_BELOW", 0.86),
    /**
     * Wall-clock budget for the whole semantic pass, screen and escalation.
     *
     * The report must arrive in a useful time even if a batch is slow. Whatever
     * is not judged inside this window is reported as partial coverage instead
     * of holding the run open.
     */
    judgeBudgetMs: envInt("NYD_JUDGE_BUDGET_MS", 240_000),
    /** Hard per-request cap for the fast screen and the strong judge. */
    judgeTimeoutMs: envInt("NYD_JUDGE_TIMEOUT_MS", 180_000),

    /**
     * Second-opinion model for the segments the fast first pass got wrong.
     *
     * A 7B model translates a 23-page deed in minutes instead of half an hour,
     * but it drops receipt numbers and repeats stamp noise on exactly the pages
     * that matter. Flagging those segments and re-asking a 12B model costs a few
     * minutes instead of re-translating the whole document with the slow model.
     *
     * Empty means do not run the pass (the single-model behaviour).
     */
    repairModel: process.env.NYD_LLM_REPAIR_MODEL ?? "",
    /**
     * Wall-clock budget for the whole second-opinion pass.
     *
     * The pass must never turn a fast run back into a slow one. Six minutes is
     * roughly four to six 12B calls on an 8 GiB GPU; whatever is still flagged
     * after that is reported to the reviewer instead.
     */
    repairBudgetMs: envInt("NYD_LLM_REPAIR_BUDGET_MS", 360_000),
    /** Hard cap on how many flagged segments are re-asked. */
    repairMaxSegments: envInt("NYD_LLM_REPAIR_SEGMENTS", 48),
    /** Segments per second-opinion request. */
    repairBatchSegments: envInt("NYD_LLM_REPAIR_BATCH", 8),
    /**
     * Second-opinion requests in flight at once.
     *
     * Defaults to 1: on a single GPU, four concurrent repair requests each run
     * about four times slower and a local model is more likely to abort into a
     * repetition loop, which made a real 23-page deed slower (490 s of repair
     * instead of 168 s). Raise it only when the provider has genuinely parallel
     * capacity. Answers are always adopted in batch order.
     */
    repairConcurrency: envInt("NYD_LLM_REPAIR_CONCURRENCY", 1),
  },

  ocr: {
    /** "auto" picks paddle when a local service is configured, else tesseract. */
    provider: process.env.NYD_OCR_PROVIDER ?? "auto",
    paddleUrl: process.env.NYD_PADDLE_URL ?? "",
    tesseractLangs: process.env.NYD_TESSERACT_LANGS ?? "guj+eng",
    /** Rendering DPI used when rasterising a scanned page for OCR. */
    renderDpi: envInt("NYD_RENDER_DPI", 300),
    maxDpi: envInt("NYD_MAX_DPI", 400),
    /**
     * Scanned pages rendered and OCR'd at once.
     *
     * Rasterising and OCR are CPU/GPU work independent per page, so N pages
     * finish in roughly 1/N of the wall clock until the OCR engine saturates.
     * Tesseract spawns a process per page and benefits from several; a shared
     * PaddleOCR service may prefer fewer. Set 1 to force the sequential path.
     */
    concurrency: envInt("NYD_OCR_CONCURRENCY", 2),
  },

  pipeline: {
    /**
     * Concurrency for independent LLM calls inside a single document job.
     *
     * Defaults to 1. Parallel chunks only pay off when the provider has spare
     * capacity to serve them at the same rate - a hosted API, for instance.
     * A local model on one GPU does not: the requests queue behind the same
     * hardware, so N parallel chunks each run N times slower and every one of
     * them is more likely to cross the per-request timeout, which is how a
     * whole document comes back with untranslated segments. Raise
     * NYD_CONCURRENCY for hosted providers.
     */
    concurrency: envInt("NYD_CONCURRENCY", 1),
    /**
     * How many document jobs may run at once across the whole server.
     *
     * One local GPU cannot usefully translate two documents at the same time;
     * the second job only makes the first slower and both more likely to time
     * out. Additional uploads queue and start as the previous one finishes.
     */
    queueConcurrency: envInt("NYD_QUEUE_CONCURRENCY", 1),
    /** Hard stop for a single pipeline run, so a stuck model cannot pin a queue slot forever. */
    jobTimeoutMs: envInt("NYD_JOB_TIMEOUT_MS", 3 * 60 * 60 * 1000),
  },

  advocate: {
    /**
     * Letterhead of the advocate/firm that signs the title-clearance report.
     *
     * Left blank by default: the report is a draft for a named advocate to sign,
     * so printing a borrowed letterhead would attribute the opinion to someone
     * who never saw the file. Set NYD_ADVOCATE_* to fill the masthead.
     */
    name: process.env.NYD_ADVOCATE_NAME ?? "",
    phone: process.env.NYD_ADVOCATE_PHONE ?? "",
    address: process.env.NYD_ADVOCATE_ADDRESS ?? "",
    place: process.env.NYD_ADVOCATE_PLACE ?? "",
  },

  report: {
    /**
     * Write the report narrative with the language model.
     *
     * Off by default: the narrative is a summary of numbers the pipeline already
     * computed, and asking a slow local model to phrase them added minutes to
     * every run without changing a single finding. The deterministic narrative
     * is written in milliseconds and says the same thing.
     */
    narrativeLlm: envFlag("NYD_REPORT_LLM", false),
  },
} as const;

export function ensureDirs(): void {
  for (const dir of [config.dataDir, config.uploadDir, config.exportDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}