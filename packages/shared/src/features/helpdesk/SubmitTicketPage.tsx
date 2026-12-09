import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Loader2, UploadCloud, X, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '@shared/components/ui/card';
import { Button } from '@shared/components/ui/button';
import { SelectField, type SelectOption } from '@shared/components/form/SelectField';
import { FormBanner } from '@shared/components/form/FormBanner';
import { PageShell } from '@shared/components/layout';
import { SurfaceProvider, useResolvedSurface } from '@shared/lib/surface';
import { tickets, masterData, files } from '@shared/services';
import type { MasterDataEntry } from '@shared/api/masterData';
import { toFormError } from '@shared/api/errors';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { useScope } from '@shared/lib/hooks/useScope';
import { useFormState } from '@shared/lib/hooks/useFormState';
import { useAuth } from '@shared/store/AuthContext';
import { cn } from '@shared/lib/utils';
import { Field } from '@shared/components/form/Field';
import { useBackNavigation } from '@shared/lib/routing';
import { tryToast } from '@shared/lib/withToast';
import { TextField } from '@shared/components/form/TextField';


export interface SubmitTicketPageProps {
  mode?: 'admin' | 'mobile';
  title?: string;
  listPath?: string;
  onSuccess?: () => void;
  onBack?: () => void;
}

const FALLBACK_PRIORITIES: SelectOption[] = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];

interface TicketForm {
  ticketTitle: string;
  category: string;
  subcategory: string;
  priority: string;
  description: string;
}

const EMPTY_FORM: TicketForm = { ticketTitle: '', category: '', subcategory: '', priority: 'normal', description: '' };

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-muted-foreground">
      {children}{required && <span className="ml-0.5 text-destructive">*</span>}
    </label>
  );
}

export function SubmitTicketPage(props: SubmitTicketPageProps) {
  const surface = useResolvedSurface(props.mode);
  return <SurfaceProvider value={surface}><SubmitTicket {...props} /></SurfaceProvider>;
}

function SubmitTicket({ title, listPath = '/helpdesk', onSuccess, onBack }: SubmitTicketPageProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const scope = useScope();
  const { user } = useAuth();
  const isApp = useResolvedSurface() === 'app';

  const resolvedListPath = listPath;
  const pageTitle = title ?? t('tickets.createTitle', 'Submit Ticket');
  const handleBack = useBackNavigation(listPath, onBack);

  // Resolved community context from user session
  const communityId = user?.communityId ?? scope.scopedCommunityId ?? null;

  /* ── Form state ── */
  const form = useFormState<TicketForm>(EMPTY_FORM);
  const { values } = form;
  const { ticketTitle, category, subcategory, priority, description } = values;
  const [attachedFiles, setAttachedFiles] = useState<{ id: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  /* ── Master data ── */
  const catsQ = useAsync((s: any) => masterData.list('Ticket_Category', communityId, { signal: s }).catch(() => [] as MasterDataEntry[]), [communityId]);
  const catOpts = useMemo<SelectOption[]>(() => (catsQ.data ?? []).map(c => ({ value: c.code, label: c.label })), [catsQ.data]);

  const subcatsQ = useAsync((s: any) => masterData.list('Ticket_Subcategory', communityId, { signal: s }).catch(() => [] as MasterDataEntry[]), [communityId]);
  const subcatOpts = useMemo<SelectOption[]>(() => (subcatsQ.data ?? []).map(c => ({ value: c.code, label: c.label })), [subcatsQ.data]);

  const priQ = useAsync((s: any) => masterData.list('Ticket_Priority', communityId, { signal: s }).catch(() => [] as MasterDataEntry[]), [communityId]);
  const priOpts = useMemo<SelectOption[]>(() => {
    const list = (priQ.data ?? []).map(p => ({ value: p.code, label: p.label }));
    return list.length > 0 ? list : FALLBACK_PRIORITIES;
  }, [priQ.data]);
  // Default priority must be one of the configured codes (master data may not have 'normal').
  const effectivePriority = priOpts.some(o => o.value === priority)
    ? priority
    : (priOpts.find(o => /^(normal|medium)$/i.test(o.value)) ?? priOpts[0])?.value ?? '';

  /* ── File upload ── */
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl?.length) return;
    const commId = communityId || user?.communityId || scope.scopedCommunityId || '';
    if (!commId) {
      toast.error('Community context is required for file upload');
      return;
    }
    setUploading(true);
    try {
      await tryToast(async () => {
        for (let i = 0; i < fl.length; i++) {
          const f = fl[i]!;
          const res = await files.upload(f, {
            owningResourceType: 'Ticket',
            communityId: commId,
          });
          setAttachedFiles(p => [...p, { id: res.reference, name: f.name }]);
        }
      }, 'File(s) uploaded');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  /* ── Submit: backend automatically resolves host unit and community from session ── */
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!ticketTitle.trim()) { setErrorMsg('Enter a title'); toast.error('Title is required'); return; }
    if (!category) { setErrorMsg('Select a category'); toast.error('Category is required'); return; }
    if (!description.trim()) { setErrorMsg('Enter a description'); toast.error('Description is required'); return; }

    setBusy(true);
    try {
      await tickets.create({
        title: ticketTitle.trim(),
        description: description.trim(),
        category,
        ...(subcategory ? { subcategory } : {}),
        ...(effectivePriority ? { priority: effectivePriority } : {}),
        ...(attachedFiles.length > 0 ? { attachmentFileIds: attachedFiles.map(f => f.id) } : {}),
      });
      toast.success(t('tickets.created', 'Ticket submitted!'));
      if (onSuccess) onSuccess();
      else navigate(resolvedListPath, { replace: true });
    } catch (err) {
      const fe = toFormError(err);
      setErrorMsg(fe.message);
      toast.error(fe.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageShell title={pageTitle} showBack onBack={onBack} backTo={listPath}>
      <Card className={cn('w-full',
        isApp ? 'mx-auto max-w-3xl rounded-none border-none bg-transparent p-1 shadow-none' : 'rounded-lg border border-border/70 bg-card p-4 shadow-sm sm:p-5')}>

        <form onSubmit={submit} className={cn('grid grid-cols-1 gap-5', !isApp && 'lg:grid-cols-3')}>
          {errorMsg && <div className={cn(!isApp && 'lg:col-span-3')}><FormBanner message={errorMsg} /></div>}

          {/* Details */}
          <div className={cn('space-y-5', !isApp && 'lg:col-span-2')}>
            {/* Title */}
            <div>
              <TextField {...form.bind('ticketTitle')} maxLength={120} label={t('raiseTicket.title')} required
                placeholder={t('raiseTicket.titlePlaceholder', 'Brief summary of the issue (e.g. Water leakage in bathroom)')}
                className={cn('h-10 text-sm bg-card', isApp ? 'rounded-xl' : 'rounded-[4px]')} />
            </div>

            {/* Category + Priority + Subcategory */}
            <div className={cn('grid grid-cols-1 gap-4 sm:grid-cols-2', !isApp && subcatOpts.length > 0 && 'xl:grid-cols-3')}>
              <div>
                <SelectField value={category || null} options={catOpts} size="sm" label={t('common.category')} required
                  placeholder={t('common.selectCategory', 'Select category')} onChange={v => form.setFields({ category: v, subcategory: '' })} />
              </div>
              <div>
                <SelectField value={effectivePriority || null} options={priOpts} size="sm" label={t('common.priority')} required
                  placeholder={t('raiseTicket.selectPriority', 'Select priority')} onChange={v => form.setField('priority', v)} />
              </div>
              {subcatOpts.length > 0 && (
                <div className={cn(isApp ? 'sm:col-span-2' : 'sm:col-span-2 xl:col-span-1')}>
                  <SelectField value={subcategory || null} options={subcatOpts} size="sm" label={t('raiseTicket.subcategory')} required
                    placeholder={t('raiseTicket.selectSubcategory', 'Select subcategory (optional)')} onChange={v => form.setField('subcategory', v)} />
                </div>
              )}
            </div>

            {/* Description */}
            <div>
              <Field label={t('common.description')} required>
                <textarea {...form.bind('description')} placeholder={t('raiseTicket.descriptionPlaceholder')} rows={isApp ? 4 : 6}
                  className={cn('w-full resize-none border border-input bg-card px-3 py-2.5 outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    isApp ? 'rounded-xl text-base' : 'rounded-[4px] text-sm')} />
              </Field>
            </div>
          </div>

          {/* Attachments */}
          <div>
            <FieldLabel>{t('raiseTicket.attachPhotos')}</FieldLabel>
            <label className={cn('flex flex-col items-center justify-center gap-2 border-2 border-dashed border-border bg-muted/20 p-5 text-center cursor-pointer transition-all hover:bg-muted/40',
              isApp ? 'rounded-2xl' : 'rounded-md lg:min-h-[180px]',
              uploading && 'pointer-events-none opacity-60')}>
              <div className={cn('flex h-10 w-10 items-center justify-center bg-primary/10 text-primary', isApp ? 'rounded-xl' : 'rounded-md')}>
                {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <UploadCloud className="h-5 w-5" />}
              </div>
              <div>
                <p className="text-xs font-bold text-foreground">{t('raiseTicket.attachPhotos')}</p>
                <p className="text-[11px] text-muted-foreground">{t('raiseTicket.addPhoto')}</p>
              </div>
              <input type="file" multiple accept="image/*,application/pdf" onChange={handleUpload} className="hidden" />
            </label>
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-2">
                {attachedFiles.map(f => (
                  <div key={f.id} className={cn('flex items-center gap-2 border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-xs', isApp ? 'rounded-xl' : 'rounded-[4px]')}>
                    <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="max-w-[140px] truncate">{f.name}</span>
                    <button type="button" onClick={() => setAttachedFiles(p => p.filter(x => x.id !== f.id))}
                      className="rounded-full p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div className={cn('flex items-center justify-end gap-3 border-t border-border/70 pt-4', !isApp && 'lg:col-span-3')}>
            <Button type="button" variant="outline" onClick={handleBack} disabled={busy}
              className={cn('h-9 px-4 text-xs font-semibold', isApp ? 'rounded-lg' : 'rounded-[4px]')}>
              {t('common.cancel')}
            </Button>
            <Button type="submit"
              disabled={busy || !ticketTitle.trim() || !category || !description.trim() || uploading}
              className={cn('h-9 gap-2 px-5 text-xs font-bold text-white shadow-xs active:scale-95',
                isApp ? 'rounded-lg bg-primary' : 'rounded-[4px] bg-emerald-600 hover:bg-emerald-700')}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 stroke-[2.5]" />}
              {busy ? 'Submitting…' : t('tickets.createBtn', 'Submit Ticket')}
            </Button>
          </div>
        </form>
      </Card>
    </PageShell>
  );
}

export default SubmitTicketPage;
