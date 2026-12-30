import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useTranslate } from '@/i18n/use-translate'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import type { ExecutionHostId } from '#shared/execution-host/execution-host'

export function useHostDisplayLabel(hostId: ExecutionHostId): string {
  const t = useTranslate()
  return useAppStoreFields(EXECUTION_HOST_LABEL_FIELDS, (s) =>
    selectExecutionHostDisplayLabel(s, hostId, { t })
  )
}
