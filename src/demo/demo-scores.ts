import { delay } from "../text/completion.ts"
import type { InfluenceSource } from "../text/influence.ts"
import type { RelevanceSource } from "../text/keyword-relevance.ts"
import type { RealizationSource } from "../text/realization.ts"
import { steerOfLabel, type Recording } from "./recording.ts"

const LATENCY_MS = 350
/** Shared words between two sentences that count as a strong connection, when the recording has no score for them. */
const SHARED_WORDS_FOR_FULL = 4
const MIN_WORD_LENGTH = 4

/**
 * Plays back the recorded scores. Where the recording has none (text it never saw, a highlight moved to another word), connections and relevance
 * are estimated from shared words, and a control counts as not delivered.
 */
export function createDemoScores({ sentences, influence, relevance, realization }: Recording) {
  const ids = new Map(sentences.map((sentence, id) => [sentence, id]))
  const scoreOf = (table: Record<string, number>, from: string | number | undefined, to: string) =>
    from === undefined || !ids.has(to) ? undefined : table[`${from}>${ids.get(to)}`]

  const demoInfluence: InfluenceSource = async function* (shown, focus, signal) {
    await delay(LATENCY_MS, signal)
    const focusIndex = focus.kind === "next sentence" ? shown.length : shown.findIndex((sentence) => sentence.includes(focus.text))
    const focusSentence = focus.kind === "next sentence" ? focus.text : shown[focusIndex]
    for (const [index, sentence] of shown.entries()) {
      const recorded =
        index === focusIndex
          ? 1
          : index < focusIndex
            ? scoreOf(influence, ids.get(sentence), focusSentence ?? "")
            : scoreOf(influence, focusSentence === undefined ? undefined : ids.get(focusSentence), sentence)
      yield { index, strength: recorded ?? sharedWordsOf(sentence, focus.text) }
    }
  }

  const demoRelevance: RelevanceSource = async function* ({ tip, leads }, signal) {
    await delay(LATENCY_MS, signal)
    for (const [index, { keyword }] of leads.entries()) {
      const recorded = scoreOf(relevance, keyword.toLowerCase(), tip)
      yield { index, relevance: recorded ?? (wordsOf(tip).has(keyword.toLowerCase()) ? 2 / 3 : 0) }
    }
  }

  const demoRealization: RealizationSource = async function* ({ sentences: candidates, asked, control }, signal) {
    await delay(LATENCY_MS, signal)
    const steer = steerOfLabel(control)
    for (const index of asked) yield { index, confidence: scoreOf(realization, steer, candidates[index]) ?? 0 }
  }

  return { influence: demoInfluence, relevance: demoRelevance, realization: demoRealization }
}

function sharedWordsOf(a: string, b: string) {
  const words = wordsOf(b)
  const shared = [...wordsOf(a)].filter((word) => word.length >= MIN_WORD_LENGTH && words.has(word)).length
  return Math.min(1, shared / SHARED_WORDS_FOR_FULL)
}

function wordsOf(text: string) {
  return new Set(text.toLowerCase().match(/\p{L}+/gu) ?? [])
}
