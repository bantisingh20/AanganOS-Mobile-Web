import type { ApiClient } from './client';
import type { PagedData } from './types';
import { buildQuery, listQueryParams, type ListQuery } from './query';

export interface MaintenanceBill {
  id: string;
  communityId: string;
  unitId: string;
  periodYear: number;
  periodMonth: number;
  amount: number;
  amountPaid: number;
  amountDue: number;
  label: string;
  status: string;
  dueDateUtc?: string | null;
  issuedAtUtc: string;
  pendingApproval: boolean;
  /** The payment awaiting approval on this bill (Bills list only). */
  pendingPaymentId?: string | null;
  pendingPaymentAmount?: number | null;
  unitNumber?: string | null;
  communityName?: string | null;
  organizationName?: string | null;
}

export interface MaintenancePayment {
  id: string;
  communityId: string;
  maintenanceBillId: string;
  unitId: string;
  amount: number;
  method: string;
  reference: string;
  paidAtUtc: string;
  status: string;
  submittedByResident: boolean;
  approvedAtUtc?: string | null;
}

export interface MaintenanceCollectionByCommunity {
  communityId: string;
  communityName: string;
  organizationName: string;
  collected: number;
  outstanding: number;
  spent: number;
  received: number;
}

export interface MaintenanceCollectionSummary {
  totalCollected: number;
  totalOutstanding: number;
  paidBillCount: number;
  unpaidBillCount: number;
  byCommunity: MaintenanceCollectionByCommunity[];
  totalReceived: number;
  /** Pending dues per billing month, newest first. */
  byMonth?: MaintenancePendingByMonth[] | null;
  /** Overall pending per unit (flat), highest first. */
  byUnit?: MaintenancePendingByUnit[] | null;
}

export interface MaintenancePendingByUnit {
  unitId: string;
  unitNumber: string;
  /** The wing code; show the unit with unitLabel(). */
  communityCode?: string | null;
  communityId: string;
  communityName: string;
  pendingBillCount: number;
  oldestPeriodYear: number;
  oldestPeriodMonth: number;
  billed: number;
  pending: number;
  /** Main resident of the flat (owner first) and their photo file, when known. */
  residentName?: string | null;
  residentPhotoFileId?: string | null;
  /** Other people living in the flat besides residentName. */
  otherResidentCount?: number;
}

export interface MaintenancePendingByMonth {
  periodYear: number;
  periodMonth: number;
  pendingBillCount: number;
  pendingUnitCount: number;
  billed: number;
  pending: number;
}

export interface GenerateBillsResult {
  communityId: string;
  periodYear: number;
  periodMonth: number;
  billsCreated: number;
  unitsSkipped: number;
}

export interface BillListFilters {
  status?: string;
  unitId?: string;
  communityId?: string;
  organizationId?: string;
  periodYear?: number;
  periodMonth?: number;
  /** Only bills with money still due (unpaid or partly paid). */
  pendingOnly?: boolean;
}

export interface GenerateBillsBody {
  communityId: string;
  periodYear: number;
  periodMonth: number;
  dueDateUtc?: string;
}

export interface RecordPaymentBody {
  maintenanceBillId: string;
  amount: number;
  method: string;
  reference?: string;
  paidAtUtc?: string;
}

export interface MaintenanceCharge {
  id: string;
  communityId: string;
  unitId: string;
  amount: number;
  label: string;
  isActive: boolean;
  unitNumber?: string | null;
  communityName?: string | null;
  organizationName?: string | null;
}

export interface SetChargeBody {
  communityId: string;
  unitId: string;
  amount: number;
  label?: string;
  isActive: boolean;
}

export interface BulkSetChargeBody {
  communityId: string;
  unitIds?: string[];
  amount: number;
  label?: string;
  isActive: boolean;
  applyToAllUnits: boolean;
}

export interface BulkSetChargeResult {
  communityId: string;
  created: number;
  updated: number;
}

/** Society-level (common) ledger entries carry this all-zero community id. */
export const SOCIETY_LEVEL_COMMUNITY_ID = '00000000-0000-0000-0000-000000000000';

export interface MaintenanceExpense {
  id: string;
  communityId: string;
  organizationId?: string | null;
  /** 'Wing' or 'Society'. */
  scope?: string | null;
  direction: string;
  category: string;
  title: string;
  amount: number;
  spentOnUtc: string;
  vendor: string;
  notes: string;
  communityName?: string | null;
  organizationName?: string | null;
  /** Bills / receipts attached to the entry. */
  attachments?: MaintenanceExpenseAttachment[] | null;
}

/** A file attached to an expense; open it with files.objectUrl(id). */
export interface MaintenanceExpenseAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface MaintenanceExpenseBody {
  communityId?: string;
  organizationId?: string;
  direction: string;
  category: string;
  title: string;
  amount: number;
  spentOnUtc: string;
  vendor?: string;
  notes?: string;
  /** The full attachment list (ids from files.upload with owningResourceType MaintenanceExpense). */
  attachmentFileIds?: string[];
}

export interface PendingPayment {
  id: string;
  communityId: string;
  maintenanceBillId: string;
  unitId: string;
  periodYear: number;
  periodMonth: number;
  amount: number;
  method: string;
  reference: string;
  paidAtUtc: string;
  submittedByResident: boolean;
}

export class MaintenanceBillingClient {
  constructor(private readonly api: ApiClient) {}

  listBills(query: ListQuery = {}, filters: BillListFilters = {}, options?: { signal?: AbortSignal }): Promise<PagedData<MaintenanceBill>> {
    const qs = buildQuery({
      ...listQueryParams(query),
      status: filters.status,
      unitId: filters.unitId,
      communityId: filters.communityId,
      organizationId: filters.organizationId,
      periodYear: filters.periodYear,
      periodMonth: filters.periodMonth,
      pendingOnly: filters.pendingOnly ? true : undefined,
    });
    return this.api.get<PagedData<MaintenanceBill>>(`/api/v1/maintenance-bills${qs}`, options);
  }

  getBill(id: string, options?: { signal?: AbortSignal }): Promise<MaintenanceBill> {
    return this.api.get<MaintenanceBill>(`/api/v1/maintenance-bills/${id}`, options);
  }

  generateBills(body: GenerateBillsBody): Promise<GenerateBillsResult> {
    return this.api.post<GenerateBillsResult>('/api/v1/maintenance-bills/generate', { body });
  }

  waiveBill(id: string): Promise<MaintenanceBill> {
    return this.api.post<MaintenanceBill>(`/api/v1/maintenance-bills/${id}/waive`, {});
  }

  listPayments(billId: string, options?: { signal?: AbortSignal }): Promise<MaintenancePayment[]> {
    return this.api.get<MaintenancePayment[]>(`/api/v1/maintenance-bills/${billId}/payments`, options);
  }

  recordPayment(body: RecordPaymentBody): Promise<MaintenancePayment> {
    return this.api.post<MaintenancePayment>('/api/v1/maintenance-payments', { body });
  }

  myBills(query: ListQuery = {}, status?: string, options?: { signal?: AbortSignal }): Promise<PagedData<MaintenanceBill>> {
    const qs = buildQuery({ ...listQueryParams(query), status });
    return this.api.get<PagedData<MaintenanceBill>>(`/api/v1/maintenance-bills/me${qs}`, options);
  }

  submitPayment(body: RecordPaymentBody): Promise<MaintenancePayment> {
    return this.api.post<MaintenancePayment>('/api/v1/maintenance-payments/submit', { body });
  }

  collectionSummary(communityId?: string, organizationId?: string, options?: { signal?: AbortSignal }): Promise<MaintenanceCollectionSummary> {
    const qs = buildQuery({ communityId, organizationId });
    return this.api.get<MaintenanceCollectionSummary>(`/api/v1/maintenance-bills/collection-summary${qs}`, options);
  }

  listCharges(communityId?: string, organizationId?: string, options?: { signal?: AbortSignal }): Promise<MaintenanceCharge[]> {
    const qs = buildQuery({ communityId, organizationId });
    return this.api.get<MaintenanceCharge[]>(`/api/v1/maintenance-charges${qs}`, options);
  }

  setCharge(body: SetChargeBody): Promise<MaintenanceCharge> {
    return this.api.post<MaintenanceCharge>('/api/v1/maintenance-charges', { body });
  }

  bulkSetCharges(body: BulkSetChargeBody): Promise<BulkSetChargeResult> {
    return this.api.post<BulkSetChargeResult>('/api/v1/maintenance-charges/bulk', { body });
  }

  deactivateCharge(id: string): Promise<MaintenanceCharge> {
    return this.api.delete<MaintenanceCharge>(`/api/v1/maintenance-charges/${id}`);
  }

  listExpenses(communityId?: string, organizationId?: string, options?: { signal?: AbortSignal }): Promise<MaintenanceExpense[]> {
    const qs = buildQuery({ communityId, organizationId });
    return this.api.get<MaintenanceExpense[]>(`/api/v1/maintenance-expenses${qs}`, options);
  }

  createExpense(body: MaintenanceExpenseBody): Promise<MaintenanceExpense> {
    return this.api.post<MaintenanceExpense>('/api/v1/maintenance-expenses', { body });
  }

  updateExpense(id: string, body: MaintenanceExpenseBody): Promise<MaintenanceExpense> {
    return this.api.put<MaintenanceExpense>(`/api/v1/maintenance-expenses/${id}`, { body });
  }

  deleteExpense(id: string): Promise<{ id: string }> {
    return this.api.delete<{ id: string }>(`/api/v1/maintenance-expenses/${id}`);
  }

  listPendingPayments(communityId?: string, organizationId?: string, options?: { signal?: AbortSignal }): Promise<PendingPayment[]> {
    const qs = buildQuery({ communityId, organizationId });
    return this.api.get<PendingPayment[]>(`/api/v1/maintenance-payments/pending${qs}`, options);
  }

  approvePayment(id: string): Promise<MaintenancePayment> {
    return this.api.post<MaintenancePayment>(`/api/v1/maintenance-payments/${id}/approve`, {});
  }

  rejectPayment(id: string): Promise<MaintenancePayment> {
    return this.api.post<MaintenancePayment>(`/api/v1/maintenance-payments/${id}/reject`, {});
  }
}
