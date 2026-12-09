import React, { useEffect, useState } from 'react';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogHeader } from '@shared/components/ui/dialog';
import { Field } from '@shared/components/form/Field';
import { TextField } from '@shared/components/form/TextField';
import { SelectField } from '@shared/components/form/SelectField';
import { CommonEntitySelector } from '@shared/components/form/CommonEntitySelector';
import { announcements } from '@shared/services';
import type { Announcement } from '@shared/api/announcements';
import { useScope } from '@shared/lib/hooks/useScope';
import { tryToast } from '@shared/lib/withToast';

const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';

interface AnnouncementForm {
  commId: string | null; // null = society-wide (all wings)
  title: string;
  body: string;
  category: string;
}

const EMPTY_FORM: AnnouncementForm = { commId: null, title: '', body: '', category: 'general' };

export function AnnouncementFormDialog({
  open,
  announcement,
  categoryOptions,
  onClose,
  onSaved,
}: {
  open: boolean;
  announcement?: Announcement | null;
  categoryOptions: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const scope = useScope();
  const isEdit = !!announcement;
  // Wing is chosen only when creating (society = session society); PowerUser and OrgAdmin can target any wing (or all wings).
  const canPickScope = !isEdit && (scope.isPowerUser || scope.isOrgAdmin);

  const form = useFormState<AnnouncementForm>(EMPTY_FORM);
  const { values } = form;
  const [busy, setBusy] = useState(false);
  const canSubmit = !busy && !!values.title.trim() && !!values.body.trim();

  // Reset the form only when the dialog opens or the edited item changes.
  // `scope` is deliberately not a dep: useScope() returns a new object every render,
  // which re-ran this effect on each keystroke and wiped the typed text and selections.
  useEffect(() => {
    if (!open) return;
    form.reset({
      title: announcement?.title ?? '',
      body: announcement?.body ?? '',
      category: announcement?.category ?? EMPTY_FORM.category,
      commId:
        announcement?.communityId && announcement.communityId !== EMPTY_GUID
          ? announcement.communityId
          : (scope.scopedCommunityId ?? null),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, announcement]);

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSubmit) return;
    const title = values.title.trim();
    const body = values.body.trim();
    const { category } = values;
    const finalCommId = values.commId || undefined;

    setBusy(true);
    try {
      const ok = isEdit
        ? await tryToast(() => announcements.update(announcement.id, { title, body, category }),
            t('announcements.updated', { defaultValue: 'Announcement updated' }))
        : await tryToast(() => announcements.create({ title, body, category, communityId: finalCommId }),
            t('announcements.created', { defaultValue: 'Announcement published successfully' }));
      if (ok) onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="max-w-md rounded-lg p-5">
      <DialogHeader
        title={
          isEdit
            ? t('announcements.editTitle', { defaultValue: 'Edit Announcement' })
            : t('announcements.addTitle', { defaultValue: 'New Announcement' })
        }
      />
      <form onSubmit={submit} className="flex flex-col gap-3 pt-1">
        {canPickScope && (
          <CommonEntitySelector
            level={2}
            size="default"
            selectedCommunityId={values.commId}
            onCommunityChange={(v) => form.setField('commId', v)}
            className="w-full [&>div]:flex-1"
          />
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectField
            label={t('common.category')}
            required
            value={values.category}
            options={categoryOptions}
            onChange={(v) => form.setField('category', v)}
            disabled={busy}
            className="h-9 w-full rounded-[4px] text-xs bg-background"
          />
          <TextField
            label={t('common.title')}
            required
            autoFocus
            {...form.bind('title')}
            placeholder={t('announcements.titlePlaceholder')}
            maxLength={200}
            disabled={busy}
            className="h-9 text-xs rounded-[4px]"
          />
        </div>
        <Field label={t('common.message')} required>
          <textarea
            {...form.bind('body')}
            rows={4}
            maxLength={4000}
            placeholder={t('announcements.bodyPlaceholder')}
            disabled={busy}
            className="w-full rounded-[4px] border border-input bg-background p-2.5 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
          />
        </Field>
        <div className="mt-2 pt-3 border-t border-border/70 flex items-center justify-end gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={busy}
            className="h-8.5 px-4 rounded-[4px] text-xs font-medium border-border/80"
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            disabled={!canSubmit}
            className="h-8.5 px-4 rounded-[4px] text-xs font-medium"
          >
            {busy ? t('common.saving') : isEdit ? t('common.save') : t('common.publish')}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
