import { sql } from "drizzle-orm"
import { db } from "../server/db.js"
import { json } from "../server/http.js"

// Asked every two hours by .github/workflows/heartbeat.yml. Pages render without the database, so the homepage stays 200
// while sign-in is broken; this route turns that into a 503. No sign-in, no detail in the body: the status code is the answer.
// `select 1` rather than a table read, so a migration cannot make it fail.
export default async function health(req, res, connect = db) {
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, { ok: false })
  try {
    await connect().execute(sql`select 1`)
    json(res, 200, { ok: true })
  } catch (error) {
    console.error("health check failed:", error?.code ?? (error?.status ? "not configured" : "unknown"))
    json(res, 503, { ok: false })
  }
}
