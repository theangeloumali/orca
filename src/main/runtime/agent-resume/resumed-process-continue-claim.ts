import type { AgentPromptBinding } from '../terminal/input/agent-prompt-receipts'

const continuedProcesses = new Set<string>()

export function claimResumedProcessContinue({
  ptyId,
  processIncarnation
}: Pick<AgentPromptBinding, 'ptyId' | 'processIncarnation'>): boolean {
  const resumedProcess = `${ptyId}\n${processIncarnation}`
  if (continuedProcesses.has(resumedProcess)) {
    return false
  }
  continuedProcesses.add(resumedProcess)
  return true
}
