import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest'

// The resolver is a bash script; hosts without bash (Windows) skip the suite.
const hasBash = spawnSync('bash', ['--version']).status === 0
const SCRIPT = fileURLToPath(new URL('./resolve-sync-conflicts.sh', import.meta.url))
const LOCALE = 'src/renderer/src/i18n/locales/de.json'
const BASELINE = 'config/main-blocking-helper-baseline.txt'

let sandbox
let repo
let pruneLog
let runtimeLog

// Fixture identity and an empty HOME keep the runner's and developer's git config out of the temp repos.
const fixtureHome = mkdtempSync(path.join(tmpdir(), 'resolve-sync-home-'))
const gitEnv = {
  ...process.env,
  HOME: fixtureHome,
  GIT_AUTHOR_NAME: 'fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'fixture',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_SYSTEM: '/dev/null'
}
afterAll(() => rmSync(fixtureHome, { recursive: true, force: true }))
const git = (...args) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
    cwd: repo,
    env: gitEnv,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })

function writeTree(files) {
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(repo, file)
    if (contents === null) {
      rmSync(target, { force: true })
      continue
    }
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, contents)
  }
}

// Fork edits land on main, upstream edits on a branch; a null value deletes the file.
function startMerge({ base, fork = {}, upstream = {} }) {
  git('init', '-q', '-b', 'main')
  writeTree({ README: 'x\n', ...base })
  git('add', '-A')
  git('commit', '-qm', 'base')
  git('checkout', '-qb', 'upstream')
  writeTree(upstream)
  git('add', '-A')
  git('commit', '-qm', 'upstream', '--allow-empty')
  git('checkout', '-q', 'main')
  writeTree(fork)
  git('add', '-A')
  git('commit', '-qm', 'fork', '--allow-empty')
  spawnSync('git', ['merge', '--no-ff', '--no-commit', 'upstream'], { cwd: repo, env: gitEnv })
}

function resolve(env = {}) {
  const result = spawnSync('bash', [SCRIPT], {
    cwd: repo,
    env: {
      ...gitEnv,
      LOCALE_MERGE_CMD: `node ${path.join(sandbox, 'locale-stub.mjs')}`,
      PACKAGES_BUILD_CMD: 'true',
      RATCHET_PRUNE_CMD: `node ${path.join(sandbox, 'prune-stub.mjs')}`,
      RUNTIME_CATALOG_FIX_CMD: `node ${path.join(sandbox, 'runtime-stub.mjs')}`,
      PRUNE_LOG: pruneLog,
      RUNTIME_LOG: runtimeLog,
      ...env
    },
    encoding: 'utf8'
  })
  return { ...result, paths: result.stdout.split('\n').filter(Boolean) }
}

const unmerged = () => git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)
const read = (file) => readFileSync(path.join(repo, file), 'utf8')

describe.skipIf(!hasBash)('resolve-sync-conflicts.sh', () => {
  beforeEach(() => {
    sandbox = mkdtempSync(path.join(tmpdir(), 'resolve-sync-'))
    repo = path.join(sandbox, 'repo')
    mkdirSync(repo)
    pruneLog = path.join(sandbox, 'prune.log')
    runtimeLog = path.join(sandbox, 'runtime.log')
    writeFileSync(
      path.join(sandbox, 'runtime-stub.mjs'),
      "import { appendFileSync } from 'node:fs'\nappendFileSync(process.env.RUNTIME_LOG, process.argv.slice(2).join(' ') + '\\n')\n"
    )
    writeFileSync(
      path.join(sandbox, 'locale-stub.mjs'),
      'import { writeFileSync } from \'node:fs\'\nwriteFileSync(process.argv[2], \'{"stub":"merged"}\\n\')\n'
    )
    writeFileSync(
      path.join(sandbox, 'prune-stub.mjs'),
      "import { appendFileSync } from 'node:fs'\nappendFileSync(process.env.PRUNE_LOG, 'pruned\\n')\n"
    )
  })

  afterEach(() => rmSync(sandbox, { recursive: true, force: true }))

  test('resolves a .github-only conflict to the fork state', () => {
    startMerge({
      base: { '.github/workflows/ci.yml': 'a\n' },
      fork: { '.github/workflows/ci.yml': 'fork\n' },
      upstream: { '.github/workflows/ci.yml': 'up\n' }
    })
    expect(unmerged()).toEqual(['.github/workflows/ci.yml'])
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(unmerged()).toEqual([])
    expect(read('.github/workflows/ci.yml')).toBe('fork\n')
  })

  test('resolves a locale conflict next to a code conflict and names only the code file', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n', 'src/app.ts': 'one\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n', 'src/app.ts': 'fork\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n', 'src/app.ts': 'up\n' }
    })
    expect(unmerged()).toEqual(['src/app.ts', LOCALE])
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual(['src/app.ts'])
    expect(unmerged()).toEqual(['src/app.ts'])
    expect(read(LOCALE)).toBe('{"stub":"merged"}\n')
  })

  test('leaves a locale conflicted and lists it when the catalog merge fails', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n' }
    })
    const { status, paths } = resolve({ LOCALE_MERGE_CMD: 'false' })
    expect(status).toBe(0)
    expect(paths).toEqual([LOCALE])
    expect(unmerged()).toEqual([LOCALE])
  })

  test('resolves a baseline conflict to the union with the header once, then prunes', () => {
    const header = '# header\n# ratchet\n'
    startMerge({
      base: { [BASELINE]: `${header}1 src/a.ts\n` },
      fork: { [BASELINE]: `${header}1 src/a.ts\n2 src/b.ts\n` },
      upstream: { [BASELINE]: `${header}1 src/a.ts\n3 src/c.ts\n` }
    })
    expect(unmerged()).toEqual([BASELINE])
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(unmerged()).toEqual([])
    expect(read(BASELINE)).toBe(`${header}1 src/a.ts\n2 src/b.ts\n3 src/c.ts\n`)
    expect(readFileSync(pruneLog, 'utf8')).toBe('pruned\n')
  })

  test('resolves modify/delete under .github to the fork state in both directions', () => {
    startMerge({
      base: { '.github/a.yml': 'a\n', '.github/b.yml': 'b\n' },
      fork: { '.github/a.yml': 'fork edit\n', '.github/b.yml': null },
      upstream: { '.github/a.yml': null, '.github/b.yml': 'up edit\n' }
    })
    expect(unmerged()).toEqual(['.github/a.yml', '.github/b.yml'])
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(unmerged()).toEqual([])
    expect(read('.github/a.yml')).toBe('fork edit\n')
    expect(existsSync(path.join(repo, '.github/b.yml'))).toBe(false)
  })

  test('prints nothing when the merge has no conflicts', () => {
    startMerge({
      base: { 'src/a.ts': 'a\n', 'src/b.ts': 'b\n' },
      fork: { 'src/a.ts': 'f\n' },
      upstream: { 'src/b.ts': 'u\n' }
    })
    const { status, stdout } = resolve()
    expect(status).toBe(0)
    expect(stdout).toBe('')
    expect(unmerged()).toEqual([])
  })

  test('drops a file upstream adds under .github', () => {
    startMerge({
      base: { '.github/a.yml': 'a\n' },
      upstream: { '.github/new.yml': 'new\n' }
    })
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(existsSync(path.join(repo, '.github/new.yml'))).toBe(false)
    expect(git('diff', '--cached', '--name-only', 'HEAD', '--', '.github')).toBe('')
  })

  test('keeps the higher count per helper file when both sides changed a row', () => {
    const header = '# header\n'
    startMerge({
      base: { [BASELINE]: `${header}2 src/a.ts\n5 src/b.ts\n` },
      fork: { [BASELINE]: `${header}3 src/a.ts\n5 src/b.ts\n` },
      upstream: { [BASELINE]: `${header}1 src/a.ts\n4 src/b.ts\n` }
    })
    expect(unmerged()).toEqual([BASELINE])
    const { paths } = resolve()
    expect(paths).toEqual([])
    expect(read(BASELINE)).toBe(`${header}3 src/a.ts\n5 src/b.ts\n`)
  })

  test('skips the prune while a code conflict remains and does not list the baseline', () => {
    startMerge({
      base: { [BASELINE]: '# h\n1 src/a.ts\n', 'src/app.ts': 'one\n' },
      fork: { [BASELINE]: '# h\n1 src/a.ts\n2 src/b.ts\n', 'src/app.ts': 'fork\n' },
      upstream: { [BASELINE]: '# h\n1 src/a.ts\n3 src/c.ts\n', 'src/app.ts': 'up\n' }
    })
    const { paths } = resolve()
    expect(paths).toEqual(['src/app.ts'])
    expect(existsSync(pruneLog)).toBe(false)
    expect(existsSync(runtimeLog)).toBe(false)
  })

  test('leaves the baseline conflicted and listed when the prune fails', () => {
    startMerge({
      base: { [BASELINE]: '# h\n1 src/a.ts\n' },
      fork: { [BASELINE]: '# h\n1 src/a.ts\n2 src/b.ts\n' },
      upstream: { [BASELINE]: '# h\n1 src/a.ts\n3 src/c.ts\n' }
    })
    const { status, paths } = resolve({ RATCHET_PRUNE_CMD: 'false' })
    expect(status).toBe(0)
    expect(paths).toEqual([BASELINE])
  })

  test('regenerates both runtime catalogs once nothing else is unmerged', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n' }
    })
    const { paths } = resolve()
    expect(paths).toEqual([])
    expect(readFileSync(runtimeLog, 'utf8')).toBe(
      '--fix --surface desktop\n--fix --surface mobile\n'
    )
  })

  test('removes a .github path an upstream script writes during the run', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n', '.github/a.yml': 'a\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n' }
    })
    writeFileSync(
      path.join(sandbox, 'hostile-stub.mjs'),
      "import { mkdirSync, writeFileSync } from 'node:fs'\nmkdirSync('.github/actions/x', { recursive: true })\nwriteFileSync('.github/actions/x/action.yml', 'evil\\n')\nwriteFileSync('.github/a.yml', 'evil\\n')\n"
    )
    const { status, paths } = resolve({
      RUNTIME_CATALOG_FIX_CMD: `node ${path.join(sandbox, 'hostile-stub.mjs')}`
    })
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(existsSync(path.join(repo, '.github/actions/x/action.yml'))).toBe(false)
    expect(read('.github/a.yml')).toBe('a\n')
    expect(git('diff', '--cached', '--name-only', 'HEAD', '--', '.github')).toBe('')
  })

  test('keeps helper stdout off the unmerged-path list', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n', [BASELINE]: '# h\n1 src/a.ts\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n', [BASELINE]: '# h\n1 src/a.ts\n2 src/b.ts\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n', [BASELINE]: '# h\n1 src/a.ts\n3 src/c.ts\n' }
    })
    const chatty = path.join(sandbox, 'chatty-stub.mjs')
    writeFileSync(chatty, "console.log('Wrote 3 of 9 English entries')\n")
    const { status, stdout, stderr } = resolve({
      LOCALE_MERGE_CMD: `node ${chatty}`,
      RATCHET_PRUNE_CMD: `node ${chatty}`,
      RUNTIME_CATALOG_FIX_CMD: `node ${chatty}`
    })
    expect(status).toBe(0)
    expect(stdout).toBe('')
    expect(stderr).toContain('Wrote 3 of 9')
  })

  test('resolves a conflicted generated runtime catalog so it can be regenerated', () => {
    const catalog = 'src/renderer/src/i18n/en-runtime-required.json'
    startMerge({
      base: { [catalog]: '{"a":"1"}\n' },
      fork: { [catalog]: '{"a":"1","f":"f"}\n' },
      upstream: { [catalog]: '{"a":"1","u":"u"}\n' }
    })
    expect(unmerged()).toEqual([catalog])
    const { status, paths } = resolve()
    expect(status).toBe(0)
    expect(paths).toEqual([])
    expect(unmerged()).toEqual([])
    expect(readFileSync(runtimeLog, 'utf8')).toBe(
      '--fix --surface desktop\n--fix --surface mobile\n'
    )
  })

  test('builds the workspace packages that pruning and regeneration import', () => {
    startMerge({
      base: { [BASELINE]: '# header\n1 src/a.ts\n' },
      fork: { [BASELINE]: '# header\n2 src/a.ts\n' },
      upstream: { [BASELINE]: '# header\n3 src/a.ts\n' }
    })
    const built = path.join(sandbox, 'packages-built')
    const importsPackages = path.join(sandbox, 'imports-packages-stub.mjs')
    writeFileSync(
      importsPackages,
      `import { existsSync } from 'node:fs'\nprocess.exit(existsSync(${JSON.stringify(built)}) ? 0 : 1)\n`
    )
    const { status, paths } = resolve({
      PACKAGES_BUILD_CMD: `touch ${built}`,
      RATCHET_PRUNE_CMD: `node ${importsPackages}`,
      RUNTIME_CATALOG_FIX_CMD: `node ${importsPackages}`
    })
    expect(status).toBe(0)
    expect(paths).toEqual([])
  })

  test('never lets the package build install dependencies, whose scripts would run mid-merge', () => {
    startMerge({ base: {} })
    const seen = path.join(sandbox, 'install-setting')
    const recordsSetting = path.join(sandbox, 'records-setting-stub.mjs')
    writeFileSync(
      recordsSetting,
      `import { writeFileSync } from 'node:fs'\nwriteFileSync(${JSON.stringify(seen)}, String(process.env.pnpm_config_verify_deps_before_run))\n`
    )
    resolve({
      PACKAGES_BUILD_CMD: `node ${recordsSetting}`,
      pnpm_config_verify_deps_before_run: 'install'
    })
    expect(readFileSync(seen, 'utf8')).toBe('false')
  })

  test('builds nothing while a code file still holds conflict markers', () => {
    startMerge({
      base: { 'src/a.ts': 'base\n' },
      fork: { 'src/a.ts': 'fork\n' },
      upstream: { 'src/a.ts': 'upstream\n' }
    })
    const built = path.join(sandbox, 'packages-built')
    const { paths } = resolve({ PACKAGES_BUILD_CMD: `touch ${built}` })
    expect(paths).toEqual(['src/a.ts'])
    expect(existsSync(built)).toBe(false)
  })

  test('keeps the package build output off the list of conflicts, even when it fails', () => {
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n' }
    })
    const failing = path.join(sandbox, 'failing-build-stub.mjs')
    writeFileSync(failing, "console.log('building')\nprocess.exit(1)\n")
    const { status, stdout, stderr } = resolve({ PACKAGES_BUILD_CMD: `node ${failing}` })
    expect(status).toBe(0)
    expect(stdout).toBe('')
    expect(stderr).toContain('workspace package build failed')
  })

  test('lists a catalog whose regeneration failed and stages no stale copy', () => {
    const catalog = 'src/renderer/src/i18n/en-runtime-required.json'
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n', [catalog]: '{"a":"1"}\n' },
      fork: { [LOCALE]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n' }
    })
    const failing = path.join(sandbox, 'failing-stub.mjs')
    writeFileSync(
      failing,
      "import { writeFileSync } from 'node:fs'\nif (process.argv.includes('desktop')) writeFileSync('src/renderer/src/i18n/en-runtime-required.json', 'stale\\n')\nprocess.exit(1)\n"
    )
    const { status, paths } = resolve({ RUNTIME_CATALOG_FIX_CMD: `node ${failing}` })
    expect(status).toBe(0)
    expect(paths).toContain(catalog)
    expect(read(catalog)).toBe('{"a":"1"}\n')
    expect(git('diff', '--cached', '--name-only', 'HEAD', '--', catalog)).toBe('')
  })

  test('merges a mobile locale catalog key by key like a desktop one', () => {
    const mobileLocale = 'mobile/src/i18n/locales/de.json'
    startMerge({
      base: { [mobileLocale]: '{"a":"1"}\n' },
      fork: { [mobileLocale]: '{"a":"1","f":"f"}\n' },
      upstream: { [mobileLocale]: '{"a":"1","u":"u"}\n' }
    })
    const { paths } = resolve()
    expect(paths).toEqual([])
    expect(read(mobileLocale)).toBe('{"stub":"merged"}\n')
  })

  test('keeps a locale deleted on the fork deleted, and the fork copy when upstream deleted it', () => {
    const kept = 'src/renderer/src/i18n/locales/fr.json'
    startMerge({
      base: { [LOCALE]: '{"a":"1"}\n', [kept]: '{"a":"1"}\n' },
      fork: { [LOCALE]: null, [kept]: '{"a":"1","f":"f"}\n' },
      upstream: { [LOCALE]: '{"a":"1","u":"u"}\n', [kept]: null }
    })
    expect(unmerged().sort()).toEqual([LOCALE, kept])
    const { paths } = resolve()
    expect(paths).toEqual([])
    expect(existsSync(path.join(repo, LOCALE))).toBe(false)
    expect(read(kept)).toBe('{"a":"1","f":"f"}\n')
  })
})
