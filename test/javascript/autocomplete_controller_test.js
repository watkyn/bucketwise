import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"

const source = await readFile(new URL("../../app/javascript/controllers/autocomplete_controller.js", import.meta.url), "utf8")
const { default: AutocompleteController } = await import(`data:text/javascript;base64,${Buffer.from(
  source.replace(/^import .*\n/m, "const Controller = class {};\n")
).toString("base64")}`)

function classList(...initial) {
  const classes = new Set(initial)
  return {
    add: (...names) => names.forEach(name => classes.add(name)),
    remove: (...names) => names.forEach(name => classes.delete(name)),
    contains: name => classes.has(name)
  }
}

function payeeAutocomplete(t) {
  const originalDocument = globalThis.document
  globalThis.document = {
    createElement() { return { classList: classList(), dataset: {}, addEventListener() {} } }
  }
  t.after(() => { globalThis.document = originalDocument })

  const controller = new AutocompleteController()
  controller.keyboardHighlightOnlyValue = true
  controller.prefixMatchValue = true
  controller.itemsValue = ["Zebra Market", "Market Square", "Coffee Shop", "Market Fresh"]
  controller.inputTarget = { value: "MARKET", focus() {} }
  controller.listTarget = {
    classList: classList("hidden"),
    items: [],
    set innerHTML(value) { this.items = [] },
    appendChild(item) { this.items.push(item) },
    querySelectorAll() { return this.items }
  }
  controller.connect()
  controller.search()
  return controller
}

test("payee matches require the typed prefix in order and keep recency order", t => {
  const { items } = payeeAutocomplete(t).listTarget
  assert.deepEqual(items.map(item => item.textContent), ["Market Square", "Market Fresh"])
  for (const item of items) {
    assert.equal(item.classList.contains("bg-yellow-100"), false)
    assert.equal(item.classList.contains("hover:bg-yellow-100"), false)
  }
})

test("payee matching drops a suggestion at the first letter that differs", t => {
  const controller = payeeAutocomplete(t)
  const matchesFor = query => {
    controller.inputTarget.value = query
    controller.search()
    return controller.listTarget.items.map(item => item.textContent)
  }

  assert.deepEqual(matchesFor("mar"), ["Market Square", "Market Fresh"])
  assert.deepEqual(matchesFor("mark"), ["Market Square", "Market Fresh"])
  assert.deepEqual(matchesFor("Markt"), [])
  assert.deepEqual(matchesFor("arket"), [])
})

test("tag-style suggestions still match anywhere in the name", t => {
  const originalDocument = globalThis.document
  globalThis.document = {
    createElement() { return { classList: classList(), dataset: {}, addEventListener() {} } }
  }
  t.after(() => { globalThis.document = originalDocument })

  const controller = new AutocompleteController()
  controller.itemsValue = ["Zebra Market", "Coffee Shop", "Market Square"]
  controller.inputTarget = { value: "market", focus() {} }
  controller.listTarget = {
    classList: classList("hidden"),
    items: [],
    set innerHTML(value) { this.items = [] },
    appendChild(item) { this.items.push(item) },
    querySelectorAll() { return this.items }
  }
  controller.connect()
  controller.search()

  assert.deepEqual(controller.listTarget.items.map(item => item.textContent), ["Zebra Market", "Market Square"])
})

test("payee keyboard navigation starts unselected, then moves from the first match", t => {
  const controller = payeeAutocomplete(t)
  const selected = () => controller.listTarget.items.flatMap((item, index) =>
    item.classList.contains("bg-yellow-100") ? [index] : []
  )
  const press = key => controller.navigate({ key, preventDefault() {} })

  assert.deepEqual(selected(), [])
  press("ArrowDown")
  assert.deepEqual(selected(), [0])
  press("ArrowDown")
  assert.deepEqual(selected(), [1])
  press("ArrowUp")
  assert.deepEqual(selected(), [0])
  controller.search()
  assert.deepEqual(selected(), [])
  press("ArrowDown")
  press("Enter")
  assert.equal(controller.inputTarget.value, "Market Square")
  assert.equal(controller.listTarget.classList.contains("hidden"), true)
})
