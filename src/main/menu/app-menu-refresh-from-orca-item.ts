import { app } from 'electron'
import { translateMain } from '../i18n/main-i18n'
import { IS_ORCA_DEV_APP } from '../startup/dev-app/orca-dev-app'

/** Orca Dev never self-updates; its launch sync pulls from Orca, so refreshing is a relaunch. */
// Generic so the tray's item keeps its own type; the spread keeps the id it looks rows up by.
export function resolveUpdateMenuItem<Item extends { label?: string }>(updateItem: Item): Item {
  if (!IS_ORCA_DEV_APP) {
    return updateItem
  }
  return {
    ...updateItem,
    label: translateMain('menu.refreshFromOrca', 'Refresh from Orca'),
    click: () => {
      app.relaunch()
      app.quit()
    }
  }
}
