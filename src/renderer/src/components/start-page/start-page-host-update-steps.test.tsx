import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import type { RemoteServerUpdateEntry } from '#shared/remote-runtime/host-updates/remote-server-update-entry'
import { StartPageHostUpdateLine } from './StartPageHostUpdateLine'

vi.mock('@/components/ui/popover', () => {
  const Opened = ({ children }: { children: ReactNode }) => <>{children}</>
  return { Popover: Opened, PopoverTrigger: Opened, PopoverContent: Opened }
})

const updatedByHand: RemoteServerUpdateEntry = {
  environmentId: 'env-1',
  name: 'M1 Pro',
  phase: 'manual',
  currentVersion: '1.4.199',
  targetVersion: '1.4.327',
  progress: null,
  runtimeId: null,
  liveTabCount: 0,
  liveLeafCount: 0,
  support: { installMode: 'interactive', automatic: false, reason: 'available' },
  error: null
}

it("links the steps for a too old computer to the fork's releases", () => {
  const steps = renderToStaticMarkup(
    <StartPageHostUpdateLine
      update={{
        hostName: 'M1 Pro',
        need: 'start',
        entry: updatedByHand,
        checking: false,
        running: false,
        onUpdate: () => {}
      }}
      waitingFor={null}
      onCancelSend={() => {}}
      onManageHosts={undefined}
    />
  )
  const links = [...steps.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)]
  expect(links.map(([, href, label]) => ({ href, label }))).toEqual([
    {
      href: 'https://github.com/theangeloumali/orca/releases',
      label: 'github.com/theangeloumali/orca/releases'
    }
  ])
})
