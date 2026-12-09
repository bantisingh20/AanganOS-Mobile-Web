import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { maintenanceBilling } from '@shared/services';
import { withToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import type { Option } from './billingConstants';

interface GenerateBillsForm {
  communityId: string;
  periodYear: string;
  periodMonth: string;
  dueDate: string;
}

const EMPTY_FORM: GenerateBillsForm = { communityId: '', periodYear: '', periodMonth: '', dueDate: '' };

export function GenerateBillsDialog({
  open,
  presetCommunityId,
  onClose,
  onDone,
}: {
  open: boolean;
  presetCommunityId?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const now = new Date();
  const form = useFormState<GenerateBillsForm>(EMPTY_FORM);
  const { values } = form;
  const { communityId, periodYear, periodMonth, dueDate } = values;
  const [busy, setBusy] = useState(false);

  const monthOptions = useMemo<Option[]>(
    () => Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: t(`billing.month.${i + 1}`) })),
    [t]
  );

  useEffect(() => {
    if (!open) return;
    form.reset({
      communityId: presetCommunityId ?? '',
      periodYear: String(now.getFullYear()),
      periodMonth: String(now.getMonth() + 1),
      dueDate: '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, presetCommunityId]);

  const yearNum = Number.parseInt(periodYear, 10);
  const monthNum = Number.parseInt(periodMonth, 10);
  const yearValid = Number.isInteger(yearNum) && yearNum >= 2000 && yearNum <= 3000;
  const monthValid = Number.isInteger(monthNum) && monthNum >= 1 && monthNum <= 12;
  const canSubmit = !!communityId && yearValid && monthValid;

  const submit = async () => {
    if (busy || !canSubmit) return;
    setBusy(true);
    try {
      const result = await withToast(() => maintenanceBilling.generateBills({
        communityId,
        periodYear: yearNum,
        periodMonth: monthNum,
        ...(dueDate ? { dueDateUtc: new Date(dueDate).toISOString() } : {}),
      }));
      if (result) {
        toast.success(t('billing.generated', { count: result.billsCreated }));
        onDone();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-lg rounded-lg p-5">
      <DialogHeader title={t('billing.generateTitle')} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
        {!presetCommunityId ? (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.community')} *</label>
            <EntitySelect
              value={communityId || null}
              onChange={(v) => form.setField('communityId', v ?? '')}
              fetchPage={fetchCommunityPage}
              resolveLabel={resolveCommunityLabel}
              placeholder={t('common.selectCommunity')}
              className="[&>button]:h-9 [&>button]:rounded-[4px] [&>button]:text-xs [&>button]:px-3"
            />
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.periodYear')} *</label>
          <Input
            type="number"
            min={2000}
            max={3000}
            {...form.bind('periodYear')}
            placeholder={t('billing.periodYearPlaceholder')}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.periodMonth')} *</label>
          <Select value={periodMonth} onValueChange={(v) => form.setField('periodMonth', v)}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue placeholder={t('billing.selectMonth')} />
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.dueDate')}</label>
          <Input
            type="date"
            {...form.bind('dueDate')}
            className="h-9 text-xs rounded-[4px]"
          />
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
          {t('billing.generate')}
        </Button>
      </div>
    </Dialog>
  );
}
