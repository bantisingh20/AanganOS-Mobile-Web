import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { roles } from '@shared/services';
import type { Role } from '@shared/api/roles';
import { withToast } from '@shared/lib/withToast';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { SCOPE_PLATFORM, SCOPE_COMMUNITY } from './roleConstants';

interface RoleForm {
  name: string;
  code: string;
  scope: number;
  communityId: string;
}

const EMPTY_FORM: RoleForm = { name: '', code: '', scope: SCOPE_PLATFORM, communityId: '' };

/** Code suggested from the display name: 'Society Manager' -> 'SocietyManager'. */
const codeFromName = (value: string) =>
  value.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1)).join('').replace(/^[0-9]+/, '').slice(0, 64);

/** Same rule as the backend: letters, digits, '_', '-', '.', starting with a letter. */
const CODE_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]*$/;

export function RoleBasicDialog({
  open, role, cloneSource, onClose, onSaved,
}: {
  open: boolean; role?: Role | null; cloneSource?: Role | null; onClose: () => void; onSaved: (savedRole: Role) => void;
}) {
  const { t } = useTranslation();
  const isEdit = !!role;
  const isClone = !!cloneSource && !role;

  const form = useFormState<RoleForm>(EMPTY_FORM);
  const { values } = form;
  const { name, code, scope, communityId } = values;
  const [busy, setBusy] = useState(false);
  // Until the user types a code, keep suggesting one from the name (create / duplicate only).
  const [codeTouched, setCodeTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (role) {
      form.reset({ name: role.name, code: role.code, scope: role.scope, communityId: role.communityId ?? '' });
    } else if (cloneSource) {
      const cloneName = `${cloneSource.name} (Copy)`;
      form.reset({ name: cloneName, code: codeFromName(cloneName), scope: cloneSource.scope, communityId: cloneSource.communityId ?? '' });
    } else {
      form.reset(EMPTY_FORM);
    }
    setCodeTouched(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, role, cloneSource]);

  const codeValid = isEdit || CODE_PATTERN.test(code.trim());
  const canSubmit = !!name.trim() && codeValid && (scope === SCOPE_PLATFORM || !!communityId);

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (busy || !canSubmit) return;
    setBusy(true);
    try {
      const permissions = isClone && cloneSource ? cloneSource.permissions : role ? role.permissions : [];
      const body = {
        name: name.trim(), ...(isEdit ? {} : { code: code.trim() }), scope, communityId: scope === SCOPE_COMMUNITY ? communityId || null : null, permissions,
      };

      const result = await withToast(
        () => (isEdit ? roles.update(role!.id, body) : roles.create(body)),
        isEdit ? t('roles.updated') : isClone ? 'Role duplicated successfully' : t('roles.created'),
      );
      if (result) onSaved(result);
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-xl p-5">
      <DialogHeader title={isEdit ? t('roles.editTitle') : isClone ? 'Duplicate Role' : t('roles.addTitle')} />
      <form onSubmit={submit} className="flex flex-col gap-3 pt-1">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('roles.nameLabel')} *</label>
          <Input autoFocus value={name} maxLength={200} placeholder="e.g. Society Manager, Guard" className="h-9 text-xs rounded-md"
            onChange={(e) => form.setFields(!isEdit && !codeTouched
              ? { name: e.target.value, code: codeFromName(e.target.value) }
              : { name: e.target.value })} />
          <p className="mt-1 text-[11px] text-muted-foreground">{t('roles.nameHint')}</p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('roles.codeLabel')} *</label>
          <Input value={code} disabled={isEdit} maxLength={64} placeholder="SocietyManager" className="h-9 font-mono text-xs rounded-md"
            onChange={(e) => { setCodeTouched(true); form.setField('code', e.target.value.replace(/\s+/g, '')); }} />
          <p className={`mt-1 text-[11px] ${!isEdit && code && !codeValid ? 'text-destructive' : 'text-muted-foreground'}`}>
            {isEdit ? t('roles.codeLocked') : t('roles.codeHint')}
          </p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('roles.scopeLabel')} *</label>
          <Select value={String(scope)} onValueChange={(v) => { const n = Number(v); form.setFields(n === SCOPE_PLATFORM ? { scope: n, communityId: '' } : { scope: n }); }}>
            <SelectTrigger className="h-9 w-full rounded-md text-xs bg-background"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={String(SCOPE_PLATFORM)}>Society-wide (All Communities)</SelectItem>
              <SelectItem value={String(SCOPE_COMMUNITY)}>Specific Community Only</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {scope === SCOPE_COMMUNITY && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.community')} *</label>
            <EntitySelect value={communityId || null} onChange={(v) => form.setField('communityId', v ?? '')} fetchPage={fetchCommunityPage} resolveLabel={resolveCommunityLabel} placeholder={t('common.selectCommunity')}
              className="[&>button]:h-9 [&>button]:rounded-md [&>button]:text-xs [&>button]:px-3" />
          </div>
        )}
        <div className="mt-2 pt-3 border-t border-border/70 flex items-center justify-end gap-2.5">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80">
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={busy || !canSubmit} className="h-8.5 px-4 rounded-[4px] text-xs font-medium">
            {busy ? t('common.saving', 'Saving...') : isEdit ? t('common.saveChanges') : isClone ? 'Duplicate Role' : t('roles.create')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
