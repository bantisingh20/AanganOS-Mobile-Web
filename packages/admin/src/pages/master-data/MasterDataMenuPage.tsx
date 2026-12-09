import { useEffect, useMemo, useState } from 'react';
import { Database, Plus, Pencil, Trash2, Search, ListTree } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { ConfirmDialog } from '@shared/components/ui/confirm-dialog';
import { RefreshButton } from '@shared/components/ui/refresh-button';
import { Table, THead, TBody, TR, TH, TD } from '@shared/components/ui/table';
import { PageShell, DataList } from '@shared/components/layout';
import { masterData } from '@shared/services';
import type { MasterDataEntry } from '@shared/api/masterData';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { useIsCompact } from '@shared/lib/hooks/useMediaQuery';
import { cn } from '@shared/lib/utils';
import { tryToast } from '@shared/lib/withToast';
import { AddMasterEntryDialog } from './MasterDataDialogs';

/** Master data lists (left) and the entries of the selected list (right): toggle active, edit, delete. */
export function MasterDataMenuPage() {
  const { t } = useTranslation();
  const compact = useIsCompact();

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [keySearch, setKeySearch] = useState('');
  const [entrySearch, setEntrySearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; entry: MasterDataEntry | null }>({ open: false, entry: null });
  const [confirmDelete, setConfirmDelete] = useState<MasterDataEntry | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const keysQuery = useAsync((signal) => masterData.listKeys({ signal }), [reloadKey]);
  const keys = useMemo(() => keysQuery.data ?? [], [keysQuery.data]);
  useEffect(() => {
    if (keys.length > 0 && !keys.includes(selectedKey)) setSelectedKey(keys[0]!);
  }, [keys, selectedKey]);

  const entriesQuery = useAsync(
    (signal) => (selectedKey ? masterData.listAll(selectedKey, { signal }) : Promise.resolve([] as MasterDataEntry[])),
    [selectedKey, reloadKey],
  );
  const entries = useMemo(() => entriesQuery.data ?? [], [entriesQuery.data]);

  const visibleKeys = useMemo(() => {
    const q = keySearch.trim().toLowerCase();
    return q ? keys.filter((k) => k.toLowerCase().includes(q)) : keys;
  }, [keys, keySearch]);
  const visibleEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    return q ? entries.filter((e) => e.code.toLowerCase().includes(q) || e.label.toLowerCase().includes(q)) : entries;
  }, [entries, entrySearch]);
  const activeCount = entries.filter((e) => e.isActive).length;
  const nextSortOrder = entries.reduce((max, e) => Math.max(max, e.sortOrder), 0) + 1;

  const reload = () => { masterData.invalidate(); setReloadKey((r) => r + 1); };
  const selectKey = (k: string) => { setSelectedKey(k); setEntrySearch(''); };

  const toggleActive = async (e: MasterDataEntry) => {
    if (busyCode) return;
    setBusyCode(e.code);
    try {
      const ok = await tryToast(
        () => masterData.setEntry(selectedKey, { ...e, isActive: !e.isActive }),
        e.isActive ? t('masterData.deactivated') : t('masterData.activated'),
      );
      if (ok) setReloadKey((r) => r + 1);
    } finally { setBusyCode(null); }
  };

  const deleteEntry = async () => {
    if (!confirmDelete || busyCode) return;
    const e = confirmDelete;
    setBusyCode(e.code);
    try {
      if (await tryToast(() => masterData.remove(selectedKey, e.code), t('masterData.deleted'))) {
        setConfirmDelete(null);
        setReloadKey((r) => r + 1);
      }
    } finally { setBusyCode(null); }
  };

  const iconBtn = compact ? 'h-9 w-9 rounded-lg' : 'h-7 w-7 rounded-[3px]';
  const iconSize = compact ? 'h-4 w-4' : 'h-3.5 w-3.5';

  const rowActions = (e: MasterDataEntry) => (
    <div className="flex items-center justify-end gap-1">
      <button type="button" title={t('common.edit')} aria-label={t('common.edit')}
        onClick={() => setDialog({ open: true, entry: e })}
        className={cn('flex items-center justify-center border border-border text-muted-foreground hover:bg-muted hover:text-foreground', iconBtn)}>
        <Pencil className={iconSize} />
      </button>
      <button type="button" title={t('common.delete')} aria-label={t('common.delete')}
        onClick={() => setConfirmDelete(e)} disabled={busyCode === e.code}
        className={cn('flex items-center justify-center border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-900/60 dark:hover:bg-rose-950/40', iconBtn)}>
        <Trash2 className={iconSize} />
      </button>
    </div>
  );

  const activeSwitch = (e: MasterDataEntry) => (
    <ActiveSwitch
      checked={e.isActive}
      busy={busyCode === e.code}
      label={e.isActive ? t('common.active') : t('common.inactive')}
      onToggle={() => void toggleActive(e)}
    />
  );

  return (
    <PageShell
      className="space-y-3.5 sm:p-6"
      title={t('masterData.title')}
      subtitle={t('masterData.subtitle')}
      icon={<Database />}
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Lists */}
        <aside className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:max-h-[calc(100vh-200px)]">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{t('masterData.lists')}</span>
            <span className="text-[11px] tabular-nums text-muted-foreground">{keys.length}</span>
          </div>
          <div className="relative border-b border-border p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={keySearch} onChange={(e) => setKeySearch(e.target.value)} placeholder={t('masterData.searchLists')}
              className="h-8 rounded-[4px] pl-7 text-xs" />
          </div>
          <nav className="max-h-56 overflow-y-auto p-1 lg:max-h-none lg:flex-1">
            {keysQuery.loading && keys.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t('common.loading')}</p>
            ) : visibleKeys.length === 0 ? (
              <p className="px-2 py-3 text-xs text-muted-foreground">{t('common.noResults')}</p>
            ) : visibleKeys.map((k) => (
              <button key={k} type="button" onClick={() => selectKey(k)}
                className={cn('flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-left font-mono text-xs transition-colors',
                  k === selectedKey
                    ? 'bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                    : 'text-foreground hover:bg-muted')}>
                <ListTree className="h-3.5 w-3.5 shrink-0 opacity-60" />
                <span className="truncate">{k}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Entries of the selected list */}
        <section className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
            <div className="mr-auto min-w-0">
              <div className="truncate font-mono text-sm font-semibold text-foreground">{selectedKey || '—'}</div>
              <div className="text-[11px] text-muted-foreground">
                {entries.length} {t('masterData.entries')} · {activeCount} {t('common.active').toLowerCase()}
              </div>
            </div>
            <div className="relative w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={entrySearch} onChange={(e) => setEntrySearch(e.target.value)} placeholder={t('masterData.searchEntries')}
                className="h-8 rounded-[4px] pl-7 text-xs" />
            </div>
            <Button type="button" onClick={() => setDialog({ open: true, entry: null })}
              className="h-8 rounded-[4px] px-3 text-xs font-semibold">
              <Plus className="mr-1 h-3.5 w-3.5" /> {t('masterData.addEntry')}
            </Button>
            <RefreshButton onClick={reload} loading={entriesQuery.loading || keysQuery.loading} />
          </div>

          <DataList
            items={visibleEntries}
            keyOf={(e) => e.code}
            loading={entriesQuery.loading}
            emptyText={t('masterData.empty')}
            renderCard={(e) => (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className={cn('truncate text-sm font-semibold', e.isActive ? 'text-foreground' : 'text-muted-foreground line-through')}>{e.label}</div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="truncate font-mono">{e.code}</span>
                    <span className="tabular-nums">#{e.sortOrder}</span>
                  </div>
                  {activeSwitch(e)}
                </div>
                {rowActions(e)}
              </div>
            )}
            renderTable={() => (
              <Table>
                <THead>
                  <TR>
                    <TH className="w-20 px-3 py-2 text-xs">{t('masterData.sortOrder')}</TH>
                    <TH className="px-3 py-2 text-xs">{t('masterData.code')}</TH>
                    <TH className="px-3 py-2 text-xs">{t('masterData.label')}</TH>
                    <TH className="w-36 px-3 py-2 text-xs">{t('common.status')}</TH>
                    <TH className="w-24 px-3 py-2 text-right text-xs">{t('common.actions')}</TH>
                  </TR>
                </THead>
                <TBody>
                  {visibleEntries.map((e) => (
                    <TR key={e.code} className={cn(!e.isActive && 'bg-muted/30')}>
                      <TD className="px-3 py-2 text-xs tabular-nums text-muted-foreground">{e.sortOrder}</TD>
                      <TD className="px-3 py-2 font-mono text-xs font-semibold">{e.code}</TD>
                      <TD className={cn('px-3 py-2 text-xs font-medium', e.isActive ? 'text-foreground' : 'text-muted-foreground')}>{e.label}</TD>
                      <TD className="px-3 py-2">{activeSwitch(e)}</TD>
                      <TD className="px-3 py-2 text-right">{rowActions(e)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          />
        </section>
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        tone="danger"
        busy={!!confirmDelete && busyCode === confirmDelete.code}
        title={t('masterData.deleteConfirm')}
        description={confirmDelete ? `${selectedKey} · ${confirmDelete.code} (${confirmDelete.label})` : undefined}
        confirmLabel={t('common.delete')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void deleteEntry()}
        onClose={() => { if (!busyCode) setConfirmDelete(null); }}
      />

      {dialog.open ? (
        <AddMasterEntryDialog
          open
          listKey={selectedKey}
          entry={dialog.entry}
          nextSortOrder={nextSortOrder}
          onClose={() => setDialog({ open: false, entry: null })}
          onSaved={(savedKey) => {
            if (savedKey !== selectedKey) selectKey(savedKey);
            setReloadKey((r) => r + 1);
          }}
        />
      ) : null}
    </PageShell>
  );
}

/** Small on/off switch for a row's active flag. */
function ActiveSwitch({ checked, busy, label, onToggle }: { checked: boolean; busy: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={busy} onClick={onToggle}
      className="group inline-flex items-center gap-2 disabled:opacity-60">
      <span className={cn('relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors',
        checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700')}>
        <span className={cn('absolute h-3 w-3 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-3.5' : 'translate-x-0.5')} />
      </span>
      <span className={cn('text-[11px] font-medium', checked ? 'text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground')}>{label}</span>
    </button>
  );
}

export default MasterDataMenuPage;
