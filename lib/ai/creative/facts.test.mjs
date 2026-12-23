import test from "node:test"
import assert from "node:assert/strict"
import { unsupportedClaims } from "./facts.mjs"

test("cream used as a palette color is not treated as an ingredient claim", () => {
  assert.deepEqual(
    unsupportedClaims("Use a muted cream palette and warm shadows.", new Map()),
    [],
  )
})

test("cream presented as a filling remains an unconfirmed ingredient claim", () => {
  assert.deepEqual(
    unsupportedClaims("Show a cream filling.", new Map()),
    ["ingredients:cream"],
  )
})
