import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { ClientUiWorkspaceFilterFields } from './client-ui-workspace-filter-fields-params'

// Fork-only sidebar UI fields, kept beside client-ui-params.ts so upstream syncs merge cleanly.
export const ClientUiForkSidebarFields = {
  ...ClientUiWorkspaceFilterFields,
  showWorkspaceHostSections: lazyZodSchema(() => z.boolean().optional()),
  dismissedIdleProjectsKey: lazyZodSchema(() => z.string().nullable().optional()),
  dismissedClientSuggestionsKey: lazyZodSchema(() => z.string().nullable().optional())
}
