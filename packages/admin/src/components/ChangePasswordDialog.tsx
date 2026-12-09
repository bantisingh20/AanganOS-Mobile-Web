import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PASSWORD_MIN_LENGTH, validateNewPassword } from '@shared/features/auth/passwordRules';
import { tryToast } from '@shared/lib/withToast';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { auth } from '@shared/services';
import { useFormState } from '@shared/lib/hooks/useFormState';

interface ChangePasswordForm {
  current: string;
  next: string;
  confirm: string;
}

const EMPTY_FORM: ChangePasswordForm = { current: '', next: '', confirm: '' };

export function ChangePasswordDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const form = useFormState<ChangePasswordForm>(EMPTY_FORM);
  const { values } = form;
  const { current, next, confirm } = values;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.reset(EMPTY_FORM);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const canSubmit = current.length > 0 && next.length >= PASSWORD_MIN_LENGTH && confirm.length > 0;

  const submit = async () => {
    if (busy || !canSubmit) return;
    if (next !== confirm) { toast.error(t('changePwd.mismatch')); return; }
    if (next === current) { toast.error(t('changePwd.sameAsOld')); return; }
    const pwError = validateNewPassword(next);
    if (pwError) { toast.error(t(`forgot.${pwError}`)); return; }
    setBusy(true);
    try {
      if (await tryToast(() => auth.changePassword({ currentPassword: current, newPassword: next }), t('changePwd.success'))) onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-lg p-5">
      <DialogHeader title={t('changePwd.title')} description={t('changePwd.subtitle')} />
      <div className="flex flex-col gap-3 pt-1">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('changePwd.current')}</label>
          <Input type="password" autoFocus {...form.bind('current')} placeholder={t('changePwd.currentPlaceholder')} maxLength={256} className="h-9 text-xs rounded-[4px]" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('changePwd.new')}</label>
          <Input type="password" {...form.bind('next')} placeholder={t('changePwd.newPlaceholder')} maxLength={256} className="h-9 text-xs rounded-[4px]" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('changePwd.confirm')}</label>
          <Input type="password" {...form.bind('confirm')} placeholder={t('changePwd.confirmPlaceholder')} maxLength={256} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} className="h-9 text-xs rounded-[4px]" />
        </div>
      </div>
      <div className="mt-5 pt-3.5 border-t border-border/70 flex items-center justify-end gap-2.5">
        <Button variant="outline" onClick={onClose} className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80">{t('common.cancel')}</Button>
        <Button onClick={submit} disabled={busy || !canSubmit} className="h-8.5 px-4 rounded-[4px] text-xs font-medium bg-emerald-600 hover:bg-emerald-700">{t('changePwd.submit')}</Button>
      </div>
    </Dialog>
  );
}
