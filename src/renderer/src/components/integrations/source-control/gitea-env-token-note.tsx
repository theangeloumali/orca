import { Trans } from 'react-i18next'
import { i18n } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'

// Placeholders keep env var names verbatim in every language; tags let translators move them.
const GITEA_ENV_NAMES = { tokenEnv: 'ORCA_GITEA_TOKEN', baseUrlEnv: 'ORCA_GITEA_API_BASE_URL' }
const GITEA_ENV_COMPONENTS = {
  tokenEnv: <span className="font-mono text-[11px]" />,
  baseUrlEnv: <span className="font-mono text-[11px]" />
}

/** An env token is sent only to a known server, so one without a base URL needs the Settings URL. */
export function GiteaTokenNeedsServerUrlNote(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs text-muted-foreground">
      <Trans
        i18n={i18n}
        defaults={t(
          'settings.integrations.gitea.tokenNeedsServerUrlMessage',
          '<tokenEnv>{{tokenEnv}}</tokenEnv> is set. Enter your Gitea server URL below (or set <baseUrlEnv>{{baseUrlEnv}}</baseUrlEnv>) so Orca only sends your token to your Gitea host.',
          GITEA_ENV_NAMES
        )}
        values={GITEA_ENV_NAMES}
        components={GITEA_ENV_COMPONENTS}
      />
    </p>
  )
}
