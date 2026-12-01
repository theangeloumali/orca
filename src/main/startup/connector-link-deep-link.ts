// orca://<linear|github>/link?t=<result>: a connect trip's "Open Orca", read in main. Kept out of
// src/shared because it checks the result against the cloud contract, which the CLI build cannot reach.
import { CONNECTOR_CONNECT_CODE_PATTERN } from '../../../cloud/packages/connector-contract/src/connect-messages'
import { parseConnectorLinkUrl, type ConnectorLinkDeepLink } from '../../shared/bot-deep-link'
import { IS_ORCA_DEV_APP } from '../../shared/fork/orca-dev-app-flag'

// Orca Dev.app registers only orca-dev://, so its links never open prod Orca.
const CONNECTOR_LINK_SCHEME = IS_ORCA_DEV_APP ? 'orca-dev' : 'orca'

export function parseConnectorLinkDeepLink(value: string): ConnectorLinkDeepLink | null {
  const link = parseConnectorLinkUrl(value, CONNECTOR_LINK_SCHEME)
  return link && CONNECTOR_CONNECT_CODE_PATTERN.test(link.token) ? link : null
}

export function formatConnectorLinkDeepLink({ source, token }: ConnectorLinkDeepLink): string {
  return `${CONNECTOR_LINK_SCHEME}://${source}/link?t=${encodeURIComponent(token)}`
}
