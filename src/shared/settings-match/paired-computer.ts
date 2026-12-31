export function pairedComputerOf<T extends { installationId?: string }>(
  computers: readonly T[],
  installationId: string | null | undefined
): T | undefined {
  const claims = installationId
    ? computers.filter((computer) => computer.installationId === installationId)
    : []
  return claims.length === 1 ? claims[0] : undefined
}
