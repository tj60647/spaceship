import type { AttentionBox, Lead } from "../text/attention.ts"
import { optionIndexAt, type Control } from "../text/dimension.ts"
import { DIMENSIONS } from "../text/simulated-dimension.ts"
import type { Steering } from "../text/text-stream.ts"

/**
 * Real model output, recorded once by `scripts/record-demo.mjs` and played back by the flight deck's demo.
 * Texts are single-spaced. Scores are keyed by sentence ids into `sentences`: `influence["a>b"]` is how strongly sentence a leads to sentence b,
 * `relevance["keyword>b"]` how relevant a highlighted keyword is to sentence b, `realization["steer>b"]` how surely sentence b delivers a control.
 */
export type Recording = {
  recordedAt: string
  models: { generation: string; decision: string }
  stories: RecordedStory[]
  sentences: string[]
  influence: Record<string, number>
  relevance: Record<string, number>
  realization: Record<string, number>
}

/** A story recorded without steering, from its opening on, with the places it was recorded branching off. */
export type RecordedStory = { opening: string; text: string; forks: Fork[] }

/** The story up to the end of a sentence (`at` characters), the highlights the model picked there, and one continuation per steer, keyed by `steersOf`. */
export type Fork = { at: number; boxes: AttentionBox[]; variants: Record<string, string> }

/** The steers a recording may hold for `steering`, the one to prefer first: controls by strength, then the highlights together. */
export function steersOf({ leads, controls }: Steering) {
  return [...[...controls].sort((a, b) => b.strength - a.strength).map(controlSteerOf), ...(leads.length ? [leadsSteerOf(leads)] : [])]
}

/** A scale steers toward its nearer pole, a choice toward its selected option, e.g. "tension:tense" or "turn:twist". */
export function controlSteerOf({ dimension, position }: Pick<Control, "dimension" | "position">) {
  if (dimension.kind === "choice") return `${dimension.name}:${dimension.options[optionIndexAt(dimension.options.length, position)]}`
  return `${dimension.name}:${position < 0.5 ? dimension.low : dimension.high}`
}

export function leadsSteerOf(leads: Pick<Lead, "keyword">[]) {
  return `highlights:${leads
    .map(({ keyword }) => keyword.toLowerCase())
    .sort()
    .join("|")}`
}

/** The steer for a control as the flight deck words it, e.g. "tension: very tense"; none for a scale held midway. */
export function steerOfLabel(label: string) {
  const [name, value = ""] = label.split(": ")
  const dimension = DIMENSIONS.find((d) => d.name === name)
  if (!dimension) return
  if (dimension.kind === "choice") return dimension.options.includes(value) ? `${name}:${value}` : undefined
  if (value.startsWith("midway")) return
  if (value.endsWith(dimension.high)) return `${name}:${dimension.high}`
  if (value.endsWith(dimension.low)) return `${name}:${dimension.low}`
}

/** Every recorded text of `story`: the unsteered one first, then each fork's continuations, with the steer that made each. */
export function pathsOf(story: RecordedStory) {
  return [
    { steer: undefined, text: story.text },
    ...story.forks.flatMap((fork) =>
      Object.entries(fork.variants).map(([steer, variant]) => ({ steer: steer as string | undefined, text: `${story.text.slice(0, fork.at)} ${variant}` })),
    ),
  ]
}
