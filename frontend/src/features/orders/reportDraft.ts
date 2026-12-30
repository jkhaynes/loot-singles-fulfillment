import { pickingIssueTypes } from './ordersApi'
import type { PickingIssueDetail, PickingIssueType } from './ordersApi'

/** The report being written, as typed, and the line it is about. */
export interface OpenReport {
  lineId: number
  issueType: PickingIssueType
  requiredQuantity: string
  foundQuantity: string
  note: string
}

/**
 * Starts writing about a line. A line already reported starts from that report, so changing one is
 * an edit rather than entering it again (018 FR-016). Any other starts blank.
 */
export function startReport(lineId: number, current: PickingIssueDetail | null): OpenReport {
  return {
    lineId,
    issueType: current?.issueType ?? pickingIssueTypes[0].value,
    requiredQuantity: current?.requiredQuantity?.toString() ?? '',
    foundQuantity: current?.foundQuantity?.toString() ?? '',
    note: current?.note ?? '',
  }
}
