import recordingUrl from "./recording.json?url"
import type { Recording } from "./recording.ts"

/** Fetched as a file of its own, so only the demo downloads it. */
export async function loadRecording(): Promise<Recording> {
  const response = await fetch(recordingUrl)
  if (!response.ok) throw new Error("The recorded demo could not be loaded.")
  return response.json()
}
