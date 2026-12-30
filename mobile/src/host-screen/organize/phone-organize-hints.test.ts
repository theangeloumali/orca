import { afterEach, describe, expect, it } from 'vitest'
import { toRuntimeExecutionHostId } from '../../../../src/shared/execution-host/execution-host'
import { getRepoRowIdentitiesKey } from '../../../../src/shared/project/catalog/idle-hint-dismissal'
import type { SectionRepo, Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { mobileI18n, translate } from '../../i18n/mobile-i18n'
import japanese from '../../i18n/locales/ja.json'
import russian from '../../i18n/locales/ru.json'
import { buildClientHint, buildIdleHint, idleHintTitle } from './phone-organize-hints'
import { worktreeRow } from '../../test-support/worktree-row-fixture'

const DAY = 24 * 60 * 60 * 1000
const NOW = 100 * DAY
const repo = (id: string, extra: Partial<SectionRepo> = {}): SectionRepo => ({
  id,
  displayName: id,
  path: `/Users/me/code/${id}`,
  addedAt: 0,
  ...extra
})
const row = (repoId: string, lastActivityAt: number): Worktree =>
  worktreeRow({ repoId, worktreeId: `${repoId}::w`, lastActivityAt })

describe('buildIdleHint', () => {
  it('offers projects untouched for 30 days or more', () => {
    const hint = buildIdleHint([repo('old'), repo('busy')], [row('busy', NOW - DAY)], NOW, null)
    expect(hint?.repos.map((r) => r.id)).toEqual(['old'])
  })

  it('never offers an archived project or a just-added one', () => {
    const hint = buildIdleHint(
      [repo('archived', { hiddenAt: 1 }), repo('new', { addedAt: NOW - DAY })],
      [],
      NOW,
      null
    )
    expect(hint).toBeNull()
  })

  it('leaves out projects on a paired server, whose activity this desktop may not list', () => {
    const onServer = repo('server', { executionHostId: toRuntimeExecutionHostId('env-1') })
    expect(buildIdleHint([onServer], [], NOW, null)).toBeNull()
  })

  it('offers nothing before the workspace rows arrive', () => {
    expect(buildIdleHint([repo('busy')], null, NOW, null)).toBeNull()
  })

  it('stays quiet once the same idle set was dismissed', () => {
    const idle = [repo('old')]
    expect(buildIdleHint(idle, [], NOW, getRepoRowIdentitiesKey(idle))).toBeNull()
  })
})

describe('idleHintTitle', () => {
  afterEach(() => mobileI18n.changeLanguage('en'))

  it.each([
    ['ru', russian, '1 проект без активности 30+ дн.', '5 проектов без активности 30+ дн.'],
    [
      'ja',
      japanese,
      '1 件のプロジェクトが 30 日以上アイドル状態',
      '5 件のプロジェクトが 30 日以上アイドル状態'
    ]
  ])('counts projects the way %s does', async (locale, catalog, one, five) => {
    mobileI18n.addResourceBundle(locale, 'translation', catalog)
    await mobileI18n.changeLanguage(locale)
    expect(idleHintTitle(translate, 1)).toBe(one)
    expect(idleHintTitle(translate, 5)).toBe(five)
  })

  it('names a single project in English', () => {
    expect(idleHintTitle(translate, 1)).toBe('1 project idle for 30+ days')
  })
})

describe('buildClientHint', () => {
  const work = (id: string) => repo(id, { path: `/Users/me/Work/Acme/${id}` })

  it("suggests a client's group once three of its projects are ungrouped", () => {
    const hint = buildClientHint([work('a'), work('b'), work('c')], [], null, () => true)
    expect(hint?.suggestions.map((s) => [s.clientName, s.projects.length])).toEqual([['Acme', 3]])
  })

  it('skips machines the phone cannot file projects on', () => {
    expect(buildClientHint([work('a'), work('b'), work('c')], [], null, () => false)).toBeNull()
  })
})
