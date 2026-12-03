import { useEffect, useRef, useState } from 'react';
import { FileText, Loader2, Paperclip, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { communities, files, maintenanceBilling } from '@shared/services';
import { SOCIETY_LEVEL_COMMUNITY_ID, type MaintenanceExpense, type MaintenanceExpenseAttachment } from '@shared/api/maintenanceBilling';
import { cn } from '@shared/lib/utils';
import { tryToast } from '@shared/lib/withToast';
import { useScope } from '@shared/lib/hooks/useScope';
import { makeCommunityFetch, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import type { Option } from './billingConstants';

const EXPENSE_ATTACHMENT_TYPE = 'MaintenanceExpense';
const MAX_ATTACHMENTS = 10;

/** Opens an attachment in a new tab (downloaded with the auth token). */
async function openAttachment(id: string) {
  const url = await files.objectUrl(id).catch(() => null);
  if (!url) return;
  window.open(url, '_blank', 'noopener');
  // Give the new tab time to load before freeing the blob.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Attachment links for an expense row (list and card views). */
export function ExpenseAttachmentLinks({ attachments, className }: { attachments?: MaintenanceExpenseAttachment[] | null; className?: string }) {
  if (!attachments?.length) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)}>
      {attachments.map((a) => (
        <button
          key={a.id}
          type="button"
          onClick={(e) => { e.stopPropagation(); void openAttachment(a.id); }}
          title={a.fileName}
          className="inline-flex max-w-[160px] items-center gap-1 rounded-[3px] border border-border/70 px-1.5 py-0.5 text-[10.5px] text-primary hover:bg-primary/10"
        >
          <Paperclip className="h-3 w-3 shrink-0" />
          <span className="truncate">{a.fileName}</span>
        </button>
      ))}
    </div>
  );
}

export function ExpenseFormDialog({
  open,
  communityId,
  organizationId,
  expense,
  categoryOptions,
  onClose,
  onSaved,
}: {
  open: boolean;
  communityId?: string;
  organizationId?: string;
  expense: MaintenanceExpense | null;
  categoryOptions: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const scope = useScope();
  const isEdit = !!expense;
  // Only society-level admins may book a common (society-level) entry; wing admins always book to their wing.
  const canChooseLevel = scope.isPowerUser || scope.isOrgAdmin;
  const initialCommunity = (e: MaintenanceExpense | null) =>
    e ? (e.communityId === SOCIETY_LEVEL_COMMUNITY_ID ? '' : e.communityId) : (communityId ?? scope.scopedCommunityId ?? '');
  const [targetCommunityId, setTargetCommunityId] = useState(initialCommunity(expense));
  const [level, setLevel] = useState<'wing' | 'society'>('wing');
  const [direction, setDirection] = useState('debit');
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [spentOn, setSpentOn] = useState('');
  const [vendor, setVendor] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<MaintenanceExpenseAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const comm = initialCommunity(expense);
    setTargetCommunityId(comm);
    setLevel(canChooseLevel && (expense ? expense.communityId === SOCIETY_LEVEL_COMMUNITY_ID : !comm) ? 'society' : 'wing');
    setDirection(expense?.direction ?? 'debit');
    setCategory(expense?.category ?? categoryOptions[0]?.value ?? '');
    setTitle(expense?.title ?? '');
    setAmount(expense?.amount != null ? String(expense.amount) : '');
    setSpentOn(expense?.spentOnUtc ? expense.spentOnUtc.slice(0, 10) : new Date().toISOString().slice(0, 10));
    setVendor(expense?.vendor ?? '');
    setNotes(expense?.notes ?? '');
    setAttachments(expense?.attachments ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, expense, communityId, categoryOptions]);

  const isSociety = canChooseLevel && level === 'society';
  const amountNum = Number.parseFloat(amount);
  const amountValid = Number.isFinite(amountNum) && amountNum > 0;
  const scopeValid = isSociety ? !!organizationId || !!scope.organizationId : !!targetCommunityId;
  const canSubmit = !!category && !!title.trim() && amountValid && !!spentOn && scopeValid && !uploading;

  // Files are stored under a wing: the chosen one, or for a society-level entry the first wing of the society.
  const resolveUploadCommunity = async (): Promise<string | null> => {
    if (!isSociety && targetCommunityId) return targetCommunityId;
    if (scope.scopedCommunityId) return scope.scopedCommunityId;
    const orgId = organizationId ?? scope.organizationId;
    const page = await communities.list({ page: 1, pageSize: 1 }, orgId ? { organizationId: orgId } : {}).catch(() => null);
    return page?.items[0]?.id ?? null;
  };

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    const room = MAX_ATTACHMENTS - attachments.length;
    const picked = Array.from(list).slice(0, Math.max(room, 0));
    if (picked.length === 0) return;
    setUploading(true);
    try {
      const uploadCommunityId = await resolveUploadCommunity();
      if (!uploadCommunityId) return;
      for (const file of picked) {
        const ok = await tryToast(async () => {
          const r = await files.upload(file, { owningResourceType: EXPENSE_ATTACHMENT_TYPE, communityId: uploadCommunityId });
          setAttachments((prev) => [...prev, { id: r.reference, fileName: r.fileName ?? file.name, contentType: r.contentType ?? file.type, sizeBytes: file.size }]);
        });
        if (!ok) break;
      }
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const submit = async () => {
    if (busy || !canSubmit) return;
    setBusy(true);
    try {
      const body = {
        ...(!isSociety && targetCommunityId ? { communityId: targetCommunityId } : {}),
        ...(organizationId ?? scope.organizationId ? { organizationId: organizationId ?? scope.organizationId } : {}),
        direction,
        category,
        title: title.trim(),
        amount: amountNum,
        spentOnUtc: new Date(spentOn).toISOString(),
        ...(vendor.trim() ? { vendor: vendor.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        attachmentFileIds: attachments.map((a) => a.id),
      };
      const ok = await tryToast(
        () => (isEdit ? maintenanceBilling.updateExpense(expense!.id, body) : maintenanceBilling.createExpense(body)),
        isEdit
          ? t('billing.expenseUpdated')
          : direction === 'credit'
          ? 'Credit Income Entry Added'
          : t('billing.expenseRecorded')
      );
      if (ok) onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-lg rounded-lg p-5">
      <DialogHeader title={isEdit ? t('billing.editLedgerTitle') : t('billing.addLedgerTitle')} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
        {canChooseLevel ? (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.expenseLevel')} *</label>
            <div className="flex items-center rounded-[4px] border border-border/70 bg-muted/60 p-0.5">
              {(['wing', 'society'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLevel(l)}
                  className={`h-7.5 flex-1 rounded-[3px] px-3 text-xs font-medium transition-colors ${
                    level === l ? 'bg-primary text-primary-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {l === 'wing' ? t('billing.levelWing') : t('billing.levelSociety')}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {level === 'wing' ? t('billing.levelWingHint') : t('billing.levelSocietyHint')}
            </p>
          </div>
        ) : null}
        {canChooseLevel && level === 'wing' ? (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.community')} *</label>
            <EntitySelect
              value={targetCommunityId || null}
              onChange={(v) => setTargetCommunityId(v ?? '')}
              fetchPage={makeCommunityFetch(organizationId ?? scope.organizationId)}
              resolveLabel={resolveCommunityLabel}
              placeholder={t('billing.selectWing')}
              className="[&>button]:h-9 [&>button]:rounded-[4px] [&>button]:text-xs [&>button]:px-3"
            />
          </div>
        ) : null}
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.ledgerDirection')} *</label>
          <div className="flex items-center rounded-[4px] bg-muted/60 p-0.5 border border-border/70">
            <button
              type="button"
              onClick={() => setDirection('debit')}
              className={`h-7.5 flex-1 rounded-[3px] px-3 text-xs font-medium transition-colors ${
                direction === 'debit' ? 'bg-rose-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Debit (Expense)
            </button>
            <button
              type="button"
              onClick={() => setDirection('credit')}
              className={`h-7.5 flex-1 rounded-[3px] px-3 text-xs font-medium transition-colors ${
                direction === 'credit' ? 'bg-emerald-600 text-white shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Credit (Income / Collection)
            </button>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.colCategory')} *</label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue placeholder={t('billing.selectCategory')} />
            </SelectTrigger>
            <SelectContent>
              {categoryOptions.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.amount')} *</label>
          <Input
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={t('billing.amountPlaceholder')}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.colTitle')} *</label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('billing.expenseTitlePlaceholder')}
            maxLength={200}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.spentOn')} *</label>
          <Input
            type="date"
            value={spentOn}
            onChange={(e) => setSpentOn(e.target.value)}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.colVendor')}</label>
          <Input
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            placeholder={t('billing.vendorPlaceholder')}
            maxLength={200}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.notes')}</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('billing.notesPlaceholder')}
            maxLength={1000}
            rows={3}
            className="w-full resize-none rounded-[4px] border border-input bg-transparent px-3 py-2 text-xs leading-relaxed outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.attachments')}</label>
          <input
            ref={fileInput}
            type="file"
            multiple
            accept="image/*,application/pdf"
            className="hidden"
            onChange={(e) => void addFiles(e.target.files)}
          />
          {attachments.length > 0 ? (
            <ul className="mb-2 space-y-1">
              {attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-2 rounded-[4px] border border-border/70 px-2 py-1.5">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <button type="button" onClick={() => void openAttachment(a.id)} className="min-w-0 flex-1 truncate text-left text-xs text-primary hover:underline">
                    {a.fileName}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                    aria-label={t('billing.removeAttachment')}
                    className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={uploading || attachments.length >= MAX_ATTACHMENTS}
            onClick={() => fileInput.current?.click()}
            className="h-8 rounded-[4px] border-border/80 px-3 text-xs font-medium"
          >
            {uploading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Paperclip className="mr-1.5 h-3.5 w-3.5" />}
            {uploading ? t('billing.uploading') : t('billing.addAttachment')}
          </Button>
          <p className="mt-1 text-[11px] text-muted-foreground">{t('billing.attachmentsHint', { max: MAX_ATTACHMENTS })}</p>
        </div>
      </div>
      <div className="mt-5 pt-3.5 border-t border-border/70 flex items-center justify-end gap-2.5">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80"
        >
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          onClick={submit}
          disabled={busy || !canSubmit}
          className="h-8.5 px-4 rounded-[4px] text-xs font-medium"
        >
          {isEdit ? t('billing.saveChanges') : t('billing.save')}
        </Button>
      </div>
    </Dialog>
  );
}
