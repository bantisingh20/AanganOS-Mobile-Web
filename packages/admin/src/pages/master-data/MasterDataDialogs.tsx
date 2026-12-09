import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { masterData } from '@shared/services';
import type { MasterDataEntry } from '@shared/api/masterData';
import { tryToast } from '@shared/lib/withToast';
import { useFormState } from '@shared/lib/hooks/useFormState';

interface MasterEntryForm {
  key: string;
  code: string;
  label: string;
  sortOrder: string;
  isActive: boolean;
}

const fieldLabel = 'mb-1 block text-xs font-semibold text-foreground';
const inputClass = 'h-8 text-xs rounded-[4px]';

/** Add a new entry (any list) or edit one; when editing, list key and code are fixed. */
export function AddMasterEntryDialog({
  open,
  listKey,
  entry,
  nextSortOrder = 0,
  onClose,
  onSaved,
}: {
  open: boolean;
  listKey: string;
  entry?: MasterDataEntry | null;
  nextSortOrder?: number;
  onClose: () => void;
  onSaved: (key: string) => void;
}) {
  const { t } = useTranslation();
  const editing = !!entry;
  // Initial values come from props at mount (the page mounts the dialog only while open).
  const form = useFormState<MasterEntryForm>({
    key: listKey,
    code: entry?.code ?? '',
    label: entry?.label ?? '',
    sortOrder: String(entry?.sortOrder ?? nextSortOrder),
    isActive: entry?.isActive ?? true,
  });
  const { key, code, label, isActive } = form.values;
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!key.trim()) { toast.error(`${t('masterData.listKey')}: ${t('common.required')}`); return; }
    if (!code.trim()) { toast.error(`${t('masterData.code')}: ${t('common.required')}`); return; }
    if (!label.trim()) { toast.error(`${t('masterData.label')}: ${t('common.required')}`); return; }

    setBusy(true);
    try {
      const ok = await tryToast(() => masterData.setEntry(key.trim(), {
        code: code.trim().toLowerCase(),
        label: label.trim(),
        sortOrder: Number.parseInt(form.values.sortOrder, 10) || 0,
        isActive,
      }), t('masterData.saved'));
      if (ok) {
        onSaved(key.trim());
        onClose();
      }
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-lg p-5">
      <DialogHeader title={editing ? t('masterData.editEntry') : t('masterData.addEntry')} />
      <form className="space-y-3 pt-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <div>
          <label className={fieldLabel}>{t('masterData.listKey')} *</label>
          <Input {...form.bind('key')} disabled={editing} placeholder="Resident_Type" className={`${inputClass} font-mono`} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={fieldLabel}>{t('masterData.code')} *</label>
            <Input {...form.bind('code')} disabled={editing} placeholder="owner" className={`${inputClass} font-mono`} />
          </div>
          <div>
            <label className={fieldLabel}>{t('masterData.sortOrder')}</label>
            <Input type="number" {...form.bind('sortOrder')} className={inputClass} />
          </div>
        </div>
        {!editing && <p className="-mt-1 text-[11px] text-muted-foreground">{t('masterData.codeHint')}</p>}
        <div>
          <label className={fieldLabel}>{t('masterData.label')} *</label>
          <Input {...form.bind('label')} placeholder="Owner" className={inputClass} autoFocus={editing} />
        </div>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={isActive} onChange={(e) => form.setField('isActive', e.target.checked)} className="h-3.5 w-3.5 rounded-[3px] accent-emerald-600" />
          {t('common.active')}
        </label>
        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" onClick={onClose} className="h-8 rounded-[4px] px-3 text-xs">{t('common.cancel')}</Button>
          <Button type="submit" disabled={busy} className="h-8 rounded-[4px] px-3 text-xs">{t('common.save')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
