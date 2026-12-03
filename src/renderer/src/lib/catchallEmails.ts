// Data layer for the Catchall Email Maker. Builds random, human-looking
// addresses on one domain out of the bundled first-name, last-name and word
// lists. A catchall domain accepts mail for any local part, so the addresses
// only have to be unique and look plausible.

import firstNamesTxt from '../data/firstNames.txt?raw'
import lastNamesTxt from '../data/lastNames.txt?raw'
import wordsTxt from '../data/words.txt?raw'

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

// One entry per line in src/renderer/src/data. Edit those files to change the
// vocabulary; entries must be plain letters to stay valid in an address.
export const FIRST_NAMES = lines(firstNamesTxt)
export const LAST_NAMES = lines(lastNamesTxt)
export const WORDS = lines(wordsTxt)

/**
 * Addresses built per batch. A run larger than this pauses between batches, so
 * the window keeps painting and the run can be stopped.
 */
export const CATCHALL_BATCH_SIZE = 50_000

// Dot-separated labels of letters, digits and inner hyphens, at least two of
// them. Written without lookbehind, which older macOS webviews cannot parse.
const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/

/**
 * Clean up a typed domain: trims, lowercases, and drops a leading "@" or the
 * local part of a pasted address. Returns null when what is left is not a
 * domain.
 */
export function normalizeDomain(input: string): string | null {
  const domain = input.trim().toLowerCase().replace(/^.*@/, '')
  return DOMAIN.test(domain) ? domain : null
}

type Rand = () => number

function pick(list: string[], rand: Rand): string {
  return list[Math.floor(rand() * list.length)]!
}

/** A 2 to 4 digit number, the kind people tack onto a taken username. */
function digits(rand: Rand): string {
  // Length first, then the value, so 2 and 3 digit numbers are as common as
  // 4 digit ones instead of being a tenth of a flat 10..9999 draw.
  const min = 10 ** (1 + Math.floor(rand() * 3))
  return String(min + Math.floor(rand() * 9 * min))
}

// Local-part shapes, picked evenly at random per address.
const PATTERNS: ((rand: Rand) => string)[] = [
  (r) => `${pick(FIRST_NAMES, r)}.${pick(LAST_NAMES, r)}`,
  (r) => `${pick(FIRST_NAMES, r)}${pick(LAST_NAMES, r)}`,
  (r) => `${pick(FIRST_NAMES, r)}_${pick(LAST_NAMES, r)}`,
  (r) => `${pick(FIRST_NAMES, r)}${pick(LAST_NAMES, r)}${digits(r)}`,
  (r) => `${pick(FIRST_NAMES, r)[0]}${pick(LAST_NAMES, r)}${digits(r)}`,
  (r) => `${pick(WORDS, r)}${pick(WORDS, r)}`,
  (r) => `${pick(WORDS, r)}.${pick(FIRST_NAMES, r)}`,
  (r) => `${pick(FIRST_NAMES, r)}${pick(WORDS, r)}${digits(r)}`,
  (r) => `${pick(WORDS, r)}${digits(r)}`
]

function roll(rand: Rand): string {
  return PATTERNS[Math.floor(rand() * PATTERNS.length)]!(rand)
}

// Fresh draws tried for a repeated local part before a counter is appended.
const REROLLS = 20

/** Adds unique random addresses ending in `at` to `emails` until it holds `target`. */
function fill(emails: Set<string>, at: string, target: number, rand: Rand): void {
  while (emails.size < target) {
    let local = roll(rand)
    // The shapes without digits have a few tens of thousands of combinations
    // each. Once those are used up a fresh draw lands on a shape with room,
    // which keeps a long list from filling with counter suffixes.
    for (let tries = 0; tries < REROLLS && emails.has(local + at); tries++) local = roll(rand)
    // A draw that still repeats gets a counter, so the loop ends even when the
    // random source keeps returning the same value.
    const base = local
    for (let n = emails.size; emails.has(local + at); n++) local = `${base}${n}`
    emails.add(local + at)
  }
}

type Options = {
  /**
   * Called after each batch of a run that needs more than one, with the number
   * of addresses built so far. Return false to stop the run early.
   */
  onBatch?: (done: number) => boolean
  /** Replaces Math.random, so tests can replay a sequence. */
  rand?: Rand
}

/**
 * Generate `count` unique random addresses on `domain`, CATCHALL_BATCH_SIZE at
 * a time. Resolves to an empty list when the domain is not valid or `count` is
 * not a whole number of at least 1, and to the addresses built so far when
 * `onBatch` stops the run.
 */
export async function generateCatchallEmails(
  domain: string,
  count: number,
  { onBatch = () => true, rand = Math.random }: Options = {}
): Promise<string[]> {
  const host = normalizeDomain(domain)
  if (!host || !Number.isInteger(count) || count < 1) return []
  // shortcut: the whole list is held in memory, so the webview's memory and
  // collection size limits are the ceiling. Write each batch to disk instead
  // when lists need to grow past that.
  const emails = new Set<string>()
  for (;;) {
    fill(emails, `@${host}`, Math.min(count, emails.size + CATCHALL_BATCH_SIZE), rand)
    if (emails.size >= count || !onBatch(emails.size)) return [...emails]
    // shortcut: a hidden window slows timers to about one per second, so a
    // minimized run crawls. Yield through a MessageChannel if that matters.
    await new Promise((resume) => setTimeout(resume))
  }
}
