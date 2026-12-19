import type { AttentionSource } from "../text/attention.ts"
import { delay } from "../text/completion.ts"
import type { Steering, TextSource } from "../text/text-stream.ts"
import { pathsOf, steersOf, type Recording, type RecordedStory } from "./recording.ts"

const LATENCY_MS = 400
const WORDS_PER_CHUNK = 6
const CHUNK_INTERVAL_MS = 30
const ATTENTION_LATENCY_MS = 500
const ATTENTION_INTERVAL_MS = 150

/**
 * Plays a recording back as the flight deck's story and highlights. Steering picks the continuation recorded for it at the next fork; what the
 * recording cannot follow is explained through `onNote`, which gets `undefined` once steering is followed again.
 */
export function createDemoText({ stories }: Recording, onNote: (note: string | undefined) => void) {
  const source: TextSource = { expand, complete }
  const attention: AttentionSource = async function* (text, signal) {
    const boxes = boxesFor(stories, text)
    for (const [i, box] of boxes.entries()) {
      await delay(i === 0 ? ATTENTION_LATENCY_MS : ATTENTION_INTERVAL_MS, signal)
      yield box
    }
  }
  return { source, attention }

  function expand(text: string) {
    return text.trim() ? text : stories[Math.floor(Math.random() * stories.length)].opening
  }

  async function* complete(prefix: string, steering: Steering, signal: AbortSignal) {
    const chunks = continuationOf(prefix, steering).match(/\s*\S+/g) ?? []
    for (let i = 0; i < chunks.length; i += WORDS_PER_CHUNK) {
      await delay(i === 0 ? LATENCY_MS : CHUNK_INTERVAL_MS, signal)
      yield chunks.slice(i, i + WORDS_PER_CHUNK).join("")
    }
  }

  function continuationOf(prefix: string, steering: Steering) {
    const steers = steersOf(steering)
    const story = stories.find((s) => pathsOf(s).some(({ text }) => continues(text, prefix)))
    if (!story) return ""
    if (continues(story.text, prefix)) {
      if (!steers.length) return story.text.slice(prefix.length)
      const branch = branchOf(story, prefix.length, steers)
      onNote(branch ? undefined : missOf(story, prefix.length))
      return branch ?? story.text.slice(prefix.length)
    }
    const path = pathsOf(story).find(({ text }) => continues(text, prefix))!
    const isFollowed = !steers.length || path.steer === steers[0]
    onNote(isFollowed ? undefined : "Recorded demo: each story branches once. Drag back before the steered passage to steer it again.")
    return path.text.slice(prefix.length)
  }
}

/** The recorded story from `at` to the first fork after it that has a continuation for one of `steers`, then that continuation. */
function branchOf(story: RecordedStory, at: number, steers: string[]) {
  const fork = story.forks.find((f) => f.at >= at && steers.some((steer) => steer in f.variants))
  const steer = fork && steers.find((s) => s in fork.variants)
  return fork && steer ? `${story.text.slice(at, fork.at)} ${fork.variants[steer]}` : undefined
}

function missOf(story: RecordedStory, at: number) {
  return story.forks.some((f) => f.at >= at)
    ? "Recorded demo: this steer was not recorded, only the highlights the model picked and the settings in the menu. The story goes on unsteered."
    : "Recorded demo: steering was recorded in each story's first sentences only. Drag back to steer there."
}

/** The highlights recorded at the latest fork the shown text has reached. The shown text joins its lines with spaces of its own, so spacing is ignored. */
function boxesFor(stories: RecordedStory[], text: string) {
  const shown = text.replace(/\s+/g, " ").trim()
  const forks = stories.flatMap((story) => story.forks.map((fork) => ({ prefix: story.text.slice(0, fork.at), boxes: fork.boxes })))
  return forks.filter(({ prefix }) => continues(shown, prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0]?.boxes ?? []
}

/** Whether `text` starts with all of `prefix`, ending where `text` ends or between words. */
function continues(text: string, prefix: string) {
  return text.startsWith(prefix) && (text.length === prefix.length || /\s/.test(text[prefix.length]))
}
