import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { communities, organizations } from '@shared/services';
import type { Community } from '@shared/api/communities';
import type { Organization } from '@shared/api/organizations';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';

interface CommunityForm {
  name: string;
  code: string;
  orgId: string;
}

const EMPTY_FORM: CommunityForm = { name: '', code: '', orgId: '' };

export function CommunityFormDialog({
  open,
  community,
  presetOrgId,
  onClose,
  onSaved,
}: {
  open: boolean;
  community?: Community | null;
  presetOrgId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isEdit = !!community;
  const form = useFormState<CommunityForm>(EMPTY_FORM);
  const { values } = form;
  const { name, code, orgId } = values;
  const [busy, setBusy] = useState(false);

  const orgQuery = useAsync(
    (signal) => (open && !isEdit ? organizations.list({ pageSize: 200 }, { signal }).catch(() => null) : Promise.resolve(null)),
    [open, isEdit],
  );
  const orgOptions = useMemo(
    () => (orgQuery.data?.items ?? []).map((o: Organization) => ({ value: o.id, label: o.name })),
    [orgQuery.data],
  );

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: community?.name ?? '',
      code: community?.code ?? '',
      orgId: presetOrgId ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, community, presetOrgId]);

  const submit = async () => {
    if (busy || !name.trim()) return;
    if (!isEdit && !orgId) {
      toast.error(t('common.selectOrganization'));
      return;
    }
    setBusy(true);
    try {
      const ok = await tryToast(
        () => (isEdit
          // '' clears the code on edit; on create a blank code is simply not sent.
          ? communities.update(community!.id, { name: name.trim(), code: code.trim() })
          : communities.create({ organizationId: orgId, name: name.trim(), ...(code.trim() ? { code: code.trim() } : {}) })),
        isEdit ? t('communities.updated') : t('communities.created'),
      );
      if (ok) onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-lg p-5">
      <DialogHeader title={isEdit ? t('communities.editTitle') : t('communities.addTitle')} />
      <div className="flex flex-col gap-3 pt-1">
        {!isEdit && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.organization')} *</label>
            <Select value={orgId} onValueChange={(v) => form.setField('orgId', v)}>
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue placeholder={t('communities.selectOrgPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {orgOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-xs">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('communities.name')} *</label>
          <Input
            autoFocus
            {...form.bind('name')}
            placeholder={t('communities.namePlaceholder')}
            maxLength={256}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('communities.code')}</label>
          <Input
            value={code}
            onChange={(e) => form.setField('code', e.target.value.replace(/\s+/g, ''))}
            placeholder={t('communities.codePlaceholder')}
            maxLength={20}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            className="h-9 text-xs rounded-[4px]"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">{t('communities.codeHint')}</p>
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
          disabled={busy || !name.trim()}
          className="h-8.5 px-4 rounded-[4px] text-xs font-medium"
        >
          {isEdit ? t('common.saveChanges') : t('communities.createCommunity')}
        </Button>
      </div>
    </Dialog>
  );
}
