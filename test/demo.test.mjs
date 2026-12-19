import test from "node:test"
import assert from "node:assert/strict"
import { createDemoText } from "../src/demo/demo-text.ts"
import { createDemoScores } from "../src/demo/demo-scores.ts"
import { DIMENSIONS } from "../src/text/simulated-dimension.ts"

const opening = "The alarm went off, but"
const first = "The alarm went off, but nobody moved."
const second = "Mara listened."
const text = `${first} ${second} The door creaked. She ran.`
const recording = {
  recordedAt: "2026-12-19",
  models: { generation: "g", decision: "d" },
  sentences: [first, second, "Her heart pounded.", "Then silence."],
  influence: { "0>1": 0.67 },
  relevance: { "moved>1": 1 },
  realization: { "tension:tense>2": 0.9 },
  stories: [
    {
      opening,
      text,
      forks: [
        {
          at: first.length,
          boxes: [{ keyword: 6, before: 1, after: 0 }],
          variants: { "tension:tense": "Her heart pounded. Then silence.", "highlights:moved": "Something moved." },
        },
        { at: `${first} ${second}`.length, boxes: [], variants: {} },
      ],
    },
  ],
}
const tension = DIMENSIONS.find((d) => d.name === "tension")
const mood = DIMENSIONS.find((d) => d.name === "mood")
const unsteered = { leads: [], controls: [] }
const steered = (dimension, position) => ({ leads: [], controls: [{ dimension, position, strength: 1 }] })

test("plays the recorded story from its opening, unsteered", async () => {
  const { source } = createDemoText(recording, () => {})
  assert.equal(source.expand(""), opening)
  assert.equal(opening + (await play(source, opening, unsteered)), text)
})

test("steering branches at the next fork into the continuation recorded for it", async () => {
  const notes = []
  const { source } = createDemoText(recording, (note) => notes.push(note))
  assert.equal(await play(source, "The alarm went off, but nobody", steered(tension, 1)), " moved. Her heart pounded. Then silence.")
  assert.equal(await play(source, opening, { leads: [{ before: "", keyword: "Moved", after: "" }], controls: [] }), " nobody moved. Something moved.")
  assert.deepEqual(notes, [undefined, undefined])
})

test("explains steering the recording cannot follow, and goes on with what it has", async () => {
  const notes = []
  const { source } = createDemoText(recording, (note) => notes.push(note))
  assert.equal(await play(source, first, steered(mood, 0)), ` ${second} The door creaked. She ran.`)
  assert.match(notes.at(-1), /not recorded/)
  assert.equal(await play(source, `${first} ${second} The door`, steered(tension, 1)), " creaked. She ran.")
  assert.match(notes.at(-1), /first sentences/)
  assert.equal(await play(source, `${first} Her heart`, steered(tension, 1)), " pounded. Then silence.")
  assert.equal(notes.at(-1), undefined)
  assert.equal(await play(source, `${first} Her heart`, steered(mood, 1)), " pounded. Then silence.")
  assert.match(notes.at(-1), /branches once/)
  const highlightsAndMood = { leads: [{ before: "", keyword: "moved", after: "" }], controls: [{ dimension: mood, position: 1, strength: 0.6 }] }
  assert.equal(await play(source, `${first} Something`, highlightsAndMood), " moved.")
  assert.match(notes.at(-1), /branches once/)
})

test("highlights come from the latest fork the shown text has reached", async () => {
  const { attention } = createDemoText(recording, () => {})
  assert.deepEqual(await Array.fromAsync(attention(`${first} Mara`, new AbortController().signal)), recording.stories[0].forks[0].boxes)
  assert.deepEqual(
    await Array.fromAsync(attention(`The alarm went off,  but nobody moved.  Mara`, new AbortController().signal)),
    recording.stories[0].forks[0].boxes,
  )
  assert.deepEqual(await Array.fromAsync(attention("The alarm", new AbortController().signal)), [])
})

test("scores come from the recording, estimated from shared words where it has none", async () => {
  const { influence, relevance, realization } = createDemoScores(recording)
  const signal = new AbortController().signal
  const strengths = await Array.fromAsync(influence([first, "Nobody moved again, nobody spoke."], { kind: "next sentence", text: second }, signal))
  assert.deepEqual(strengths[0], { index: 0, strength: 0.67 })
  assert.equal(strengths[1].strength, 0)
  const relevant = await Array.fromAsync(relevance({ story: first, tip: second, leads: [{ before: "", keyword: "moved", after: "" }] }, signal))
  assert.deepEqual(relevant, [{ index: 0, relevance: 1 }])
  const delivered = await Array.fromAsync(
    realization({ context: first, sentences: ["Her heart pounded.", "Then silence."], asked: [0, 1], control: "tension: very tense" }, signal),
  )
  assert.deepEqual(delivered, [
    { index: 0, confidence: 0.9 },
    { index: 1, confidence: 0 },
  ])
})

async function play(source, prefix, steering) {
  let played = ""
  for await (const chunk of source.complete(prefix, steering, new AbortController().signal)) played += chunk
  return played
}
