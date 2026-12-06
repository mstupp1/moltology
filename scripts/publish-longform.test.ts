import { describe, it, expect } from 'vitest'
import { readPackage, resolveLongformSyntheticMedia } from './publish-longform'

describe('publish-longform', () => {
  it('defaults synthetic media disclosure to false and respects CLI overrides', () => {
    expect(resolveLongformSyntheticMedia([])).toBe(false)
    expect(resolveLongformSyntheticMedia(['--episode', 'ep.json', '--dry-run'])).toBe(false)
    expect(resolveLongformSyntheticMedia(['--synthetic-media'])).toBe(true)
    expect(resolveLongformSyntheticMedia(['--synthetic-media', '--no-synthetic-media'])).toBe(false)
    expect(resolveLongformSyntheticMedia(['--no-synthetic-media', '--synthetic-media'])).toBe(true)
  })

  it('parses title, description and tags from youtube.md', () => {
    const pkg = readPackage(`# Title header

## Title

Why Evolution Keeps Inventing Crabs

## Description

A clear description.

## Settings

- Audience: not made for kids.
- Tags: moltology, carcinization, focus.
`)
    expect(pkg).toEqual({
      title: 'Why Evolution Keeps Inventing Crabs',
      description: 'A clear description.',
      tags: ['moltology', 'carcinization', 'focus'],
    })
  })
})
