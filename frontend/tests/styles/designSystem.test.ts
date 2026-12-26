import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')

// The app's copy is what ships; design/ is what the owner approved. They change together.
describe('design system', () => {
  it.each(['tokens.css', 'components.css'])('ships the approved %s unchanged', (file) => {
    expect(read(`src/styles/${file}`)).toBe(read(`../design/${file}`))
  })
})
