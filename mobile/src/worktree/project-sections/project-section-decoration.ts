import { rowIsWorking, rowNeedsYou } from '../workspace-list/row-agent-states'
import { buildProjectActivity, withProjectActivity } from './project-activity'
import { buildGroupFolds, withGroupFold } from './project-group-fold'
import type { GroupTreePlacement } from './project-group-tree-sections'

type DecoratableSections = Parameters<typeof buildProjectActivity>[0]

/** Attaches each listed section's project activity badges and group fold. */
export function projectSectionDecorator(
  sections: DecoratableSections,
  placements: ReadonlyMap<string, GroupTreePlacement>
): <S extends { key: string }>(
  listed: S
) => ReturnType<typeof withGroupFold<S>> & ReturnType<typeof withProjectActivity<S>> {
  const activity = buildProjectActivity(sections, rowIsWorking, rowNeedsYou)
  const folds = buildGroupFolds(sections, placements, activity)
  return (listed) => withProjectActivity(withGroupFold(listed, folds), activity)
}
