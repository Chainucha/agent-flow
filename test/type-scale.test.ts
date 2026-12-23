// Text sizes come from the scale at the top of app.css. A px size anywhere else is how 9px text got in before.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const UI = new URL('../src/ui/', import.meta.url)
const files = readdirSync(UI, { recursive: true }).map((file) => String(file).replaceAll('\\', '/'))
const read = (file: string) => readFileSync(new URL(file, UI), 'utf8')

/** Its one inline size is 12px; the file is being changed elsewhere, so it moves to the scale later. */
const NOT_YET = 'panels/inspector/OutputPanel.tsx'

test('the scale has three sizes, none under 12px', () => {
  const sizes = [...read('styles/app.css').matchAll(/--af-text-\w+: ([\d.]+)px/g)].map((m) => Number(m[1]))
  assert.deepEqual(sizes, [12, 13, 14])
})

test('stylesheets take text sizes from the scale', () => {
  const sheets = files.filter((file) => file.endsWith('.css'))
  assert.ok(sheets.length >= 5)
  for (const file of sheets) {
    // Zoomed far out, a card title is drawn bigger than the scale so it survives the zoom.
    const lines = read(file).split('\n').filter((line) => !line.startsWith('.af-canvas[data-far]'))
    assert.deepEqual(lines.filter((line) => /font(-size)?:[^;]*?\d(px|pt|rem)/.test(line)), [], file)
  }
})

test('components set no text size of their own', () => {
  const components = files.filter((file) => file.endsWith('.tsx') && file !== NOT_YET)
  assert.ok(components.length > 20)
  for (const file of components) assert.doesNotMatch(read(file), /fontSize: ?['"]?\d|text-\[\d/, file)
})
