import test from 'node:test'
import assert from 'node:assert/strict'
import { get } from 'svelte/store'
import { createTheme } from '../src/lib/theme.ts'

function browser(t) {
  const previous = { window: globalThis.window, document: globalThis.document }
  const storage = new Map()
  const system = Object.assign(new EventTarget(), { matches: true })
  const meta = {}
  const root = { classList: { toggle: (name, enabled) => { root[name] = enabled } } }
  globalThis.document = { documentElement: root, querySelector: () => meta }
  globalThis.window = {
    matchMedia: () => system,
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
  }
  const controller = new AbortController()
  t.after(() => { controller.abort(); Object.assign(globalThis, previous) })
  return { storage, system, root, meta, signal: controller.signal }
}

test('unchecking Use System keeps the current color until the switch or system checkbox is used', t => {
  const { storage, system, root, meta, signal } = browser(t)
  const theme = createTheme()
  theme.watch(signal)
  assert.equal(get(theme).manual, false)
  assert.equal(root.light, true)
  theme.useSystem(false)
  assert.equal(storage.get('nerdhub-light'), 'true')
  system.matches = false
  system.dispatchEvent(new Event('change'))
  assert.equal(root.light, true)
  assert.equal(meta.content, '#f8f6f1')
  theme.useSystem(true)
  assert.equal(storage.has('nerdhub-light'), false)
  assert.equal(root.light, false)
  assert.equal(meta.content, '#0c1120')
  system.matches = true
  system.dispatchEvent(new Event('change'))
  assert.equal(root.light, true)
  theme.toggle()
  assert.equal(storage.get('nerdhub-light'), 'false')
  const restored = createTheme()
  restored.watch(signal)
  assert.equal(get(restored).light, false)
  assert.equal(get(restored).manual, true)
})

test('the navbar opt-in survives reloads for one member only and accepts only a saved boolean', async t => {
  const { storage, signal } = browser(t)
  const theme = createTheme()
  const member = new AbortController()
  await theme.selectMember('first-member', member.signal)
  assert.equal(get(theme).inNavigation, false)
  theme.showInNavigation(true)
  assert.equal(get(theme).inNavigation, true)
  const [key] = storage.keys()
  assert.ok(!key.includes('first-member'))
  member.abort()
  assert.equal(get(theme).inNavigation, undefined)
  await theme.selectMember('another-member', signal)
  assert.equal(get(theme).inNavigation, false)
  const restored = createTheme()
  await restored.selectMember('first-member', signal)
  assert.equal(get(restored).inNavigation, true)
  storage.set(key, '"true"')
  const invalid = createTheme()
  await invalid.selectMember('first-member', signal)
  assert.equal(get(invalid).inNavigation, false)
})

test('a superseded preference lookup cannot restore a signed-out member’s navbar', async t => {
  browser(t)
  const theme = createTheme()
  const member = new AbortController()
  const loading = theme.selectMember('first-member', member.signal)
  member.abort()
  await loading
  assert.equal(get(theme).inNavigation, undefined)
})

test('blocked storage and missing color scheme support still allow changes during a visit', async t => {
  const { root, signal } = browser(t)
  globalThis.window = { get localStorage() { throw Error('blocked') } }
  const theme = createTheme()
  theme.watch(signal)
  await theme.selectMember('first-member', signal)
  theme.showInNavigation(true)
  assert.equal(get(theme).inNavigation, true)
  theme.toggle()
  assert.equal(root.light, true)
  theme.useSystem(true)
  assert.equal(root.light, false)
})
