const FORK_CODE_ALLOWANCE_BYTES = 2 * 1024

export function assertWorkerFitsBudget(
  workerName: string,
  workerBytes: number,
  originalBudgetBytes: number
): void {
  const budgetBytes = originalBudgetBytes + FORK_CODE_ALLOWANCE_BYTES
  if (workerBytes > budgetBytes) {
    throw new Error(
      `[main-chunk-budget-guard] worker "${workerName}" static closure is ` +
        `${workerBytes} bytes (budget ${budgetBytes})`
    )
  }
}
