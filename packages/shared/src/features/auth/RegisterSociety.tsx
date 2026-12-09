import { useState } from 'react';
import { Building2, Home, User, Mail, Layers, DoorOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TextField } from '@shared/components/form/TextField';
import { PhoneField } from '@shared/components/form/PhoneField';
import { PasswordField } from '@shared/components/form/PasswordField';
import { SelectField } from '@shared/components/form/SelectField';
import { FormBanner } from '@shared/components/form/FormBanner';
import { PrimaryButton } from '@shared/components/form/PrimaryButton';
import { onboarding } from '@shared/services';
import { toFormError, type FormErrorView } from '@shared/api/errors';
import { countryFromValue, validatePhoneNumber } from '@shared/lib/countries';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { validateNewPassword } from './passwordRules';
import { NO_ERROR } from './useLoginForm';

const PLAN_OPTIONS = [
  { value: '1', label: '1 month' },
  { value: '3', label: '3 months' },
  { value: '6', label: '6 months' },
  { value: '9', label: '9 months' },
  { value: '12', label: '12 months' },
];

interface RegisterSocietyForm {
  organizationName: string;
  wingsText: string;
  communityType: string;
  planMonths: string;
  floors: string;
  roomsPerFloor: string;
  adminName: string;
  adminPhone: string;
  adminEmail: string;
  adminPassword: string;
}

const EMPTY_FORM: RegisterSocietyForm = {
  organizationName: '',
  wingsText: '',
  communityType: 'apartment_society',
  planMonths: '12',
  floors: '',
  roomsPerFloor: '',
  adminName: '',
  adminPhone: '',
  adminEmail: '',
  adminPassword: '',
};

export interface RegisterSocietyProps {
  onSuccess: (message: string) => void;
  submitLabel?: string;
  twoColumn?: boolean;
  compact?: boolean;
}

export function RegisterSociety({
  onSuccess,
  submitLabel,
  twoColumn = true,
  compact = true,
}: RegisterSocietyProps) {
  const { t } = useTranslation();

  const TYPES = [
    { value: 'apartment_society', label: t('society.typeApartment') },
    { value: 'gated_community', label: t('society.typeGated') },
    { value: 'villa_bungalow', label: t('society.typeVilla') },
    { value: 'townhouse', label: t('society.typeTownhouse') },
    { value: 'mixed', label: t('society.typeMixed') },
  ];

  const form = useFormState<RegisterSocietyForm>(EMPTY_FORM);
  const { values } = form;
  const {
    organizationName, wingsText, communityType, planMonths, floors, roomsPerFloor,
    adminName, adminPhone, adminEmail, adminPassword,
  } = values;

  const parseWings = (text: string): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of text.split(/[,\n]+/)) {
      const name = raw.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out;
  };
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormErrorView>(NO_ERROR);

  const validate = (): boolean => {
    const fieldErrors: Record<string, string> = {};
    if (!organizationName.trim()) fieldErrors.organizationName = t('society.enterSociety');
    if (adminEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) fieldErrors.adminEmail = t('society.invalidEmail');
    if (parseWings(wingsText).length === 0) fieldErrors.wings = t('society.enterWings');
    if (!adminName.trim()) fieldErrors.adminName = t('society.enterAdmin');
    const country = countryFromValue(adminPhone);
    if (adminPhone.trim() && adminPhone.trim() !== country.dialCode) {
      const phoneError = validatePhoneNumber(adminPhone, country.code);
      if (phoneError) fieldErrors.adminPhone = phoneError;
    }
    const pwError = validateNewPassword(adminPassword);
    if (pwError) fieldErrors.adminPassword = pwError === 'ruleLength' ? t('society.minPassword') : t(`forgot.${pwError}`);
    const nFloors = floors.trim() ? Number(floors) : 0;
    const nRooms = roomsPerFloor.trim() ? Number(roomsPerFloor) : 0;
    if (floors.trim() && (!Number.isInteger(nFloors) || nFloors < 0 || nFloors > 200)) fieldErrors.floors = t('society.floorsInvalid');
    if (roomsPerFloor.trim() && (!Number.isInteger(nRooms) || nRooms < 0 || nRooms > 200)) fieldErrors.roomsPerFloor = t('society.roomsInvalid');
    if (Object.keys(fieldErrors).length > 0) {
      setError({ message: '', fieldErrors });
      return false;
    }
    return true;
  };

  const submit = async () => {
    if (busy) return;
    setError(NO_ERROR);
    if (!validate()) return;
    setBusy(true);
    try {
      const wings = parseWings(wingsText);
      const result = await onboarding.registerSociety({
        organizationName: organizationName.trim(),
        communityName: wings[0] ?? '',
        propertyType: communityType,
        communityType,
        adminName: adminName.trim(),
        adminPassword,
        planMonths: Number(planMonths),
        wings,
        ...(floors.trim() ? { floors: Number(floors) } : {}),
        ...(roomsPerFloor.trim() ? { roomsPerFloor: Number(roomsPerFloor) } : {}),
        ...(adminEmail.trim() ? { adminEmail: adminEmail.trim() } : {}),
        ...(adminPhone.trim() && adminPhone.trim() !== countryFromValue(adminPhone).dialCode ? { adminPhone: adminPhone.trim() } : {}),
      });
      onSuccess(result.message || '');
    } catch (err) {
      const fe = toFormError(err);
      if (fe.message.toLowerCase().includes('organization with this name') || fe.message.toLowerCase().includes('already exists')) {
        fe.fieldErrors = { ...fe.fieldErrors, organizationName: fe.message };
      }
      setError(fe);
    } finally {
      setBusy(false);
    }
  };

  const fieldSize = compact ? 'sm' : 'lg';
  const rowClass = twoColumn
    ? compact
      ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5'
      : 'grid grid-cols-1 gap-3 sm:grid-cols-2'
    : compact
    ? 'flex flex-col gap-2'
    : 'flex flex-col gap-3';

  return (
    <div className={compact ? 'flex flex-col gap-2 sm:gap-2.5' : 'flex flex-col gap-3'}>
      <FormBanner message={error.message} />

      <TextField
        label={t('society.societyName')}
        icon={Building2}
        size={fieldSize}
        {...form.bind('organizationName')}
        {...(error.fieldErrors.organizationName ? { error: error.fieldErrors.organizationName } : {})}
        placeholder={t('society.societyPlaceholder')}
        disabled={busy}
      />

      <div className={rowClass}>
        <TextField
          label={t('society.wings')}
          icon={Home}
          size={fieldSize}
          {...form.bind('wingsText')}
          {...(error.fieldErrors.wings ? { error: error.fieldErrors.wings } : {})}
          placeholder={t('society.wingsPlaceholder')}
          disabled={busy}
        />
        <SelectField
          label={t('common.type')}
          size={fieldSize}
          value={communityType}
          options={TYPES}
          onChange={(v) => form.setField('communityType', v)}
          disabled={busy}
        />
      </div>

      <div className={rowClass}>
        <TextField
          label={t('society.floors')}
          icon={Layers}
          size={fieldSize}
          type="number"
          inputMode="numeric"
          min={0}
          max={200}
          {...form.bind('floors')}
          {...(error.fieldErrors.floors ? { error: error.fieldErrors.floors } : {})}
          placeholder={t('society.floorsPlaceholder')}
          disabled={busy}
        />
        <TextField
          label={t('society.roomsPerFloor')}
          icon={DoorOpen}
          size={fieldSize}
          type="number"
          inputMode="numeric"
          min={0}
          max={200}
          {...form.bind('roomsPerFloor')}
          {...(error.fieldErrors.roomsPerFloor ? { error: error.fieldErrors.roomsPerFloor } : {})}
          placeholder={t('society.roomsPlaceholder')}
          disabled={busy}
        />
      </div>

      <p className={`text-muted-foreground ${compact ? '-mt-1 text-[11px] leading-tight' : '-mt-1 text-xs'}`}>
        {t('society.wingsHint')}
      </p>

      <div className={rowClass}>
        <SelectField
          label={t('society.subscriptionDuration')}
          size={fieldSize}
          value={planMonths}
          options={PLAN_OPTIONS}
          onChange={(v) => form.setField('planMonths', v)}
          disabled={busy}
        />
        <TextField
          label={t('society.adminName')}
          icon={User}
          size={fieldSize}
          {...form.bind('adminName')}
          {...(error.fieldErrors.adminName ? { error: error.fieldErrors.adminName } : {})}
          placeholder={t('society.adminNamePlaceholder')}
          disabled={busy}
        />
      </div>

      <div className={rowClass}>
        <PhoneField
          size={fieldSize}
          label={t('society.phone')}
          value={adminPhone}
          onChange={(v) => form.setField('adminPhone', v)}
          {...(error.fieldErrors.adminPhone ? { error: error.fieldErrors.adminPhone } : {})}
          disabled={busy}
          placeholder={t('society.phonePlaceholder')}
        />
        <TextField
          label={t('common.email')}
          icon={Mail}
          size={fieldSize}
          type="email"
          {...form.bind('adminEmail')}
          {...(error.fieldErrors.adminEmail ? { error: error.fieldErrors.adminEmail } : {})}
          placeholder={t('society.emailPlaceholder')}
          disabled={busy}
        />
      </div>

      <PasswordField
        label={t('society.adminPassword')}
        size={fieldSize}
        value={adminPassword}
        onChange={(v) => form.setField('adminPassword', v)}
        {...(error.fieldErrors.adminPassword ? { error: error.fieldErrors.adminPassword } : {})}
        disabled={busy}
        placeholder={t('society.passwordPlaceholder')}
        onEnter={submit}
      />

      <PrimaryButton
        label={submitLabel ?? t('society.submit')}
        loading={busy}
        onClick={submit}
        className={compact ? 'h-11 rounded-lg text-sm font-semibold' : ''}
      />
    </div>
  );
}
