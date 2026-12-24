import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextRow } from '../src/ui/state/use-row-keys.ts'

const rows = ['a', 'b', 'c']

test('arrow keys move one row and stop at both ends', () => {
  assert.deepEqual([nextRow(rows, 'a', 'ArrowDown'), nextRow(rows, 'c', 'ArrowDown'), nextRow(rows, 'b', 'ArrowUp'), nextRow(rows, 'a', 'ArrowUp')], ['b', 'c', 'a', 'a'])
})

test('Home and End jump', () => {
  assert.deepEqual([nextRow(rows, 'c', 'Home'), nextRow(rows, 'a', 'End')], ['a', 'c'])
})

test('other keys, and rows that are gone, are left alone', () => {
  assert.deepEqual([nextRow(rows, 'a', 'Enter'), nextRow(rows, 'gone', 'ArrowDown'), nextRow([], 'a', 'End')], [null, null, null])
})
