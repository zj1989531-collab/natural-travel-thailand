import { describe, expect, it } from 'vitest'
import { canAutoApplyAppUpdate } from './app-update-policy'

describe('automatic app updates', () => {
  it.each([
    [false, false, true],
    [true, false, false],
    [false, true, false],
    [true, true, false]
  ])('syncing=%s, protected work open=%s, safe=%s', (syncing, workOpen, expected) => {
    expect(canAutoApplyAppUpdate({ syncing, workOpen })).toBe(expected)
  })
})
