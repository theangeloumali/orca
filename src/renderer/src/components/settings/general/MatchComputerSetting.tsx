import { useMemo } from 'react'
import { usePairedServerHosts } from '@/components/bots/hosts/use-paired-server-client-mentions'
import { HostRowIcon } from '@/components/host-picker/host-row-icon'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { SettingsHostScope } from '@/runtime/hosts/selection/settings-host-scope'
import {
  useComputersPairedWith,
  useMainComputer,
  useSettingsMatchStatus
} from '@/runtime/settings-match/settings-match'
import type { SettingsMatchStatus } from '@/runtime/settings-match/settings-match-follower'
import { appStoreActions } from '@/store/actions'
import { useRuntimeHostStatusSelector } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getLocalExecutionHostLabel,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { getHostDisplayLabelOverrides } from '#shared/execution-host/host-setting-overrides'
import type { GlobalSettings } from '#shared/settings/global-settings-types'
import { pairedComputerOf } from '#shared/settings-match/paired-computer'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { SettingsSearchableSelect } from '../form-controls/SettingsSearchableSelect'
import {
  getHostSettingUnsupportedNote,
  getHostSettingUpdateFailedMessage,
  useHostSetting,
  useSettingsHostLabel
} from '../host-scope/use-host-setting'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { GENERAL_SETTING_ANCHORS } from './general-setting-anchors'
import { getMatchComputerSearchEntry } from './match-computer-search'

const NO_COMPUTER = '__none__'

type ComputerChoice = { installationId: string; hostId: ExecutionHostId; label: string }

function useComputerChoices(settings: GlobalSettings, picked: ExecutionHostId): ComputerChoice[] {
  const environments = useAppStoreKey('runtimeEnvironments')
  const showsAnother = picked !== LOCAL_EXECUTION_HOST_ID
  const ownInstallation =
    usePairedServerHosts(showsAnother).get(LOCAL_EXECUTION_HOST_ID)?.installationId ?? null
  return useMemo(() => {
    const labels = getHostDisplayLabelOverrides(settings)
    const paired = environments.flatMap(({ id, name, installationId }) => {
      const hostId = toRuntimeExecutionHostId(id)
      return installationId && pairedComputerOf(environments, installationId)
        ? [{ installationId, hostId, label: labels.get(hostId) ?? name ?? installationId }]
        : []
    })
    const own: ComputerChoice[] = ownInstallation
      ? [
          {
            installationId: ownInstallation,
            hostId: LOCAL_EXECUTION_HOST_ID,
            label: labels.get(LOCAL_EXECUTION_HOST_ID) ?? getLocalExecutionHostLabel()
          }
        ]
      : []
    return [...own, ...paired].filter(({ hostId }) => hostId !== picked)
  }, [environments, ownInstallation, picked, settings])
}

function matchNote(status: SettingsMatchStatus, host: string, t: Translate): string {
  switch (status) {
    case 'matching':
      return t('settings.general.matchComputer.matching', 'Matching with {{host}}…', { host })
    case 'matched':
      return t(
        'settings.general.matchComputer.matched',
        'Matched with {{host}}. Change these settings there.',
        { host }
      )
    case 'outdated':
      return t('settings.general.matchComputer.outdated', 'Update Orca on {{host}} to use this.', {
        host
      })
    case 'copies-another':
      return t(
        'settings.general.matchComputer.copiesAnother',
        '{{host}} copies its settings from another computer. Choose that one.',
        { host }
      )
    case 'failed':
      return t(
        'settings.general.matchComputer.failed',
        "Couldn't copy the settings from {{host}}. Orca tries again when {{host}} reconnects or a setting changes there.",
        { host }
      )
  }
}

function OwnMatchNote({ source, host }: { source: string; host: string | null }): string {
  const t = useTranslate()
  const status = useSettingsMatchStatus()
  const { reachable } = useMainComputer(source)
  if (host === null) {
    return t(
      'settings.general.matchComputer.unpaired',
      'That computer is no longer paired. This computer keeps its current settings.'
    )
  }
  return reachable
    ? matchNote(status, host, t)
    : t(
        'settings.general.matchComputer.offline',
        '{{host}} is offline. This computer keeps its current settings.',
        { host }
      )
}

function MatchNoteText({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <p role="status" className="select-text text-xs text-muted-foreground">
      {children}
    </p>
  )
}

export function MatchComputerSetting({
  settings,
  hostScope
}: {
  settings: GlobalSettings
  hostScope: SettingsHostScope
}): React.JSX.Element {
  const t = useTranslate()
  const { target } = hostScope
  const pickedHostId =
    target.kind === 'environment'
      ? toRuntimeExecutionHostId(target.environmentId)
      : LOCAL_EXECUTION_HOST_ID
  const pickedHostLabel = useSettingsHostLabel(target)
  const pairedHere = useComputerChoices(settings, pickedHostId)
  const { setting, readOnly, update } = useHostSetting({
    owner: target,
    available: hostScope.available,
    settingKey: 'settingsMatchSource',
    localSettings: settings,
    updateLocalSettings: appStoreActions.updateSettingsOrThrow,
    updateFailedMessage: getHostSettingUpdateFailedMessage(pickedHostLabel, t)
  })
  const source = setting.state === 'ready' ? setting.value : null
  const pairedThere = useComputersPairedWith(
    setting.state === 'ready' && target.kind === 'environment' ? target.environmentId : null
  )
  const loadingChoices = target.kind === 'environment' && pairedThere === null
  const hasNoWindow = useRuntimeHostStatusSelector(
    target.kind === 'environment' ? target.environmentId : null,
    (entry) => entry?.status?.headlessServer === true
  )
  const choices = pairedThere
    ? pairedHere.filter(({ installationId }) => pairedThere.has(installationId))
    : pairedHere
  const chosen = choices.find(({ installationId }) => installationId === source)
  const { title, description = '', keywords } = getMatchComputerSearchEntry()
  const computers = choices.map(({ installationId, hostId, label }) => ({
    value: installationId,
    label,
    icon: <HostRowIcon hostId={hostId} />
  }))
  if (source && !chosen) {
    computers.push({
      value: source,
      label: t('settings.general.matchComputer.unknownComputer', 'Unknown computer'),
      icon: <HostRowIcon hostId={pickedHostId} />
    })
  }
  const note =
    setting.state === 'unsupported' ? (
      getHostSettingUnsupportedNote(pickedHostLabel, t)
    ) : hasNoWindow ? (
      t(
        'settings.general.matchComputer.noWindow',
        "{{host}} runs without a window, so it can't copy settings.",
        { host: pickedHostLabel }
      )
    ) : source && target.kind === 'local' ? (
      <OwnMatchNote source={source} host={chosen?.label ?? null} />
    ) : computers.length === 0 ? (
      t('settings.general.matchComputer.nonePaired', 'Pair another computer with Orca first.')
    ) : null
  return (
    <SearchableSetting
      id={GENERAL_SETTING_ANCHORS.matchComputer}
      title={title}
      description={description}
      keywords={keywords}
    >
      <SettingsRow
        label={title}
        description={description}
        setting="settingsMatchSource"
        note={note ? <MatchNoteText>{note}</MatchNoteText> : undefined}
        control={
          <SettingsSearchableSelect
            ariaLabel={title}
            value={source ?? NO_COMPUTER}
            disabled={setting.state !== 'ready' || loadingChoices || hasNoWindow || readOnly}
            groups={[
              {
                key: 'none',
                options: [
                  {
                    value: NO_COMPUTER,
                    label: t('settings.general.matchComputer.none', 'None'),
                    detail: t('settings.general.matchComputer.noneDetail', 'Keep separate settings')
                  }
                ]
              },
              { key: 'computers', separated: true, options: computers }
            ]}
            searchPlaceholder={t(
              'auto.components.settings.SettingsSearchableSelect.searchHosts',
              'Search hosts…'
            )}
            onValueChange={(next) => void update(next === NO_COMPUTER ? null : next)}
          />
        }
      />
    </SearchableSetting>
  )
}
