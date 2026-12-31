import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import type { SettingsSearchEntry } from '../search/settings-search'
import { searchKeywords } from '../search/settings-search-keywords'
import { GENERAL_SETTING_ANCHORS } from './general-setting-anchors'

export const getMatchComputerSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  targetSectionId: GENERAL_SETTING_ANCHORS.matchComputer,
  title: translate('settings.general.matchComputer.title', 'Match another computer'),
  description: translate(
    'settings.general.matchComputer.description',
    'Copy look and behavior settings from one of your paired computers.'
  ),
  keywords: searchKeywords([
    ['settings.general.matchComputer.keywordSync', 'sync settings'],
    ['settings.general.matchComputer.keywordCopy', 'copy settings'],
    ['settings.general.matchComputer.keywordSame', 'same on every computer'],
    ['settings.general.matchComputer.keywordMain', 'main computer']
  ])
}))
