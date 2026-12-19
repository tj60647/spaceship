import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { parseArgs } from "node:util"
import { logUsage } from "./cerebras-dev.mjs"

/**
 * Records the flight deck's demo: `node scripts/record-demo.mjs [--stories 3] [--forks 6] [--out path]`.
 * Runs the app's own live sources (story, highlights, scores) in Node, sending their requests to OpenRouter exactly as the server would, with
 * OPENROUTER_API_KEY from `.env.hosted.local`. Each story is recorded unsteered; at each of its first forks (sentence ends) the highlights are
 * recorded, then one continuation led by them and one per pole or option of each demo dimension. Every passage is then scored in batches with the
 * live questions' wording. Usage of every call is appended to `token-usage.log`.
 */
const ROOT = resolve(import.meta.dirname, "..")
const OPENINGS = ["The alarm went off, but", "They told us never to open the door to", "From the moment the letter arrived,"]
const VARIANT_SENTENCES = 10
const INFLUENCE_REACH = 6
const RELEVANCE_REACH = 9
const MAX_QUESTIONS = 100
const CONCURRENCY = 6

const { values: options } = parseArgs({
  options: {
    stories: { type: "string", default: String(OPENINGS.length) },
    forks: { type: "string", default: "6" },
    out: { type: "string", default: resolve(ROOT, "src/demo/recording.json") },
  },
})
const spend = { calls: 0, cost: 0 }
installShims()

const { liveSource } = await import("../src/text/live-completion.ts")
const { liveAttention } = await import("../src/text/live-attention.ts")
const { QUESTIONS } = await import("../src/text/live-influence.ts")
const { LEVELS } = await import("../src/text/live-relevance.ts")
const { questionAbout } = await import("../src/text/live-realization.ts")
const { createDecisions } = await import("../src/llm/decisions.ts")
const { DIMENSIONS } = await import("../src/text/simulated-dimension.ts")
const { valueOf } = await import("../src/text/dimension.ts")
const { sentenceSpans, wordSpans } = await import("../src/text/segments.ts")
const { sentenceAt } = await import("../src/text/story-layout.ts")
const { controlSteerOf, leadsSteerOf, pathsOf } = await import("../src/demo/recording.ts")
const { defaults } = await import("../src/llm/connection.ts")

const recording = {
  recordedAt: new Date().toISOString().slice(0, 10),
  models: { ...defaults },
  stories: [],
  sentences: [],
  influence: {},
  relevance: {},
  realization: {},
}
const sentenceIds = new Map()

for (const opening of OPENINGS.slice(0, Number(options.stories))) {
  const story = await recordStory(opening, Number(options.forks))
  recording.stories.push(story)
  await scoreStory(story)
  console.log(`scored "${opening}" · ${spend.calls} calls, $${spend.cost.toFixed(4)} so far`)
}
writeFileSync(options.out, JSON.stringify(recording), { encoding: "utf8" })
console.log(`wrote ${options.out} · ${recording.sentences.length} sentences · ${spend.calls} calls · $${spend.cost.toFixed(4)}`)

async function recordStory(opening, forkCount) {
  const text = single(opening + (await complete(opening, { leads: [], controls: [] })))
  const sentences = sentenceTexts(text)
  if (sentences.join(" ") !== text) throw new Error("The story's sentences do not tile its text, so fork offsets would drift.")
  const forks = sentences.slice(0, Math.min(forkCount, sentences.length - 1)).map((_, i) => ({ at: sentences.slice(0, i + 1).join(" ").length }))
  console.log(`story "${opening}" · ${sentences.length} sentences · ${forks.length} forks`)

  await pool(forks, async (fork) => {
    const prefix = text.slice(0, fork.at)
    fork.boxes = []
    for await (const box of liveAttention(prefix, new AbortController().signal)) fork.boxes.push(box)
  })
  const steerings = forks.flatMap((fork) => {
    const leads = leadsOf(text.slice(0, fork.at), fork.boxes)
    const controls = DIMENSIONS.flatMap((dimension) => positionsOf(dimension).map((position) => ({ dimension, position, strength: 1 })))
    return [
      ...(leads.length ? [{ fork, steer: leadsSteerOf(leads), steering: { leads, controls: [] } }] : []),
      ...controls.map((control) => ({ fork, steer: controlSteerOf(control), steering: { leads: [], controls: [control] } })),
    ]
  })
  await pool(steerings, async ({ fork, steer, steering }) => {
    const continuation = capitalized(single(await complete(text.slice(0, fork.at), steering)))
    ;(fork.variants ??= {})[steer] = sentenceTexts(continuation).slice(0, VARIANT_SENTENCES).join(" ")
  })
  console.log(`recorded ${steerings.length} steered continuations`)
  return { opening, text, forks: forks.map(({ at, boxes, variants = {} }) => ({ at, boxes, variants })) }
}

/** One batch of questions per recorded text, on its new sentences only: what led to each, how relevant the fork's highlights are, whether it delivers its control. */
async function scoreStory(story) {
  const jobs = pathsOf(story).map(({ steer, text }) => {
    const sentences = sentenceTexts(text)
    const fork = steer
      ? story.forks.find((f) => text.startsWith(story.text.slice(0, f.at)) && steer in f.variants && sameVariant(story, f, steer, text))
      : undefined
    const first = fork ? sentenceTexts(story.text.slice(0, fork.at)).length : 1
    const questions = []
    for (let j = first; j < sentences.length; j++)
      for (let i = Math.max(0, j - INFLUENCE_REACH); i < j; i++)
        questions.push({
          key: `${idOf(sentences[i])}>${idOf(sentences[j])}`,
          table: "influence",
          levels: QUESTIONS["next sentence"].levels.length,
          question: {
            type: "score",
            instructions: `How strongly does sentence [${i + 1}] connect to and influence sentence [${j + 1}]?`,
            criteria: QUESTIONS["next sentence"].levels,
          },
        })
    for (const f of fork ? [fork] : story.forks) {
      const leads = leadsOf(story.text.slice(0, f.at), f.boxes)
      const from = sentenceTexts(story.text.slice(0, f.at)).length - 1
      for (let j = from; j < Math.min(sentences.length, from + RELEVANCE_REACH); j++)
        for (const lead of leads)
          questions.push({
            key: `${lead.keyword.toLowerCase()}>${idOf(sentences[j])}`,
            table: "relevance",
            levels: LEVELS.length,
            question: {
              type: "score",
              instructions: `How relevant is the keyword "${lead.keyword}" (in "${lead.before}${lead.keyword}${lead.after}") to sentence [${j + 1}]?`,
              criteria: LEVELS,
            },
          })
    }
    const control = steer && !steer.startsWith("highlights:") ? labelOf(steer) : undefined
    if (control)
      for (let j = first; j < sentences.length; j++) questions.push({ key: `${steer}>${idOf(sentences[j])}`, table: "realization", question: questionAbout(j) })
    const input = [`STORY SENTENCES\n${sentences.map((s, i) => `[${i + 1}] ${s}`).join("\n")}`, ...(control ? [`CONTROL\n${control}`] : [])].join("\n\n")
    return chunks(questions, MAX_QUESTIONS).map((batch) => ({ input, batch }))
  })
  await pool(jobs.flat(), async ({ input, batch }) => {
    const { answers } = await createDecisions(
      { model: defaults.decision, input, questions: Object.fromEntries(batch.map(({ question }, i) => [`q${i + 1}`, question])) },
      new AbortController().signal,
    )
    batch.forEach(({ key, table, levels }, i) => {
      const answer = answers[`q${i + 1}`]
      const value = answer?.type === "score" ? answer.score / (levels - 1) : answer?.type === "noul" ? answer.noul : undefined
      if (value !== undefined) recording[table][key] = Math.round(value * 100) / 100
    })
  })
}

async function complete(prefix, steering) {
  let text = ""
  for await (const chunk of liveSource.complete(prefix, steering, new AbortController().signal)) text += chunk
  return text
}

/** As the flight deck's highlights give them to the story: each box's phrase split around its keyword, copied from the text. */
function leadsOf(text, boxes) {
  const words = wordSpans(text)
  return boxes.map(({ keyword, before, after }) => {
    const [first, last] = [Math.max(0, keyword - before), Math.min(words.length - 1, keyword + after)]
    return {
      before: text.slice(words[first].start, words[keyword].start),
      keyword: text.slice(words[keyword].start, words[keyword].end),
      after: text.slice(words[keyword].end, words[last].end),
    }
  })
}

function positionsOf(dimension) {
  return dimension.kind === "choice" ? dimension.options.map((_, i) => (i + 0.5) / dimension.options.length) : [0, 1]
}

/** The flight deck's words for a steer at its extreme, e.g. "tension: very tense". */
function labelOf(steer) {
  const [name, value] = steer.split(":")
  const dimension = DIMENSIONS.find((d) => d.name === name)
  const position = dimension.kind === "choice" ? (dimension.options.indexOf(value) + 0.5) / dimension.options.length : value === dimension.high ? 1 : 0
  return `${name}: ${valueOf({ dimension, position })}`
}

function sameVariant(story, fork, steer, text) {
  return text === `${story.text.slice(0, fork.at)} ${fork.variants[steer]}`
}

function sentenceTexts(text) {
  return sentenceSpans(text)
    .map((span) => sentenceAt(text, span))
    .filter(Boolean)
}

function idOf(sentence) {
  if (!sentenceIds.has(sentence)) sentenceIds.set(sentence, recording.sentences.push(sentence) - 1)
  return sentenceIds.get(sentence)
}

/** Forks fall at sentence ends, but the model sometimes carries on as if mid-sentence. */
function capitalized(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function single(text) {
  return text.replace(/\s+/g, " ").trim()
}

function chunks(items, size) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))
}

/** Runs `task` over `items`, `CONCURRENCY` at a time, retrying each up to three times. */
async function pool(items, task) {
  const queue = [...items]
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift())
        for (let attempt = 1; ; attempt++) {
          try {
            await task(item)
            break
          } catch (error) {
            if (attempt === 3) throw error
            console.log(`retry ${attempt}: ${error.message}`)
            await new Promise((done) => setTimeout(done, 2000 * attempt))
          }
        }
    }),
  )
}

/** The browser globals the live sources use, and `/api/*` requests sent on to OpenRouter as `server/inference.js` sends them. */
function installShims() {
  const key = readFileSync(resolve(ROOT, ".env.hosted.local"), "utf8")
    .match(/^OPENROUTER_API_KEY="?([^"\r\n]+)/m)?.[1]
    ?.trim()
  if (!key) throw new Error("OPENROUTER_API_KEY is missing from .env.hosted.local")
  const store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  globalThis.dispatchEvent = (event) => {
    if (event.type === "model-usage") recordSpend(event.detail.usage)
    return true
  }
  const fetchUpstream = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    if (typeof url !== "string" || !url.startsWith("/api/")) return fetchUpstream(url, init)
    const operation = url.slice("/api/".length)
    const { validateCall } = await import("../server/models.js")
    const { request } = await validateCall(JSON.parse(init.body), operation)
    return fetchUpstream(`https://openrouter.ai/api/${operation === "generate" ? "v1/chat/completions" : "alpha/decisions"}`, {
      method: "POST",
      signal: init.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Spaceship demo recording" },
      body: JSON.stringify(request),
    })
  }
}

function recordSpend(usage = {}) {
  spend.calls++
  spend.cost += Number(usage.cost) || 0
  const prompt = usage.prompt_tokens ?? usage.input_tokens ?? 0
  const completion = usage.completion_tokens ?? usage.output_tokens ?? 0
  logUsage({ ...usage, prompt_tokens: prompt, completion_tokens: completion, total_tokens: usage.total_tokens ?? prompt + completion })
}
