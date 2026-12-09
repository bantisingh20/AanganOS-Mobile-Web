import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { PhoneField } from '@shared/components/form/PhoneField';
import { adminUsers, communities } from '@shared/services';
import type { AdminUser } from '@shared/api/adminUsers';
import type { Role } from '@shared/api/roles';
import { cn } from '@shared/lib/utils';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import { useScope } from '@shared/lib/hooks/useScope';

export const ROLE_POWER = 'PowerUser';
export const ROLE_ORG = 'OrganizationAdmin';
export const ROLE_COMMUNITY = 'CommunityAdmin';

interface AdminUserForm {
  name: string;
  phone: string;
  email: string;
  password: string;
  roleName: string;
  active: boolean;
  organizationId: string | null;
  communityId: string | null;
}

const EMPTY_FORM: AdminUserForm = {
  name: '',
  phone: '',
  email: '',
  password: '',
  roleName: '',
  active: true,
  organizationId: null,
  communityId: null,
};

export function AdminUserFormDialog({
  open, admin, creatableRoles, dbRoles, onClose, onSaved,
}: {
  open: boolean;
  admin?: AdminUser | null;
  creatableRoles: string[];
  dbRoles?: Role[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isEdit = !!admin;
  const form = useFormState<AdminUserForm>(EMPTY_FORM);
  const { values } = form;
  const { name, phone, email, password, roleName, active, organizationId, communityId } = values;
  const [busy, setBusy] = useState(false);

  const selectedRoleObj = useMemo(
    () => dbRoles?.find((r) => r.code.toLowerCase() === roleName.toLowerCase()),
    [dbRoles, roleName],
  );
  const isCommunityScope = selectedRoleObj ? selectedRoleObj.scope !== 0 : roleName === ROLE_COMMUNITY;
  const isOrgScope = roleName === ROLE_ORG;

  const needsOrg = isOrgScope || isCommunityScope;
  // New admins are created in the session society (admin header).
  const sessionOrgId = useScope().organizationId ?? null;
  const needsCommunity = isCommunityScope;

  // `n` is the role code (the select value); show the role's display name.
  const roleLabel = (n: string) => {
    const fromDb = dbRoles?.find((r) => r.code.toLowerCase() === n.toLowerCase());
    if (fromDb) return fromDb.name;
    if (n === ROLE_POWER) return t('adminUsers.rolePower');
    if (n === ROLE_ORG) return t('adminUsers.roleOrg');
    if (n === ROLE_COMMUNITY) return t('adminUsers.roleCommunity');
    return n;
  };

  const roleChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of creatableRoles) {
      const trimmed = r.trim();
      if (trimmed && !seen.has(trimmed.toLowerCase())) {
        seen.add(trimmed.toLowerCase());
        list.push(trimmed);
      }
    }
    if (admin) {
      for (const r of admin.roles) {
        const trimmed = r.trim();
        if (trimmed && !seen.has(trimmed.toLowerCase())) {
          seen.add(trimmed.toLowerCase());
          list.push(trimmed);
        }
      }
    }
    return list;
  }, [creatableRoles, admin]);

  // Reset only when the dialog opens / the edited admin changes. Depends on the first creatable
  // role (a primitive) rather than the `creatableRoles` array, so a new array instance from the
  // parent can't wipe what the user has typed.
  const defaultRole = creatableRoles[0] ?? '';
  useEffect(() => {
    if (!open) return;
    const assignedCommId = admin?.assignments.find((a) => a.communityId)?.communityId ?? null;
    form.reset({
      name: admin?.name ?? '',
      phone: admin?.phone ?? '',
      email: admin?.email ?? '',
      password: '',
      roleName: admin?.roles[0] ?? defaultRole,
      active: admin?.status !== 'Suspended',
      organizationId: sessionOrgId,
      communityId: assignedCommId,
    });
    if (assignedCommId) {
      communities.get(assignedCommId).then((c) => {
        if (c?.organizationId) form.setField('organizationId', c.organizationId);
      }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, admin, defaultRole]);

  const submit = async () => {
    if (busy || !roleName) return;
    const loginIdentifier = phone.trim() || email.trim();
    if (!isEdit && (!loginIdentifier || password.length < 8)) { toast.error(t('adminUsers.needCredentials')); return; }
    if (isEdit && password && password.length < 8) { toast.error(t('adminUsers.needCredentials')); return; }
    if (needsOrg && !organizationId && !(isEdit && needsCommunity && communityId)) { toast.error(t('adminUsers.needOrg')); return; }
    if (needsCommunity && !communityId) { toast.error(t('common.communityRequired')); return; }
    setBusy(true);
    try {
      const ok = await tryToast(() => (isEdit
        ? adminUsers.update(admin!.id, {
          name: name.trim() || null,
          password: password ? password : null,
          roleName,
          status: active ? 'Active' : 'Suspended',
          organizationId: needsOrg ? organizationId : null,
          communityId: needsCommunity ? communityId : null,
        })
        : adminUsers.create({
          name: name.trim() || null,
          identifier: loginIdentifier,
          password,
          roleName,
          organizationId: needsOrg ? organizationId : null,
          communityId: needsCommunity ? communityId : null,
        })), isEdit ? t('adminUsers.updated') : t('adminUsers.created'));
      if (ok) onSaved();
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md p-5 rounded-lg">
      <DialogHeader title={isEdit ? t('adminUsers.editTitle') : t('adminUsers.addTitle')} />
      <div className="flex flex-col gap-3 pt-1">
        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('common.name')}</label>
          <Input {...form.bind('name')} placeholder={t('adminUsers.namePlaceholder')} maxLength={200} className="h-9 text-xs rounded-[4px]" />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('common.role')} *</label>
          <Select value={roleName} onValueChange={(v) => form.setFields({ roleName: v, communityId: null })}>
            <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
              <SelectValue placeholder={t('adminUsers.selectRole')} />
            </SelectTrigger>
            <SelectContent>
              {roleChoices.map((r) => <SelectItem key={r} value={r} className="text-xs">{roleLabel(r)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {isEdit ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('adminUsers.activeLabel')}</label>
            <div className="flex gap-1 rounded-[4px] bg-muted/60 p-0.5 border border-border/80">
              <button type="button" onClick={() => form.setField('active', true)} className={cn('flex-1 rounded-[3px] py-1 text-xs font-medium transition-colors', active ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground')}>{t('common.active')}</button>
              <button type="button" onClick={() => form.setField('active', false)} className={cn('flex-1 rounded-[3px] py-1 text-xs font-medium transition-colors', !active ? 'bg-background text-rose-600 shadow-xs' : 'text-muted-foreground')}>{t('adminUsers.statusSuspended')}</button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">{t('common.phone')}</label>
              <PhoneField value={phone} onChange={(v) => form.setField('phone', v)} placeholder={t('adminUsers.phonePlaceholder')} size="sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-foreground">{t('common.email')}</label>
              <Input {...form.bind('email')} placeholder={t('adminUsers.emailPlaceholder')} maxLength={256} className="h-9 text-xs rounded-[4px]" />
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{isEdit ? t('adminUsers.newPassword') : t('common.password')} {isEdit ? '' : '*'}</label>
          <Input type="password" {...form.bind('password')} placeholder={isEdit ? t('adminUsers.newPasswordPlaceholder') : t('adminUsers.passwordPlaceholder')} maxLength={256} className="h-9 text-xs rounded-[4px]" />
        </div>

        {needsCommunity && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.community')} *</label>
            <EntitySelect value={communityId} onChange={(v) => form.setField('communityId', v)} fetchPage={fetchCommunityPage} resolveLabel={resolveCommunityLabel} placeholder={t('common.selectCommunity')} className="[&>button]:h-9 [&>button]:rounded-[4px] [&>button]:text-xs [&>button]:px-3" />
          </div>
        )}
      </div>

      <div className="mt-5 pt-3.5 border-t border-border/70 flex items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onClose} className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80">
          {t('common.cancel')}
        </Button>
        <Button type="button" onClick={submit} disabled={busy || !roleName} className="h-8.5 px-4 rounded-[4px] text-xs font-medium">
          {isEdit ? t('common.saveChanges') : t('adminUsers.createUser')}
        </Button>
      </div>
    </Dialog>
  );
}
