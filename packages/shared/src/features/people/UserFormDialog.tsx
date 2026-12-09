import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { PhoneField } from '@shared/components/form/PhoneField';
import { residents, users, adminUsers, communities, units } from '@shared/services';
import type { Resident } from '@shared/api/residents';
import type { Role } from '@shared/api/roles';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { useScope } from '@shared/lib/hooks/useScope';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { toFormError } from '@shared/api/errors';
import { validatePhone, validateEmail } from '@shared/lib/validation';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import { unitLabel } from '@shared/lib/unitLabel';

interface UserForm {
  residentType: string;
  roleName: string;
  communityId: string | null;
  organizationId: string | null;
  name: string;
  phone: string;
  email: string;
  unitId: string | null;
  password: string;
}

const EMPTY_FORM: UserForm = {
  residentType: 'owner',
  roleName: '',
  communityId: null,
  organizationId: null,
  name: '',
  phone: '',
  email: '',
  unitId: null,
  password: '',
};

export function UserFormDialog({
  open, person, presetCommunityId, dbRoles, onClose, onSaved,
}: {
  open: boolean;
  person?: Resident | null;
  presetCommunityId?: string;
  dbRoles?: Role[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const scope = useScope();
  const isEdit = !!person;
  const form = useFormState<UserForm>(EMPTY_FORM);
  const { values } = form;
  const { residentType, roleName, communityId, organizationId, name, phone, email, unitId, password } = values;
  const [originalUnitId, setOriginalUnitId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const roleChoices = useMemo(() => {
    const seen = new Set<string>();
    const list: { value: string; label: string }[] = [];
    // value = role code (sent to the API, used in checks); label = role display name.
    (dbRoles ?? []).forEach((r) => {
      const code = r.code?.trim();
      if (code && !seen.has(code.toLowerCase())) {
        seen.add(code.toLowerCase());
        list.push({ value: code, label: r.name?.trim() || code });
      }
    });
    const personCode = person?.roles?.[0]?.trim();
    if (personCode && !seen.has(personCode.toLowerCase())) {
      seen.add(personCode.toLowerCase());
      list.push({ value: personCode, label: person?.roleName?.trim() || personCode });
    }
    return list;
  }, [dbRoles, person?.roles, person?.roleName]);

  const isResident = roleName.toLowerCase() !== 'security' && residentType !== 'security';
  const isOrgAdmin = roleName.toLowerCase() === 'organizationadmin';
  const effectiveCommunityId = communityId ?? presetCommunityId ?? undefined;
  // Primitive stand-in for `roleChoices` in the reset effect: the parent may pass a fresh `dbRoles` array
  // on each render (`?? []`), and an array dep would then reset the typed values on every parent render.
  const roleChoicesKey = roleChoices.map((c) => c.value).join('|');

  useEffect(() => {
    if (!open) return;
    const rawType = (person?.residentType ?? 'owner').toLowerCase();
    const resolvedType = rawType.includes('security') ? 'security' : rawType.includes('tenant') ? 'tenant' : 'owner';

    const initialRole = person?.roles?.[0] ?? '';
    const match = roleChoices.find((c) => c.value.toLowerCase() === initialRole.toLowerCase());

    const commId = person?.communityId ?? presetCommunityId ?? null;
    const initialOrgId = person?.organizationId ?? null;

    form.reset({
      residentType: resolvedType,
      roleName: match ? match.value : (initialRole || roleChoices[0]?.value || 'Resident'),
      communityId: commId,
      organizationId: initialOrgId,
      name: person?.name ?? '',
      phone: person?.phone ?? '',
      email: person?.email ?? '',
      unitId: null,
      password: '',
    });
    setOriginalUnitId(null);

    if (!initialOrgId && commId) {
      communities.get(commId).then((c) => {
        if (c?.organizationId) form.setField('organizationId', c.organizationId);
      }).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, person, presetCommunityId, roleChoicesKey]);

  const householdQuery = useAsync(
    (signal) => (open && isEdit && person?.id ? residents.listHousehold(person.id, { signal }).catch(() => []) : Promise.resolve([])),
    [open, isEdit, person?.id],
  );
  useEffect(() => {
    if (!isEdit) return;
    const current = householdQuery.data?.[0]?.unitId ?? null;
    if (current) {
      form.setField('unitId', current);
      setOriginalUnitId(current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [householdQuery.data, isEdit]);

  const editCommunityId = person?.communityId ?? communityId ?? undefined;
  const unitListCommunityId = isEdit ? editCommunityId : effectiveCommunityId;
  const loadUnits = open && isResident && !!unitListCommunityId;

  const unitQuery = useAsync(
    async (signal) => {
      if (!loadUnits || !unitListCommunityId) return [];
      try {
        const d = await units.list({ pageSize: 200 }, { communityId: unitListCommunityId }, { signal });
        return d.items;
      } catch { return []; }
    },
    [loadUnits, unitListCommunityId],
  );
  const unitOptions = (unitQuery.data ?? []).map((u) => ({
    value: u.id,
    label: u.floor ? `${unitLabel(u)} · ${t('common.floor')} ${u.floor}` : unitLabel(u),
  }));

  const submit = async () => {
    if (busy) return;
    if (!name.trim()) { toast.error(t('users.needName')); return; }
    const finalRole = roleName.trim() || 'Resident';

    if (isEdit) {
      setBusy(true);
      try {
        const nextType = residentType === 'security' ? 'security' : (residentType || 'owner').toLowerCase();

        await residents.update(person!.id, {
          name: name.trim(),
          residentType: nextType,
          phone: phone.trim() || null,
          updatePhone: true,
          email: email.trim() || null,
          updateEmail: true,
        });

        if (isResident && unitId && unitId !== originalUnitId) {
          await residents.associateHousehold(person!.id, { unitId, relationship: 'owner' });
        }

        if (person!.userId) {
          await users.update(person!.userId, {
            name: name.trim(),
            phone: phone.trim() || null,
            email: email.trim() || null,
          });

          if (finalRole && finalRole !== person!.roles?.[0]) {
            await adminUsers.update(person!.userId, {
              name: name.trim() || null,
              roleName: finalRole,
              status: 'Active',
              organizationId: isOrgAdmin ? organizationId ?? scope.organizationId ?? null : null,
              communityId: effectiveCommunityId ?? person!.communityId ?? null,
            }).catch(() => undefined);
          }
        }

        toast.success(t('users.updated'));
        onSaved();
      } catch (err) { toast.error(toFormError(err).message); }
      finally { setBusy(false); }
      return;
    }

    if (isResident && !effectiveCommunityId) { toast.error(t('common.selectCommunity')); return; }
    const identifier = phone.trim() || email.trim();
    if (!identifier) { toast.error(t('users.needPhone')); return; }
    if (phone.trim()) {
      const pErr = validatePhone(phone, false);
      if (pErr) { toast.error(pErr); return; }
    }
    if (email.trim()) {
      const eErr = validateEmail(email, false);
      if (eErr) { toast.error(eErr); return; }
    }
    if (isResident && !unitId) { toast.error(t('users.needUnit')); return; }
    if (password.length < 4) { toast.error(t('users.needPassword')); return; }

    setBusy(true);
    try {
      const created = await residents.create({
        communityId: effectiveCommunityId ?? undefined,
        name: name.trim(),
        residentType: (residentType || 'owner').toLowerCase(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
      });

      if (isResident && unitId) {
        await residents.associateHousehold(created.id, { unitId, relationship: 'owner' });
      }

      await residents.createLogin(created.id, { identifier, password, roleName: finalRole });
      toast.success(t('users.created'));
      onSaved();
    } catch (err) { toast.error(toFormError(err).message); }
    finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md p-5 rounded-lg">
      <DialogHeader title={isEdit ? t('users.editTitle') : t('users.addTitle')} />
      <div className="flex flex-col gap-3 pt-1">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.residentType')}</label>
            <Select value={residentType} onValueChange={(v) => form.setFields({ residentType: v, unitId: null })}>
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="owner" className="text-xs">{t('users.roleResident', 'Resident / Owner')}</SelectItem>
                <SelectItem value="tenant" className="text-xs">{t('users.roleTenant', 'Tenant')}</SelectItem>
                <SelectItem value="security" className="text-xs">{t('users.roleSecurity', 'Security')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.role')}</label>
            <Select
              value={roleName}
              onValueChange={(v) => {
                if (v.toLowerCase() === 'security') {
                  form.setFields({ roleName: v, residentType: 'security', unitId: null });
                } else if (residentType === 'security') {
                  form.setFields({ roleName: v, residentType: 'owner' });
                } else {
                  form.setField('roleName', v);
                }
              }}
            >
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue placeholder={t('users.selectRole', 'Select Role')} />
              </SelectTrigger>
              <SelectContent>
                {roleChoices.map((c) => (
                  <SelectItem key={c.value} value={c.value} className="text-xs">{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {!presetCommunityId && isResident && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.community')}</label>
            <EntitySelect value={communityId} onChange={(v) => form.setFields({ communityId: v, unitId: null })} fetchPage={fetchCommunityPage} resolveLabel={resolveCommunityLabel} placeholder={t('users.selectWingTower')} className="[&>button]:h-9 [&>button]:rounded-[4px] [&>button]:text-xs [&>button]:px-3" />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('common.fullName')} *</label>
          <Input autoFocus {...form.bind('name')} placeholder={t('users.namePlaceholder')} maxLength={200} className="h-9 text-xs rounded-[4px]" />
        </div>

        {/* <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"> */}
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('users.phone')}</label>
            <PhoneField value={phone} onChange={(v) => form.setField('phone', v)} placeholder={t('users.phonePlaceholder')} size="sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('users.email')}</label>
            <Input {...form.bind('email')} placeholder={t('common.emailPlaceholder')} maxLength={256} className="h-9 text-xs rounded-[4px]" />
          </div>
        {/* </div> */}

        {isResident && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{isEdit ? t('users.unitWing') : t('users.unit')} *</label>
            <Select value={unitId ?? ''} onValueChange={(v) => form.setField('unitId', v)} disabled={!unitListCommunityId}>
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue placeholder={unitListCommunityId ? t('users.selectUnit') : t('users.selectCommunityFirst')} />
              </SelectTrigger>
              <SelectContent>
                {unitOptions.map((u) => <SelectItem key={u.value} value={u.value} className="text-xs">{u.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}

        {!isEdit && (
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('users.password')} *</label>
            <Input type="password" {...form.bind('password')} placeholder={t('users.passwordPlaceholder')} maxLength={128} className="h-9 text-xs rounded-[4px]" />
          </div>
        )}
      </div>

      <div className="mt-5 pt-3.5 border-t border-border/70 flex items-center justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onClose} className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80">
          {t('common.cancel')}
        </Button>
        <Button type="button" onClick={submit} disabled={busy || !name.trim()} className="h-8.5 px-4 rounded-[4px] text-xs font-medium">
          {isEdit ? t('common.saveChanges') : t('users.createPerson')}
        </Button>
      </div>
    </Dialog>
  );
}
