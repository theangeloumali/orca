import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { contrastRatio, mix } from '#shared/color/rgba-contrast'
import { SIDEBAR_CONTRAST_THEMES } from '#shared/execution-host/host-tint-contrast'
import {
  builtInThemeTokens,
  cssRuleBody,
  mutedTextLiftPercent,
  parseColor,
  type Tokens
} from '../../../../assets/main-css-tokens.test-fixture'

const AA_BODY_TEXT = 4.5
const AA_GRAPHICS = 3
const FAINTEST_TIME_PERCENT = 70
const LABEL_FILL_PERCENT = 15
const TONES = ['open', 'working', 'needs-you', 'failed'] as const
const toneCss = readFileSync(
  new URL('../../../../assets/activity-tone.css', import.meta.url),
  'utf8'
)
const LIT = '.activity-row:has([data-activity-tone])'
const SELECTED = ".activity-row[data-worktree-card-active='primary']"

function fillPercent(tokens: Tokens, place: 'project' | 'workspace'): number {
  return Number.parseInt(tokens.get(`--activity-${place}-fill`) ?? '', 10)
}

function labelTonePercent(row: string): number {
  return Number(/--activity-label-share: (\d+)%/.exec(cssRuleBody(toneCss, row))?.[1])
}

describe('activity colors', () => {
  it.each(TONES)('paints %s rows from its own token', (tone) => {
    expect(cssRuleBody(toneCss, `.activity-row:has([data-activity-tone='${tone}'])`)).toContain(
      `--activity-color: var(--activity-${tone})`
    )
  })

  it('fills a project row more strongly than the workspaces in it', () => {
    for (const dark of [false, true]) {
      const tokens = builtInThemeTokens(dark)
      expect(fillPercent(tokens, 'project')).toBeGreaterThan(fillPercent(tokens, 'workspace'))
    }
  })

  describe.each([
    ['light', false],
    ['dark', true]
  ] as const)('%s theme', (_name, dark) => {
    const tokens = builtInThemeTokens(dark)
    const { surface, foreground, selected } = SIDEBAR_CONTRAST_THEMES[dark ? 1 : 0]
    const colorOf = (tone: string) => parseColor(tokens.get(`--activity-${tone}`) ?? '', tokens)
    const selectedSurface = mix(foreground, surface, selected[3] * 100)
    const fills = TONES.flatMap((tone) => [
      mix(colorOf(tone), surface, fillPercent(tokens, 'project')),
      mix(colorOf(tone), surface, fillPercent(tokens, 'workspace')),
      mix(colorOf(tone), selectedSurface, fillPercent(tokens, 'workspace'))
    ])

    it('keeps muted text readable on every fill, selected rows included', () => {
      const muted = mix(foreground, surface, mutedTextLiftPercent(cssRuleBody(toneCss, LIT)))
      const ratios = fills.map((fill) => contrastRatio(muted, fill))
      expect(Math.min(...ratios)).toBeGreaterThanOrEqual(AA_BODY_TEXT)
    })

    it('keeps times readable on every fill, selected rows included', () => {
      expect(toneCss).toContain("[class*='text-muted-foreground/70']")
      const ratios = fills.map((fill) =>
        contrastRatio(mix(foreground, fill, FAINTEST_TIME_PERCENT), fill)
      )
      expect(Math.min(...ratios)).toBeGreaterThanOrEqual(AA_BODY_TEXT)
    })

    it.each([
      ['needs', 'needs-you'],
      ['failed', 'failed']
    ])('keeps the %s label readable on its own row', (slot, tone) => {
      expect(cssRuleBody(toneCss, `${LIT} [data-worktree-card-slot='${slot}']`)).toContain(
        `var(--activity-${tone}) var(--activity-label-share)`
      )
      const ratios = [
        { row: surface, share: labelTonePercent('.activity-row') },
        { row: selectedSurface, share: labelTonePercent(SELECTED) }
      ].map(({ row, share }) => {
        const text = mix(colorOf(tone), foreground, share)
        const fill = mix(colorOf(tone), row, fillPercent(tokens, 'workspace'))
        return contrastRatio(text, mix(text, fill, LABEL_FILL_PERCENT))
      })
      expect(Math.min(...ratios)).toBeGreaterThanOrEqual(AA_BODY_TEXT)
    })

    it('keeps every state icon visible on every fill', () => {
      const ratios = TONES.flatMap((tone) =>
        fills.map((fill) => contrastRatio(colorOf(tone), fill))
      )
      expect(Math.min(...ratios)).toBeGreaterThanOrEqual(AA_GRAPHICS)
    })
  })
})
