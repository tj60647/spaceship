import test from "node:test"
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import health from "../api/health.js"

test("health answers 200 when the database answers", async () => {
  const client = new PGlite()
  try {
    const res = await ask("GET", () => drizzle(client))
    assert.equal(res.statusCode, 200)
    assert.deepEqual(JSON.parse(res.body), { ok: true })
    assert.equal(res.headers["Cache-Control"], "no-store")
  } finally {
    await client.close()
  }
})

test("health answers 503 with no detail when the database does not", async () => {
  const unreachable = () => ({
    execute: async () => {
      throw Object.assign(new Error('password authentication failed for user "secret_owner"'), { code: "28P01" })
    },
  })
  const notConfigured = () => {
    throw Object.assign(new Error("Live access is not configured yet."), { status: 503 })
  }
  for (const connect of [unreachable, notConfigured]) {
    const res = await ask("GET", connect)
    assert.equal(res.statusCode, 503)
    assert.equal(res.body, JSON.stringify({ ok: false }))
    assert.equal(res.headers["Cache-Control"], "no-store")
  }
})

test("health refuses methods other than GET and HEAD", async () => {
  const res = await ask("POST", () => assert.fail("the database must not be asked"))
  assert.equal(res.statusCode, 405)
})

async function ask(method, connect) {
  const res = {
    headers: {},
    statusCode: 0,
    body: "",
    setHeader(name, value) {
      this.headers[name] = value
    },
    end(body = "") {
      this.body = body
    },
  }
  const original = console.error
  console.error = () => {}
  try {
    await health({ method, headers: {} }, res, connect)
  } finally {
    console.error = original
  }
  return res
}
