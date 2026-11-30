import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, it } from 'node:test'

// Codemagic build on main@675e81f failed in `npm run cap:sync`: next/font/google
// could not reach fonts.googleapis.com. Fonts are now self-hosted so the iOS
// web build never needs the network for fonts.

const layout = readFileSync('src/app/layout.tsx', 'utf8')

describe('self-hosted fonts', () => {
  it('layout uses next/font/local, never next/font/google', () => {
    assert.doesNotMatch(layout, /from ['"]next\/font\/google['"]/)
    assert.ok(layout.includes('from "next/font/local"'))
  })
  it('keeps the CSS variable names used by globals.css', () => {
    assert.ok(layout.includes('variable: "--font-hanken"'))
    assert.ok(layout.includes('variable: "--font-jetbrains"'))
    const css = readFileSync('src/app/globals.css', 'utf8')
    assert.ok(css.includes('var(--font-hanken)'))
    assert.ok(css.includes('var(--font-jetbrains)'))
  })
  it('ships the woff2 files and their OFL licenses', () => {
    for (const f of ['HankenGrotesk-Variable-latin.woff2', 'JetBrainsMono-Variable-latin.woff2']) {
      const p = `src/app/fonts/${f}`
      assert.ok(existsSync(p), p)
      assert.equal(readFileSync(p).subarray(0, 4).toString('latin1'), 'wOF2')
      assert.ok(statSync(p).size > 10_000)
      assert.ok(layout.includes(`./fonts/${f}`))
    }
    for (const f of ['OFL-HankenGrotesk.txt', 'OFL-JetBrainsMono.txt']) {
      assert.match(readFileSync(`src/app/fonts/${f}`, 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/)
    }
  })
})
