export interface AppUpdateSafety {
  syncing: boolean
  workOpen: boolean
}

// Saved offline records are already durable. Open forms and pending reports
// can still hold in-memory work, and an active sync must finish first.
export const canAutoApplyAppUpdate = ({ syncing, workOpen }: AppUpdateSafety) => !syncing && !workOpen
