import { LOCAL_SETTINGS_HOST_SCOPE } from '@/runtime/hosts/selection/settings-host-scope'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { MatchComputerSetting } from './MatchComputerSetting'

function LiveSetting(): React.JSX.Element | null {
  const settings = useAppStoreKey('settings')
  return settings ? (
    <SettingsGroup title="Computers">
      <MatchComputerSetting settings={settings} hostScope={LOCAL_SETTINGS_HOST_SCOPE} />
    </SettingsGroup>
  ) : null
}

const paired = ['M5 Max', 'MSI', 'DesktopPC2024'].map((name) => ({
  id: `paired-${name}`,
  name,
  installationId: `installation-${name}`,
  createdAt: 1,
  updatedAt: 1,
  lastUsedAt: null,
  runtimeId: null,
  endpoints: [],
  preferredEndpointId: 'none'
}))

const following = (source: string | null) => ({
  settings: { ...getDefaultSettings('/Users/demo'), settingsMatchSource: source },
  runtimeEnvironments: paired
})

async function openChoices(frame: HTMLElement): Promise<void> {
  frame.querySelector<HTMLButtonElement>('[role="combobox"]')?.click()
  await new Promise((resolve) => setTimeout(resolve, 200))
}

export const separate = defineFixture({
  width: 720,
  store: following(null),
  render: () => <LiveSetting />
})

export const choices = defineFixture({
  width: 720,
  store: following(null),
  render: () => <LiveSetting />,
  interact: openChoices
})

export const offline = defineFixture({
  width: 720,
  store: following('installation-M5 Max'),
  render: () => <LiveSetting />
})

export const offlineNarrow = defineFixture({
  width: 375,
  store: following('installation-M5 Max'),
  render: () => <LiveSetting />
})

export const unpaired = defineFixture({
  width: 720,
  store: following('installation-gone'),
  render: () => <LiveSetting />
})
