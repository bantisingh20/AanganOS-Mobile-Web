import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { maintenanceBilling } from '@shared/services';
import type { MaintenanceBill } from '@shared/api/maintenanceBilling';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';
import type { Option } from './billingConstants';

interface PaymentForm {
  amount: string;
  method: string;
  reference: string;
  paidAt: string;
}

const EMPTY_FORM: PaymentForm = { amount: '', method: '', reference: '', paidAt: '' };

export function RecordPaymentDialog({
  bill,
  methodOptions,
  onClose,
  onDone,
  submitForApproval = false,
}: {
  bill: MaintenanceBill | null;
  methodOptions: Option[];
  onClose: () => void;
  onDone: () => void;
  /** A resident paying their own bill: sent to the admins for approval instead of recorded as paid. */
  submitForApproval?: boolean;
}) {
  const { t } = useTranslation();
  const open = !!bill;
  const form = useFormState<PaymentForm>(EMPTY_FORM);
  const { values } = form;
  const { amount, method, reference, paidAt } = values;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.reset({
      amount: bill?.amountDue != null ? String(bill.amountDue) : '',
      method: methodOptions[0]?.value ?? 'cash',
      reference: '',
      paidAt: '',
    });
    // Only when the dialog opens / the bill changes: callers pass `methodOptions` as a new array each render,
    // which would otherwise wipe the entered values on every parent re-render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bill]);

  const amountNum = Number.parseFloat(amount);
  const amountValid = Number.isFinite(amountNum) && amountNum > 0;
  const canSubmit = !!bill && amountValid && !!method;

  const submit = async () => {
    if (busy || !canSubmit || !bill) return;
    setBusy(true);
    try {
      const body = {
        maintenanceBillId: bill.id,
        amount: amountNum,
        method,
        ...(reference.trim() ? { reference: reference.trim() } : {}),
        ...(paidAt ? { paidAtUtc: new Date(paidAt).toISOString() } : {}),
      };
      const ok = await tryToast(
        () => (submitForApproval ? maintenanceBilling.submitPayment(body) : maintenanceBilling.recordPayment(body)),
        submitForApproval ? t('billing.paymentSubmitted') : t('billing.paymentRecorded'),
      );
      if (ok) onDone();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-lg rounded-lg p-5">
      <DialogHeader title={submitForApproval ? t('billing.submitPaymentTitle') : t('billing.recordPaymentTitle')} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('common.amount')} *</label>
          <Input
            autoFocus
            type="number"
            min={0}
            step="0.01"
            {...form.bind('amount')}
            placeholder={t('billing.amountPlaceholder')}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.method')} *</label>
          <Select value={method} onValueChange={(v) => form.setField('method', v)}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue placeholder={t('billing.selectMethod')} />
            </SelectTrigger>
            <SelectContent>
              {methodOptions.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.reference')}</label>
          <Input
            {...form.bind('reference')}
            placeholder={t('billing.referencePlaceholder')}
            maxLength={200}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium text-foreground">{t('billing.paidAt')}</label>
          <Input
            type="date"
            {...form.bind('paidAt')}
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
          {submitForApproval ? t('billing.submitPayment') : t('billing.recordPayment')}
        </Button>
      </div>
    </Dialog>
  );
}
