import { describe, expect, test } from 'vitest'
import { assertWorkerFitsBudget } from '../../build-plugins/fork-worker-size-allowance'

const ORIGINAL_LIMIT = 2760 * 1024

describe('size limits of background scripts in the fork', () => {
  test("fits the fork's own code on top of a script that fills the original's limit", () => {
    expect(() =>
      assertWorkerFitsBudget('journal-sql-reader-entry', ORIGINAL_LIMIT + 1213, ORIGINAL_LIMIT)
    ).not.toThrow()
  })

  test('still refuses a script that grows by more than that', () => {
    expect(() =>
      assertWorkerFitsBudget('journal-sql-reader-entry', ORIGINAL_LIMIT + 2049, ORIGINAL_LIMIT)
    ).toThrow('worker "journal-sql-reader-entry" static closure is 2828289 bytes (budget 2828288)')
  })
})
