import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { EntitySelect } from '@shared/components/form/EntitySelect';
import { units } from '@shared/services';
import { fetchCommunityPage, resolveCommunityLabel } from '@shared/lib/entityFetchers';
import type { Unit } from '@shared/api/units';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';

export type Option = { value: string; label: string };

interface UnitForm {
  communityId: string;
  unitNumber: string;
  unitType: string;
  unitStatus: string;
  floor: string;
  bedrooms: string;
}

const EMPTY_FORM: UnitForm = { communityId: '', unitNumber: '', unitType: '', unitStatus: 'vacant', floor: '', bedrooms: '' };

export function UnitFormDialog({
  open,
  unit,
  presetCommunityId,
  typeOptions,
  statusOptions,
  onClose,
  onSaved,
}: {
  open: boolean;
  unit?: Unit | null;
  presetCommunityId?: string;
  typeOptions: Option[];
  statusOptions: Option[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const isEdit = !!unit;
  const form = useFormState<UnitForm>(EMPTY_FORM);
  const { values } = form;
  const { communityId, unitNumber, unitType, unitStatus, floor, bedrooms } = values;
  const [busy, setBusy] = useState(false);

  // Depend on the first type option (a primitive), not the `typeOptions` array, so a new array
  // instance from the parent can't reset the form while the user is typing.
  const defaultType = typeOptions[0]?.value ?? '';
  useEffect(() => {
    if (!open) return;
    form.reset({
      communityId: presetCommunityId ?? '',
      unitNumber: unit?.unitNumber ?? '',
      unitType: unit?.unitType ?? defaultType,
      unitStatus: unit?.unitStatus ?? EMPTY_FORM.unitStatus,
      floor: unit?.floor ?? '',
      bedrooms: unit?.bedrooms != null ? String(unit.bedrooms) : '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, unit, presetCommunityId, defaultType]);

  const submit = async () => {
    if (busy || !unitNumber.trim() || !unitType) return;
    if (!isEdit && !communityId) {
      toast.error(t('common.communityRequired'));
      return;
    }
    setBusy(true);
    try {
      const ok = await tryToast(() => (isEdit
        ? units.update(unit!.id, {
          unitNumber: unitNumber.trim(),
          unitType,
          unitStatus,
          floor: floor.trim() ? floor.trim() : null,
          updateFloor: true,
          bedrooms: bedrooms.trim() ? Number(bedrooms) : null,
          updateBedrooms: true,
        })
        : units.create({
          communityId,
          unitNumber: unitNumber.trim(),
          unitType,
          unitStatus,
          floor: floor.trim() ? floor.trim() : null,
          bedrooms: bedrooms.trim() ? Number(bedrooms) : null,
        })), isEdit ? t('units.updated') : t('units.created'));
      if (ok) onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md p-5 rounded-lg">
      <DialogHeader title={isEdit ? t('units.editTitle') : t('units.addTitle')} />
      <div className="flex flex-col gap-3 pt-1">
        {!isEdit && !presetCommunityId && (
          <div>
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
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-foreground">{t('units.unitNumber')} *</label>
          <Input
            autoFocus
            {...form.bind('unitNumber')}
            placeholder={t('units.unitNumberPlaceholder')}
            maxLength={100}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('units.type')} *</label>
            <Select value={unitType} onValueChange={(v) => form.setField('unitType', v)}>
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue placeholder={t('units.type')} />
              </SelectTrigger>
              <SelectContent>
                {typeOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-xs">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('common.status')} *</label>
            <Select value={unitStatus} onValueChange={(v) => form.setField('unitStatus', v)}>
              <SelectTrigger className="h-9 w-full rounded-[4px] text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((o) => (
                  <SelectItem key={o.value} value={o.value} className="text-xs">
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('units.floorLabel')}</label>
            <Input
              {...form.bind('floor')}
              placeholder="e.g. 4"
              className="h-9 text-xs rounded-[4px]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-foreground">{t('units.bedrooms')}</label>
            <Input
              type="number"
              min={0}
              max={20}
              {...form.bind('bedrooms')}
              placeholder="e.g. 2"
              className="h-9 text-xs rounded-[4px]"
            />
          </div>
        </div>
      </div>

      {/* Footer with clean breathing room, rectangular buttons with subtle curve */}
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
          disabled={busy || !unitNumber.trim()}
          className="h-8.5 px-4 rounded-[4px] text-xs font-medium"
        >
          {isEdit ? t('common.saveChanges') : t('units.createUnit')}
        </Button>
      </div>
    </Dialog>
  );
}
