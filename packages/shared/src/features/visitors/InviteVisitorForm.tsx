import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Camera, Share2, User, X, Image as ImageIcon, MessageSquare, Copy, Download, Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { gate, masterData, onboarding } from '@shared/services';
import { compressImageToDataUrl } from '@shared/lib/image';
import { useAsync, useAsyncAction } from '@shared/lib/hooks/useAsync';
import { useFormState } from '@shared/lib/hooks/useFormState';
import type { CreateVisitPassResult } from '@shared/api/gate';
import { TextField } from '@shared/components/form/TextField';
import { PhoneField } from '@shared/components/form/PhoneField';
import { SelectField, type SelectOption } from '@shared/components/form/SelectField';
import { Field } from '@shared/components/form/Field';
import { PrimaryButton } from '@shared/components/form/PrimaryButton';
import { FormBanner } from '@shared/components/form/FormBanner';
import { formatDateTime } from '@shared/lib/format';
import { unitLabel } from '@shared/lib/unitLabel';

export interface InviteVisitorUnit {
  unitId: string;
  unitNumber: string;
  communityId?: string;
  communityCode?: string | null;
}

function todayPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function endOfDayIso(dateStr: string): string {
  return new Date(`${dateStr}T23:59:59`).toISOString();
}

function dayNoonIso(dateStr: string): string {
  return new Date(`${dateStr}T12:00:00`).toISOString();
}

interface InviteVisitorFormValues {
  unitId: string | null;
  name: string;
  phone: string;
  email: string;
  whom: string;
  persons: string;
  vehicleType: string | null;
  vehicle: string;
  visitDate: string;
  validUntil: string;
}

// Dates are filled in per use (todayPlus) so they are never stale.
const EMPTY_FORM: InviteVisitorFormValues = {
  unitId: null,
  name: '',
  phone: '',
  email: '',
  whom: '',
  persons: '1',
  vehicleType: null,
  vehicle: '',
  visitDate: '',
  validUntil: '',
};

export function InviteVisitorForm({
  units,
  residentId,
  communityId,
  onDone,
}: {
  units: InviteVisitorUnit[];
  residentId?: string | null;
  communityId?: string | null;
  onDone?: () => void;
}) {
  const { t } = useTranslation();

  const soleUnitId = units.length === 1 ? units[0]!.unitId : null;
  const form = useFormState<InviteVisitorFormValues>({
    ...EMPTY_FORM,
    unitId: soleUnitId,
    visitDate: todayPlus(0),
    validUntil: todayPlus(1),
  });
  const { values } = form;
  const { unitId, name, phone, email, whom, persons, vehicleType, vehicle, visitDate, validUntil } = values;
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateVisitPassResult | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const cameraInput = useRef<HTMLInputElement | null>(null);
  const galleryInput = useRef<HTMLInputElement | null>(null);

  const effectiveUnitId = unitId ?? soleUnitId;
  const selectedUnit = useMemo(() => units.find((u) => u.unitId === effectiveUnitId) ?? null, [units, effectiveUnitId]);
  const resolvedCommunityId = selectedUnit?.communityId ?? communityId ?? undefined;

  const vehicleTypes = useAsync(
    (signal) => masterData.list('Vehicle_Type', resolvedCommunityId ?? null, { signal }).catch(() => []),
    [resolvedCommunityId],
  );
  const config = useAsync((signal) => onboarding.getConfig({ signal }).catch(() => null), []);
  const vehicleOptions: SelectOption[] = (vehicleTypes.data ?? []).map((v) => ({ value: v.code, label: v.label }));
  const unitOptions: SelectOption[] = units.map((u) => ({ value: u.unitId, label: unitLabel(u) }));

  useEffect(() => {
    if (result?.pass.qrToken) {
      void QRCode.toDataURL(result.pass.qrToken, { width: 240, margin: 1 }).then(setQrDataUrl).catch(() => setQrDataUrl(null));
    }
  }, [result]);

  const onPickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const create = useAsyncAction(async () => {
    if (!selectedUnit) throw new Error(t('myVisitors.warnSelectUnit'));
    if (!name.trim()) throw new Error(t('myVisitors.warnName'));
    if (!validUntil) throw new Error(t('myVisitors.warnValidUntil'));

    let photoBase64: string | undefined;
    if (photoFile) {
      try {
        photoBase64 = await compressImageToDataUrl(photoFile, 960, 960, 0.75);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Photo processing failed';
        setUploadError(msg);
      }
    }

    const n = Number(persons.trim() || '1');
    const r = await gate.createVisitPass({
      hostUnitId: selectedUnit.unitId,
      visitorName: name.trim(),
      validUntilUtc: endOfDayIso(validUntil),
      ...(Number.isFinite(n) && n > 0 ? { numberOfPersons: n } : {}),
      ...(visitDate ? { visitDateUtc: dayNoonIso(visitDate) } : {}),
      ...(phone.trim() ? { phone: phone.trim() } : {}),
      ...(email.trim() ? { email: email.trim() } : {}),
      ...(whom.trim() ? { whomToMeet: whom.trim() } : {}),
      ...(vehicleType ? { vehicleType } : {}),
      ...(vehicle.trim() ? { vehicleNumber: vehicle.trim() } : {}),
      ...(photoBase64 ? { photoBase64 } : {}),
      ...(residentId ? { hostResidentId: residentId } : {}),
    });
    setResult(r);
  });

  const valid = !!selectedUnit && name.trim().length > 0 && !!validUntil;

  const reset = () => {
    // The selected unit is kept for the next pass.
    form.setFields({
      name: '', phone: '', email: '', whom: '', persons: '1',
      vehicleType: null, vehicle: '', visitDate: todayPlus(0), validUntil: todayPlus(1),
    });
    setPhotoFile(null); setPhotoPreview(null); setUploadError(null); setResult(null); setQrDataUrl(null);
    setCopied(false);
    create.reset();
  };

  const [copied, setCopied] = useState(false);

  const passUrl = result
    ? `${window.location.origin}/pass/${result.pass.publicToken || result.pass.qrToken}`
    : '';

  const getShareText = () => {
    if (!result) return '';
    const selectedUnitText = selectedUnit?.unitNumber ? `Flat / Unit: ${unitLabel(selectedUnit)}` : '';
    return (
      `🎟️ Visitor Entry Pass for ${result.pass.visitorName}\n` +
      (selectedUnitText ? `${selectedUnitText}\n` : '') +
      `🔐 Gate Code / OTP: ${result.otp}\n` +
      `📅 Valid until: ${formatDateTime(result.pass.validUntilUtc)}\n\n` +
      `📲 Tap link to view pass & QR code:\n${passUrl}`
    );
  };

  const share = async () => {
    if (!result) return;
    const shareText = getShareText();
    const nav = navigator as Navigator & {
      share?: (d: { title?: string; text?: string; url?: string; files?: File[] }) => Promise<void>;
      canShare?: (d: { files?: File[] }) => boolean;
    };

    let sharedWithFile = false;
    if (nav.share && qrDataUrl) {
      try {
        const res = await fetch(qrDataUrl);
        const blob = await res.blob();
        const file = new File(
          [blob],
          `pass-${result.pass.visitorName.toLowerCase().replace(/\s+/g, '-')}.png`,
          { type: 'image/png' },
        );
        if (nav.canShare && nav.canShare({ files: [file] })) {
          await nav.share({
            title: `Gate Pass - ${result.pass.visitorName}`,
            text: shareText,
            url: passUrl,
            files: [file],
          });
          sharedWithFile = true;
        }
      } catch {
        sharedWithFile = false;
      }
    }

    if (!sharedWithFile) {
      if (nav.share) {
        await nav.share({
          title: `Gate Pass - ${result.pass.visitorName}`,
          text: shareText,
          url: passUrl,
        }).catch(() => undefined);
      } else {
        await navigator.clipboard?.writeText(shareText).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    }
  };

  const shareWhatsApp = () => {
    if (!result) return;
    const shareText = getShareText();
    const rawPhone = (result.pass.phone ?? '').replace(/[^0-9]/g, '');
    const waUrl = rawPhone
      ? `https://api.whatsapp.com/send?phone=${rawPhone}&text=${encodeURIComponent(shareText)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, '_blank');
  };

  const copyLink = async () => {
    if (!passUrl) return;
    await navigator.clipboard?.writeText(passUrl).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const downloadQr = () => {
    if (!qrDataUrl || !result) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `pass-${result.pass.visitorName.toLowerCase().replace(/\s+/g, '-')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  if (result) {
    const p = result.pass;
    return (
      <div className="flex flex-col gap-4">
        <FormBanner message={t('myVisitors.passReadySubtitle')} tone="success" />
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-card p-5 shadow-sm border border-border/50">
          <span className="text-sm font-bold text-muted-foreground">{t('myVisitors.scanAtGate')}</span>
          {qrDataUrl ? (
            <img src={qrDataUrl} alt="QR" className="h-56 w-56 rounded-xl border border-border/40 p-1 bg-white" />
          ) : (
            <div className="h-56 w-56 animate-pulse rounded-xl bg-muted" />
          )}
          {qrDataUrl ? (
            <button
              type="button"
              onClick={downloadQr}
              className="flex items-center gap-1.5 text-xs font-bold text-primary hover:underline mt-1"
            >
              <Download className="h-3.5 w-3.5" /> Save QR Code
            </button>
          ) : null}
        </section>

        <section className="overflow-hidden rounded-2xl bg-card text-sm shadow-sm border border-border/50 divide-y divide-border/50">
          <Row label={t('myVisitors.visitor')} value={p.visitorName} />
          {p.whomToMeet ? <Row label={t('myVisitors.whomToMeet')} value={p.whomToMeet} /> : null}
          {p.vehicleType ? <Row label={t('myVisitors.vehicleType')} value={`${p.vehicleType}${p.vehicleNumber ? ` · ${p.vehicleNumber}` : ''}`} /> : null}
          <Row label={t('myVisitors.persons')} value={`${p.numberOfPersons ?? 1}`} />
          <Row label={t('myVisitors.otp')} value={result.otp} />
          <Row label={t('myVisitors.entriesAllowed')} value={`${p.maxUses}`} />
          {p.visitDateUtc ? <Row label={t('myVisitors.visitDate')} value={formatDateTime(p.visitDateUtc)} /> : null}
          <Row label={t('myVisitors.validUntilLabel')} value={formatDateTime(p.validUntilUtc)} />
        </section>

        {/* Share Action Buttons */}
        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={shareWhatsApp}
            className="flex h-[52px] items-center justify-center gap-2 rounded-xl bg-[#25D366] text-base font-bold text-white shadow-sm hover:brightness-105 active:scale-[0.99] transition-all"
          >
            <MessageSquare className="h-5 w-5" /> Share on WhatsApp
          </button>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={share}
              className="flex h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-sm hover:brightness-105 active:scale-[0.99] transition-all"
            >
              <Share2 className="h-4 w-4" /> {t('myVisitors.shareWithVisitor')}
            </button>
            <button
              type="button"
              onClick={copyLink}
              className="flex h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-bold text-foreground hover:bg-muted active:scale-[0.99] transition-all"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" /> Link Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" /> Copy Pass Link
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex gap-3 pt-2">
          <button type="button" onClick={reset} className="h-[48px] flex-1 rounded-xl border-2 border-primary text-sm font-bold text-primary hover:bg-primary/5 transition-colors">
            {t('myVisitors.createAnother')}
          </button>
          {onDone ? <PrimaryButton className="flex-1 !h-[48px]" arrow={false} label={t('myVisitors.title')} onClick={onDone} /> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {create.error ? <FormBanner message={create.error.message} /> : null}

      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10"><User className="h-4 w-4 text-primary" /></span>
        <span className="text-sm font-extrabold uppercase tracking-wide text-muted-foreground">{t('myVisitors.sectionDetails')}</span>
      </div>

      <div className="flex flex-col items-center gap-3">
        <div className="relative flex aspect-square w-full max-w-[220px] items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-muted/40">
          {photoPreview ? (
            <>
              <img src={photoPreview} alt="visitor" className="h-full w-full object-cover" />
              <button type="button" onClick={() => { setPhotoFile(null); setPhotoPreview(null); setUploadError(null); }} className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white">
                <X className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Camera className="h-12 w-12 text-muted-foreground" />
          )}
        </div>
        {uploadError ? <p className="text-center text-xs font-semibold text-destructive">{uploadError}</p> : null}
        <div className="flex gap-2">
          <button type="button" onClick={() => cameraInput.current?.click()} className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold active:scale-95 transition-transform">
            <Camera className="h-4 w-4 text-primary" /> {t('myVisitors.takePhoto')}
          </button>
          <button type="button" onClick={() => galleryInput.current?.click()} className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-sm font-bold active:scale-95 transition-transform">
            <ImageIcon className="h-4 w-4 text-primary" /> {t('myVisitors.fromGallery')}
          </button>
        </div>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPickPhoto} />
        <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={onPickPhoto} />
      </div>

      {units.length > 1 ? (
        <SelectField label={t('common.unit')} required value={effectiveUnitId} options={unitOptions} placeholder={t('myVisitors.selectUnit')} onChange={(v) => form.setField('unitId', v)} />
      ) : null}

      <TextField label={t('myVisitors.visitorName')} requiredMark {...form.bind('name')} placeholder={t('common.fullName')} />
      <PhoneField label={t('myVisitors.phone')} value={phone} onChange={(v) => form.setField('phone', v)} />
      <TextField label={t('common.email')} type="email" {...form.bind('email')} placeholder={t('common.emailPlaceholder')} />
      <TextField label={t('myVisitors.whomToMeet')} {...form.bind('whom')} placeholder={t('myVisitors.whomToMeetPlaceholder')} />
      <TextField label={t('myVisitors.persons')} type="number" {...form.bind('persons')} placeholder="1" />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectField label={t('myVisitors.vehicleType')} value={vehicleType} options={vehicleOptions} placeholder={t('myVisitors.selectVehicleType')} onChange={(v) => form.setField('vehicleType', v)} />
        <TextField label={t('common.vehicleNumber')} {...form.bind('vehicle')} placeholder={t('myVisitors.vehicleNumberPlaceholder')} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('myVisitors.visitDate')}>
          <input type="date" {...form.bind('visitDate')} className="h-12 w-full rounded-xl border border-input bg-card px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
        <Field label={t('myVisitors.validUntil')} required>
          <input type="date" {...form.bind('validUntil')} className="h-12 w-full rounded-xl border border-input bg-card px-3 text-base outline-none focus-visible:ring-1 focus-visible:ring-ring" />
        </Field>
      </div>

      {config.data?.visitPassValidityText ? (
        <p className="px-1 text-center text-xs text-muted-foreground">{t('myVisitors.validityNote', { validity: config.data.visitPassValidityText })}</p>
      ) : null}

      <PrimaryButton label={t('myVisitors.createPass')} loading={create.running} disabled={!valid} onClick={() => void create.run()} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-2.5 last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}
