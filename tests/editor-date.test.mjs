import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gameLinks, metadataEdits } from '../src/lib/game-editor.ts'

function dateEdit(original, date, comingSoon, restore = []) {
  const editor = { edition: { releaseDate: original }, manualFields: [], defaults: {} }
  const form = new FormData()
  form.set('releaseDate', date)
  if (comingSoon) form.set('comingSoon', 'on')
  return metadataEdits(form, editor, restore, [], gameLinks(editor))
}

test('changing only Coming Soon keeps the provider date text in either direction', () => {
  for (const comingSoon of [false, true]) {
    const date = 'Nov 16, 2004'
    const saved = { date, comingSoon }
    assert.deepEqual(dateEdit(saved, date, !comingSoon), { releaseDate: { date, comingSoon: !comingSoon } })
    assert.deepEqual(dateEdit(saved, date, comingSoon), {})
    assert.deepEqual(dateEdit(saved, date, !comingSoon, ['releaseDate']), { restoreFields: ['releaseDate'] })
  }
})

test('a blank date can still be Coming Soon or cleared separately', () => {
  const saved = { date: 'Nov 16, 2004', comingSoon: false }
  assert.deepEqual(dateEdit(saved, '', true), { releaseDate: { date: '', comingSoon: true } })
  assert.deepEqual(dateEdit(saved, '', false), { releaseDate: { date: '', comingSoon: false } })
  assert.deepEqual(dateEdit(saved, '2004-11-16', false), { releaseDate: { date: '2004-11-16', comingSoon: false } })
})
