import { describe, it, expect } from 'vitest'
import {
  CATCHALL_BATCH_SIZE,
  FIRST_NAMES,
  LAST_NAMES,
  WORDS,
  generateCatchallEmails,
  normalizeDomain
} from './catchallEmails'

/** Deterministic stand-in for Math.random, so a failing case can be replayed. */
function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

describe('bundled name and word lists', () => {
  it('hold only lowercase letters, so every local part is a valid address', () => {
    for (const list of [FIRST_NAMES, LAST_NAMES, WORDS]) {
      expect(list.length).toBeGreaterThan(100)
      expect(list.filter((entry) => !/^[a-z]+$/.test(entry))).toEqual([])
    }
  })
})

describe('normalizeDomain', () => {
  it('accepts a bare domain and lowercases it', () => {
    expect(normalizeDomain('claude.ai')).toBe('claude.ai')
    expect(normalizeDomain('  Mail.Example.CO.UK ')).toBe('mail.example.co.uk')
  })

  it('drops a leading "@" or a whole pasted address', () => {
    expect(normalizeDomain('@claude.ai')).toBe('claude.ai')
    expect(normalizeDomain('someone@claude.ai')).toBe('claude.ai')
  })

  it('rejects text that is not a domain', () => {
    for (const bad of ['', 'claude', 'claude.', '.ai', 'cla ude.ai', '-a.com', 'a-.com', 'a..com'])
      expect(normalizeDomain(bad)).toBeNull()
  })
})

describe('generateCatchallEmails', () => {
  it('returns exactly the requested amount, all unique, all on the domain', async () => {
    const emails = await generateCatchallEmails('claude.ai', 5000, { rand: seeded(1) })
    expect(emails).toHaveLength(5000)
    expect(new Set(emails).size).toBe(5000)
    expect(emails.filter((e) => !/^[a-z0-9]+(?:[._][a-z0-9]+)*@claude\.ai$/.test(e))).toEqual([])
  })

  it('uses the normalized domain', async () => {
    const emails = await generateCatchallEmails(' @Claude.AI ', 3, { rand: seeded(2) })
    expect(emails.every((e) => e.endsWith('@claude.ai'))).toBe(true)
  })

  it('mixes name-only, word and numbered addresses', async () => {
    const emails = await generateCatchallEmails('claude.ai', 500, { rand: seeded(3) })
    const locals = emails.map((e) => e.split('@')[0]!)
    expect(locals.some((l) => /^[a-z]+\.[a-z]+$/.test(l))).toBe(true)
    expect(locals.some((l) => /\d$/.test(l))).toBe(true)
    expect(locals.some((l) => WORDS.some((w) => l.startsWith(w)))).toBe(true)
  })

  it('stays unique and finishes when the random source keeps repeating', async () => {
    const emails = await generateCatchallEmails('claude.ai', 50, { rand: () => 0 })
    expect(new Set(emails).size).toBe(50)
  })

  it('returns nothing for a bad domain or an amount that is not a whole number above 0', async () => {
    expect(await generateCatchallEmails('not a domain', 5)).toEqual([])
    expect(await generateCatchallEmails('claude.ai', 0)).toEqual([])
    expect(await generateCatchallEmails('claude.ai', -3)).toEqual([])
    expect(await generateCatchallEmails('claude.ai', 2.5)).toEqual([])
    expect(await generateCatchallEmails('claude.ai', Infinity)).toEqual([])
  })

  it('builds a run larger than one batch in batches, reporting progress between them', async () => {
    const count = CATCHALL_BATCH_SIZE * 2 + 20_000
    const progress: number[] = []
    const emails = await generateCatchallEmails('claude.ai', count, {
      rand: seeded(4),
      onBatch: (done) => {
        progress.push(done)
        return true
      }
    })
    expect(emails).toHaveLength(count)
    expect(new Set(emails).size).toBe(count)
    expect(progress).toEqual([CATCHALL_BATCH_SIZE, CATCHALL_BATCH_SIZE * 2])
    // Shapes with a separator never carry digits of their own, so digits here
    // would mean the used-up name shapes were numbered instead of redrawn.
    expect(emails.filter((e) => /[._][a-z]+\d/.test(e))).toEqual([])
  })

  it('does not report progress for a run that fits in one batch', async () => {
    let calls = 0
    await generateCatchallEmails('claude.ai', CATCHALL_BATCH_SIZE, {
      rand: seeded(5),
      onBatch: () => {
        calls++
        return true
      }
    })
    expect(calls).toBe(0)
  })

  it('stops early and keeps what was built when onBatch returns false', async () => {
    const emails = await generateCatchallEmails('claude.ai', CATCHALL_BATCH_SIZE * 10, {
      rand: seeded(6),
      onBatch: () => false
    })
    expect(emails).toHaveLength(CATCHALL_BATCH_SIZE)
  })
})
