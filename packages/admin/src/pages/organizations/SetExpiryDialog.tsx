import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { subscriptions } from '@shared/services';
import type { Organization } from '@shared/api/organizations';
import type { SubscriptionStatus, RenewalRequest } from '@shared/api/subscriptions';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';

interface ExpiryForm {
  planMonths: string;
  expiresAt: string;
}

const EMPTY_FORM: ExpiryForm = { planMonths: '12', expiresAt: '' };

export function SetExpiryDialog({
  open,
  org,
  current,
  planOptions,
  onClose,
  onSaved,
  isApprovalRequired,
  request,
}: {
  open: boolean;
  org?: Organization | null;
  current: SubscriptionStatus | null;
  planOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
  isApprovalRequired: boolean;
  request?: RenewalRequest | null;
}) {
  const { t } = useTranslation();
  const form = useFormState<ExpiryForm>(EMPTY_FORM);
  const { values } = form;
  const { planMonths, expiresAt } = values;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      const m = current?.planMonths && current.planMonths > 0 ? String(current.planMonths) : '12';
      let exp: string;
      if (current?.expiresAtUtc) {
        exp = current.expiresAtUtc.slice(0, 10);
      } else {
        const d = new Date();
        d.setMonth(d.getMonth() + Number(m));
        exp = d.toISOString().slice(0, 10);
      }
      form.reset({ planMonths: m, expiresAt: exp });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, current]);

  const submit = async () => {
    if (busy || !org || !expiresAt) return;
    if (isApprovalRequired && !request) {
      toast.error('No renewal request found');
      return;
    }
    setBusy(true);
    try {
      const body = {
        planMonths: Number(planMonths),
        startsAtUtc: new Date().toISOString(),
        expiresAtUtc: new Date(expiresAt).toISOString(),
      };
      const ok = await tryToast(
        () => (isApprovalRequired && request
          ? subscriptions.approveRenewal(request.id, body)
          : subscriptions.setExpiry({ organizationId: org.id, ...body })),
        'Subscription updated',
      );
      if (ok) onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-lg p-5">
      <DialogHeader title={t('orgs.setExpiryTitle')} description={org?.name} />
      <div className="flex flex-col gap-3 pt-1">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('orgs.planDuration')} *</label>
          <Select value={planMonths} onValueChange={(v) => form.setField('planMonths', v)}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {planOptions.map((o) => (
                <SelectItem key={o.value} value={o.value} className="text-xs">
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('orgs.expiryDate')} *</label>
          <Input
            type="date"
            {...form.bind('expiresAt')}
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
          disabled={busy}
          className="h-8.5 px-4 rounded-[4px] text-xs font-medium"
        >
          {t('common.save')}
        </Button>
      </div>
    </Dialog>
  );
}
