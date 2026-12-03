import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Wallet, Ban, ShieldCheck, Plus, Check, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Badge } from '@shared/components/ui/badge';
import { Table, THead, TBody, TR, TH, TD } from '@shared/components/ui/table';
import { FilterBar, DataList, filterControlClass, type FilterLayout } from '@shared/components/layout';
import { useIsCompact } from '@shared/lib/hooks/useMediaQuery';
import { cn } from '@shared/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { CommonEntitySelector } from '@shared/components/form/CommonEntitySelector';
import { files, maintenanceBilling, masterData } from '@shared/services';
import type { MaintenanceBill } from '@shared/api/maintenanceBilling';
import type { MasterDataEntry } from '@shared/api/masterData';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { useListState } from '@shared/lib/hooks/useListState';
import { tryToast } from '@shared/lib/withToast';
import { RefreshButton } from '@shared/components/ui/refresh-button';
import { statusTone } from '@shared/lib/statusTone';
import { unitLabel } from '@shared/lib/unitLabel';
import { EMPTY, formatDate, formatMoney } from '@shared/lib/format';
import {
  ALL,
  PAID_STATUS,
  PENDING_APPROVAL_FILTER,
  WAIVED_STATUS,
  FALLBACK_STATUSES,
  formatPeriod,
  type Option,
} from './billingConstants';

/** Resident photo (loaded with the auth token), or their initial when there is no photo. */
function ResidentAvatar({ photoFileId, name }: { photoFileId?: string | null; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photoFileId) { setUrl(null); return undefined; }
    let active = true;
    let created: string | null = null;
    void files.objectUrl(photoFileId)
      .then((u) => {
        if (!u) return;
        if (!active) { URL.revokeObjectURL(u); return; }
        created = u;
        setUrl(u);
      })
      .catch(() => setUrl(null));
    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [photoFileId]);

  if (url) return <img src={url} alt={name} className="h-7 w-7 shrink-0 rounded-full border border-border/60 object-cover" />;
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}

export function BillsTab({
  effectiveCommunityId,
  effectiveOrgId,
  showCommunityCol,
  showOrgFilter: _showOrgFilter,
  showCommunityFilter: _showCommunityFilter,
  filterOrgId,
  filterCommunityId,
  onOrgChange,
  onCommunityChange,
  canRecordPayment,
  canEditBill,
  canApprovePayment,
  canAddBill,
  onPayBill,
  onWaiveBill,
  onReviewApprovals,
  onOpenGenerate,
  mode = 'all',
}: {
  effectiveCommunityId?: string;
  effectiveOrgId?: string;
  showCommunityCol: boolean;
  showOrgFilter: boolean;
  showCommunityFilter: boolean;
  filterOrgId: string | null;
  filterCommunityId: string | null;
  onOrgChange: (orgId: string | null) => void;
  onCommunityChange: (commId: string | null) => void;
  canRecordPayment: boolean;
  canEditBill: boolean;
  canApprovePayment: boolean;
  canAddBill?: boolean;
  onPayBill: (bill: MaintenanceBill) => void;
  onWaiveBill: (bill: MaintenanceBill) => void;
  onReviewApprovals: (communityId: string) => void;
  onOpenGenerate?: () => void;
  /**
   * all: every bill in scope. mine: the signed-in user's own unit (pay = send for approval).
   * pending: unpaid and partly paid bills, with pending totals month by month.
   */
  mode?: 'all' | 'mine' | 'pending';
}) {
  const mine = mode === 'mine';
  const pendingMode = mode === 'pending';
  const { t } = useTranslation();
  const compact = useIsCompact();
  const actionSize = compact ? 'h-9 w-9 rounded-lg' : 'h-6 w-6 rounded-[3px]';
  const list = useListState();
  const { search, page, pageSize, reloadKey, reload } = list;
  const [unitFilter, setUnitFilter] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [periodYear, setPeriodYear] = useState('');
  const [periodMonth, setPeriodMonth] = useState<string>(ALL);

  // Status master data
  const statusesQuery = useAsync((signal) => masterData.list('Maintenance_Bill_Status', null, { signal }).catch(() => [] as MasterDataEntry[]), []);
  const statusOptions = useMemo<Option[]>(() => {
    const data = statusesQuery.data ?? [];
    if (data.length > 0) return data.map((e) => ({ value: e.code, label: e.label }));
    return FALLBACK_STATUSES.map((s) => ({ value: s, label: t(`billing.status.${s}`) }));
  }, [statusesQuery.data, t]);
  const statusLabel = (code: string) => statusOptions.find((o) => o.value === code)?.label ?? code;

  const monthFilterOptions = useMemo<Option[]>(
    () => [
      { value: ALL, label: t('billing.allMonths') },
      ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: t(`billing.month.${i + 1}`) })),
    ],
    [t]
  );

  const yearNum = Number.parseInt(periodYear, 10);
  const yearFilter = Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 3000 ? yearNum : undefined;

  const billsQuery = useAsync(
    (signal) =>
      (mine
        ? maintenanceBilling.myBills({ page, pageSize, sort: 'issuedAtUtc:desc' }, statusFilter !== ALL ? statusFilter : undefined, { signal })
        : maintenanceBilling.listBills(
        { search: search.trim() || undefined, page, pageSize },
        {
          ...(effectiveCommunityId ? { communityId: effectiveCommunityId } : {}),
          ...(!effectiveCommunityId && effectiveOrgId ? { organizationId: effectiveOrgId } : {}),
          ...(unitFilter ? { unitId: unitFilter } : {}),
          ...(statusFilter !== ALL ? { status: statusFilter } : {}),
          ...(yearFilter ? { periodYear: yearFilter } : {}),
          ...(periodMonth !== ALL ? { periodMonth: Number.parseInt(periodMonth, 10) } : {}),
          ...(pendingMode ? { pendingOnly: true } : {}),
        },
        { signal }
      )).catch(() => null),
    [mine, pendingMode, search, effectiveCommunityId, effectiveOrgId, unitFilter, statusFilter, yearFilter, periodMonth, page, pageSize, reloadKey]
  );

  // Pending dues month by month, from the collection summary (same wing / society scope).
  const summaryQuery = useAsync(
    (signal) => (pendingMode
      ? maintenanceBilling.collectionSummary(effectiveCommunityId, effectiveCommunityId ? undefined : effectiveOrgId, { signal }).catch(() => null)
      : Promise.resolve(null)),
    [pendingMode, effectiveCommunityId, effectiveOrgId, reloadKey]
  );
  const byMonth = summaryQuery.data?.byMonth ?? [];
  const byUnit = summaryQuery.data?.byUnit ?? [];
  const totalPending = byMonth.reduce((sum, m) => sum + m.pending, 0);
  // Pending summary: overall per flat (default) or month by month.
  const [pendingView, setPendingView] = useState<'unit' | 'month'>('unit');
  const pendingRows = pendingView === 'unit' ? byUnit.length : byMonth.length;

  const bills = useMemo(() => {
    const items = billsQuery.data?.items ?? [];
    if (!mine) return items;
    // My Bills is one flat only: keep the unit of the first bill and drop anything else.
    const myUnit = items[0]?.unitId;
    return myUnit ? items.filter((b) => b.unitId === myUnit) : [];
  }, [billsQuery.data, mine]);
  const myTotalDue = mine
    ? bills.filter((b) => b.status !== PAID_STATUS && b.status !== WAIVED_STATUS).reduce((sum, b) => sum + b.amountDue, 0)
    : 0;

  const StatusBadge = ({ b }: { b: MaintenanceBill }) => (
    <Badge tone={b.pendingApproval ? 'default' : statusTone(b.status)} className="text-[10px] px-1.5 py-0 rounded-[3px] shrink-0">
      <span className="h-1 w-1 rounded-full bg-current opacity-70 mr-1" />
      {b.pendingApproval ? t('billing.pendingApproval') : statusLabel(b.status)}
    </Badge>
  );

  // Approve or reject a resident's payment right in the bill row.
  const [actingId, setActingId] = useState<string | null>(null);
  const decide = async (paymentId: string, approve: boolean) => {
    setActingId(paymentId);
    try {
      const ok = approve
        ? await tryToast(() => maintenanceBilling.approvePayment(paymentId), t('billing.paymentApproved'))
        : await tryToast(() => maintenanceBilling.rejectPayment(paymentId), t('billing.paymentRejected'));
      if (ok) reload();
    } finally {
      setActingId(null);
    }
  };

  const BillRowActions = ({ b }: { b: MaintenanceBill }) => {
    if (mine) {
      if (b.pendingApproval || b.status === PAID_STATUS || b.status === WAIVED_STATUS) {
        return <div className="text-[11px] text-muted-foreground">{EMPTY}</div>;
      }
      return (
        <Button type="button" variant="outline" onClick={() => onPayBill(b)}
          className={cn('ml-auto font-medium text-emerald-600', compact ? 'h-9 px-3 text-sm' : 'h-6 rounded-[3px] px-2 text-[11px]')}>
          <Wallet className="mr-1 h-3 w-3" />
          {t('billing.payNow')}
        </Button>
      );
    }
    if (b.pendingApproval) {
      const paymentId = b.pendingPaymentId;
      if (!canApprovePayment || !paymentId) return <div className="text-[11px] text-muted-foreground">{EMPTY}</div>;
      const busy = actingId === paymentId;
      return (
        <div className="flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide(paymentId, true)}
            aria-label={t('billing.approve')}
            title={b.pendingPaymentAmount != null ? `${t('billing.approve')} ${formatMoney(b.pendingPaymentAmount, { decimals: true })}` : t('billing.approve')}
            className={`flex ${actionSize} items-center justify-center border border-emerald-300 text-emerald-600 hover:bg-emerald-50 disabled:opacity-50 dark:border-emerald-800 dark:hover:bg-emerald-950/40`}
          >
            <Check className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void decide(paymentId, false)}
            aria-label={t('billing.reject')}
            title={t('billing.reject')}
            className={`flex ${actionSize} items-center justify-center border border-rose-300 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:hover:bg-rose-950/40`}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      );
    }
    if (b.status === PAID_STATUS || b.status === WAIVED_STATUS || (!canRecordPayment && !canEditBill)) {
      return <div className="text-[11px] text-muted-foreground">{EMPTY}</div>;
    }

    return (
      <div className="flex items-center justify-end gap-1">
        {canRecordPayment && (
          <button
            type="button"
            onClick={() => onPayBill(b)}
            aria-label={t('billing.recordPayment')}
            className={`flex ${actionSize} items-center justify-center border border-border/80 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40`}
          >
            <Wallet className="h-3 w-3" />
          </button>
        )}
        {canEditBill && (
          <button
            type="button"
            onClick={() => onWaiveBill(b)}
            aria-label={t('billing.waive')}
            className={`flex ${actionSize} items-center justify-center border border-rose-300 text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/40`}
          >
            <Ban className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const activeFilters = (statusFilter !== ALL && !pendingMode ? 1 : 0) + (periodMonth !== ALL ? 1 : 0) + (yearFilter ? 1 : 0)
    + (unitFilter ? 1 : 0) + (filterOrgId ? 1 : 0) + (filterCommunityId ? 1 : 0);
  const resetFilters = () => { setStatusFilter(ALL); setPeriodMonth(ALL); setPeriodYear(''); setUnitFilter(null); list.resetPage(); };

  const statusSelect = (layout: FilterLayout) => (
    <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); list.resetPage(); }}>
      <SelectTrigger className={filterControlClass(layout, 'w-28')}><SelectValue placeholder={t('billing.allStatuses')} /></SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL} className="text-xs">{t('billing.allStatuses')}</SelectItem>
        {statusOptions.map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
        {mode === 'all' ? (
          <SelectItem value={PENDING_APPROVAL_FILTER} className="text-xs">{t('billing.pendingApproval')}</SelectItem>
        ) : null}
      </SelectContent>
    </Select>
  );

  // My Bills: only the status filter (the list is always the user's own unit).
  const renderFilters = (layout: FilterLayout) => mine ? statusSelect(layout) : (
    <>
      <CommonEntitySelector
        level={pendingMode ? 2 : 3}
        selectedOrgId={effectiveOrgId}
        selectedCommunityId={effectiveCommunityId}
        selectedUnitId={unitFilter}
        onOrgChange={(o) => {
          onOrgChange(o);
          onCommunityChange(null);
          setUnitFilter(null);
          list.resetPage();
        }}
        onCommunityChange={(c) => {
          onCommunityChange(c);
          setUnitFilter(null);
          list.resetPage();
        }}
        onUnitChange={(u) => {
          setUnitFilter(u);
          list.resetPage();
        }}
        showLabels={false}
        size={layout === 'sheet' ? 'default' : 'sm'}
        className={layout === 'sheet' ? 'flex-col !items-stretch [&>div]:w-full' : ''}
      />
      {pendingMode ? null : statusSelect(layout)}
      {pendingMode ? null : (<>
      <Input type="number" inputMode="numeric" min={2000} max={3000} value={periodYear}
        onChange={(e) => { setPeriodYear(e.target.value); list.resetPage(); }}
        placeholder={t('billing.periodYearPlaceholder')} className={filterControlClass(layout, 'w-20')} />
      <Select value={periodMonth} onValueChange={(v) => { setPeriodMonth(v); list.resetPage(); }}>
        <SelectTrigger className={filterControlClass(layout, 'w-28')}><SelectValue placeholder={t('billing.allMonths')} /></SelectTrigger>
        <SelectContent>
          {monthFilterOptions.map((o) => <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
      </>)}
    </>
  );

  return (
    <div className="space-y-2.5">
      <FilterBar
        search={mine || pendingMode ? undefined : { value: search, onChange: list.setSearch, placeholder: t('billing.searchPlaceholder') }}
        filters={renderFilters}
        activeCount={activeFilters}
        onReset={resetFilters}
        trailing={(
          <>
            <span className={cn('tabular-nums text-muted-foreground', compact ? 'text-xs' : 'text-[11px]', pendingMode && 'hidden')}>
              {billsQuery.data?.totalCount ?? 0} {t('billing.tabBills', { defaultValue: 'bills' })}
            </span>
            <div className="flex items-center gap-2">
              {mode === 'all' && canApprovePayment ? (
                <Button type="button" variant="outline" onClick={() => onReviewApprovals(effectiveCommunityId ?? '')}
                  className={cn('font-medium', compact ? 'h-9 px-3 text-sm' : 'h-7 rounded-[4px] border-border/80 px-2.5 text-[11px]')}>
                  <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                  {t('billing.reviewApproval')}
                </Button>
              ) : null}
              {mode === 'all' && canAddBill && onOpenGenerate ? (
                <Button type="button" onClick={onOpenGenerate}
                  className={cn('font-medium', compact ? 'h-9 px-3 text-sm' : 'h-7 rounded-[4px] px-2.5 text-[11px]')}>
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  {t('billing.generate')}
                </Button>
              ) : null}
              <RefreshButton onClick={reload} loading={billsQuery.loading} />
            </div>
          </>
        )}
      />

      {mine ? (
        <div className="flex items-center justify-between rounded-lg border border-border/80 bg-card px-3 py-2">
          <span className="text-xs text-muted-foreground">{t('billing.myTotalDue')}</span>
          <span className="text-base font-bold tabular-nums text-rose-600">{formatMoney(myTotalDue, { decimals: true })}</span>
        </div>
      ) : null}

      {pendingMode ? (
        <div className="rounded-lg border border-border/80 bg-card">
          <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
            <div className="flex rounded-md bg-muted p-0.5">
              {(['unit', 'month'] as const).map((v) => (
                <button key={v} type="button" onClick={() => setPendingView(v)}
                  className={cn('rounded px-2.5 py-1 text-[11px] font-semibold transition-colors', pendingView === v ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground')}>
                  {v === 'unit' ? t('billing.pendingOverall') : t('billing.pendingByMonth')}
                </button>
              ))}
            </div>
            <span className="text-xs text-muted-foreground">
              {t('billing.totalPending')}: <span className="font-bold tabular-nums text-rose-600">{formatMoney(totalPending, { decimals: true })}</span>
            </span>
          </div>
          {pendingRows === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-muted-foreground">{summaryQuery.loading ? t('common.loading') : t('billing.noPendingDues')}</p>
          ) : pendingView === 'unit' ? (
            <div className="max-h-80 overflow-auto">
              <Table>
                <THead>
                  <TR>
                    <TH className="px-2 py-1.5 text-[10.5px]">{t('billing.colUnit')}</TH>
                    <TH className="px-2 py-1.5 text-[10.5px]">{t('billing.colResident')}</TH>
                    {showCommunityCol ? <TH className="px-2 py-1.5 text-[10.5px]">{t('billing.colCommunity')}</TH> : null}
                    <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colMonthsPending')}</TH>
                    <TH className="px-2 py-1.5 text-[10.5px]">{t('billing.colPendingSince')}</TH>
                    <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colPending')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {byUnit.map((u) => {
                    return (
                      <TR key={u.unitId}>
                        <TD className="px-2 py-1 text-xs font-semibold">{unitLabel(u) || EMPTY}</TD>
                        <TD className="px-2 py-1">
                          {u.residentName ? (
                            <div className="flex min-w-0 items-center gap-2">
                              <ResidentAvatar photoFileId={u.residentPhotoFileId} name={u.residentName} />
                              <div className="min-w-0">
                                <div className="truncate text-xs font-medium">{u.residentName}</div>
                                {u.otherResidentCount ? (
                                  <div className="text-[10.5px] text-muted-foreground">{t('billing.moreResidents', { count: u.otherResidentCount })}</div>
                                ) : null}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">{t('billing.noResidentLinked')}</span>
                          )}
                        </TD>
                        {showCommunityCol ? <TD className="max-w-[140px] truncate px-2 py-1 text-[11px] text-muted-foreground">{u.communityName || EMPTY}</TD> : null}
                        <TD className="px-2 py-1 text-right text-xs tabular-nums">{u.pendingBillCount}</TD>
                        <TD className="px-2 py-1 font-mono text-[11px] text-muted-foreground">{formatPeriod(u.oldestPeriodYear, u.oldestPeriodMonth)}</TD>
                        <TD className="px-2 py-1 text-right text-xs font-semibold tabular-nums text-rose-600">{formatMoney(u.pending, { decimals: true })}</TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </div>
          ) : (
            <Table>
              <THead>
                <TR>
                  <TH className="px-2 py-1.5 text-[10.5px]">{t('billing.colPeriod')}</TH>
                  <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colUnitsPending')}</TH>
                  <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colAmount')}</TH>
                  <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colPending')}</TH>
                </TR>
              </THead>
              <TBody>
                {byMonth.map((m) => {
                  return (
                    <TR key={`${m.periodYear}-${m.periodMonth}`}>
                      <TD className="px-2 py-1 font-mono text-[11px]">{formatPeriod(m.periodYear, m.periodMonth)}</TD>
                      <TD className="px-2 py-1 text-right text-xs tabular-nums">{m.pendingUnitCount}</TD>
                      <TD className="px-2 py-1 text-right text-xs tabular-nums">{formatMoney(m.billed, { decimals: true })}</TD>
                      <TD className="px-2 py-1 text-right text-xs font-semibold tabular-nums text-rose-600">{formatMoney(m.pending, { decimals: true })}</TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </div>
      ) : null}

      {pendingMode ? null : (
      <DataList
        items={bills}
        keyOf={(b) => b.id}
        loading={billsQuery.loading}
        emptyText={mine ? t('billing.myBillsEmpty') : pendingMode ? t('billing.noPendingDues') : t('billing.empty')}
        pagination={{
          page, pageSize, total: billsQuery.data?.totalCount ?? 0, onPageChange: list.setPage,
          onPageSizeChange: list.setPageSize,
        }}
        renderCard={(b) => (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold leading-tight text-foreground">{b.unitNumber ?? b.unitId}</div>
                {showCommunityCol && b.communityName ? <div className="truncate text-xs text-muted-foreground">{b.communityName}</div> : null}
              </div>
              <StatusBadge b={b} />
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2 text-center">
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">{t('billing.colAmount')}</div>
                <div className="text-sm font-semibold">{formatMoney(b.amount, { decimals: true })}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">{t('billing.colPaid')}</div>
                <div className="text-sm font-semibold text-emerald-600">{formatMoney(b.amountPaid, { decimals: true })}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-muted-foreground">{t('billing.colDue')}</div>
                <div className="text-sm font-semibold text-rose-600">{formatMoney(b.amountDue, { decimals: true })}</div>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{t('billing.colDueDate')}: {formatDate(b.dueDateUtc)} · {formatPeriod(b.periodYear, b.periodMonth)}</span>
              <BillRowActions b={b} />
            </div>
          </>
        )}
        renderTable={() => (
          <Table>
            <THead>
              <TR>
                <TH className="w-10 px-2 py-1.5 text-center text-[10.5px]">#</TH>
                {showCommunityCol ? <TH className="w-36 px-2 py-1.5 text-[10.5px]">{t('billing.colCommunity')}</TH> : null}
                <TH className="w-28 px-2 py-1.5 text-[10.5px]">{t('billing.colUnit')}</TH>
                <TH className="w-24 px-2 py-1.5 text-[10.5px]">{t('billing.colPeriod')}</TH>
                <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colAmount')}</TH>
                <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colPaid')}</TH>
                <TH className="px-2 py-1.5 text-right text-[10.5px]">{t('billing.colDue')}</TH>
                <TH className="w-24 px-2 py-1.5 text-[10.5px]">{t('billing.colDueDate')}</TH>
                <TH className="w-28 px-2 py-1.5 text-[10.5px]">{t('billing.colStatus')}</TH>
                <TH className="w-20 px-2 py-1.5 text-right text-[10.5px]">{t('common.actions')}</TH>
              </TR>
            </THead>
            <TBody>
              {bills.map((b, i) => (
                <TR key={b.id}>
                  <TD className="px-2 py-1 text-center text-[10.5px] text-muted-foreground">{(page - 1) * pageSize + i + 1}</TD>
                  {showCommunityCol ? <TD className="max-w-[140px] truncate px-2 py-1 text-[11px] text-muted-foreground">{b.communityName || EMPTY}</TD> : null}
                  <TD className="px-2 py-1 text-xs font-semibold">{b.unitNumber ?? b.unitId}</TD>
                  <TD className="px-2 py-1 font-mono text-[11px] text-muted-foreground">{formatPeriod(b.periodYear, b.periodMonth)}</TD>
                  <TD className="px-2 py-1 text-right text-xs font-semibold tabular-nums">{formatMoney(b.amount, { decimals: true })}</TD>
                  <TD className="px-2 py-1 text-right text-xs font-semibold tabular-nums text-emerald-600">{formatMoney(b.amountPaid, { decimals: true })}</TD>
                  <TD className="px-2 py-1 text-right text-xs font-semibold tabular-nums text-rose-600">{formatMoney(b.amountDue, { decimals: true })}</TD>
                  <TD className="px-2 py-1 text-[10.5px] text-muted-foreground">{formatDate(b.dueDateUtc)}</TD>
                  <TD className="px-2 py-1"><StatusBadge b={b} /></TD>
                  <TD className="px-2 py-1 text-right"><BillRowActions b={b} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      />
      )}
    </div>
  );
}
