import type { Project } from '../types'

const legacyHidden = new Set(['叫车测试', '包船规则测试', '人数计价测试'])

// Explicit false restores a legacy hidden option; old clients can omit the flag.
export const isProjectArchived = (project: Pick<Project, 'name' | 'isArchived'>) =>
  project.isArchived ?? legacyHidden.has(project.name.trim())

export const selectableCatalogue = (projects: Project[], historicalId?: string | null) =>
  projects.filter(project => !project.mergedIntoId && (!isProjectArchived(project) || project.id === historicalId))
