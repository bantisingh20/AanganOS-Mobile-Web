import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { maintenanceBilling, units } from '@shared/services';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import type { Option } from './billingConstants';
import { unitLabel } from '@shared/lib/unitLabel';

interface SetChargeForm {
  targetCommunityId: string;
  unitId: string;
  amount: string;
  label: string;
  isActive: boolean;
}

const EMPTY_FORM: SetChargeForm = { targetCommunityId: '', unitId: '', amount: '', label: '', isActive: true };

export function SetChargeDialog({
  open,
  communityId,
  onClose,
  onDone,
}: {
  open: boolean;
  communityId?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const form = useFormState<SetChargeForm>({ ...EMPTY_FORM, targetCommunityId: communityId ?? '' });
  const { values } = form;
  const { targetCommunityId, unitId, amount, label, isActive } = values;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.reset({ ...EMPTY_FORM, targetCommunityId: communityId ?? '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, communityId]);

  const unitsQuery = useAsync(
    (signal) =>
      open && targetCommunityId
        ? units.list({ pageSize: 500 }, { communityId: targetCommunityId }, { signal }).then((d) => d.items).catch(() => [])
        : Promise.resolve([]),
    [open, targetCommunityId]
  );
  const unitOptions = useMemo<Option[]>(
    () =>
      [...(unitsQuery.data ?? [])]
        .map((u) => ({
          value: u.id,
          label: u.floor ? `${unitLabel(u)} · Floor ${u.floor}` : unitLabel(u),
        })),
    [unitsQuery.data]
  );

  const amountNum = Number.parseFloat(amount);
  const amountValid = Number.isFinite(amountNum) && amountNum >= 0;
  const canSubmit = !!targetCommunityId && !!unitId && amountValid;

  const submit = async () => {
    if (busy || !canSubmit) return;
    setBusy(true);
    try {
      const ok = await tryToast(() => maintenanceBilling.setCharge({
        communityId: targetCommunityId,
        unitId,
        amount: amountNum,
        ...(label.trim() ? { label: label.trim() } : {}),
        isActive,
      }), t('billing.chargeSaved'));
      if (ok) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-lg rounded-lg p-5">
      <DialogHeader title={t('billing.setChargeTitle')} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
        {!communityId ? (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.community')} *</label>
            <EntitySelect
              value={targetCommunityId || null}
              onChange={(v) => {
                form.setFields({ targetCommunityId: v ?? '', unitId: '' });
              }}
              fetchPage={fetchCommunityPage}
              resolveLabel={resolveCommunityLabel}
              placeholder={t('common.selectCommunity')}
              className="[&>button]:h-9 [&>button]:rounded-[4px] [&>button]:text-xs [&>button]:px-3"
            />
          </div>
        ) : null}
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('common.unit')} *</label>
          <Select value={unitId} onValueChange={(v) => form.setField('unitId', v)}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue placeholder={t('billing.selectUnit')} />
            </SelectTrigger>
            <SelectContent>
              {unitOptions.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.monthlyAmount')} *</label>
          <Input
            type="number"
            min={0}
            step="0.01"
            {...form.bind('amount')}
            placeholder={t('billing.amountPlaceholder')}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.chargeLabel')}</label>
          <Input
            {...form.bind('label')}
            placeholder={t('billing.chargeLabelPlaceholder')}
            maxLength={200}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <label className="flex items-center gap-2 text-xs font-medium sm:col-span-2 cursor-pointer text-foreground">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => form.setField('isActive', e.target.checked)}
            className="h-3.5 w-3.5 rounded border-input accent-primary"
          />
          {t('common.active')}
        </label>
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
          {t('common.save')}
        </Button>
      </div>
    </Dialog>
  );
}
