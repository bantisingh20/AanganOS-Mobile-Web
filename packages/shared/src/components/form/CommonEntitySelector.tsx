import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Layers, Home } from 'lucide-react';
import { useScope } from '@shared/lib/hooks/useScope';
import { useAuth } from '@shared/store/AuthContext';
import { communities, units as unitsApi } from '@shared/services';
import { useAsync } from '@shared/lib/hooks/useAsync';
import { safeStorage } from '@shared/lib/storage';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { unitLabel } from '@shared/lib/unitLabel';

export interface EntitySelection {
  communityId: string | null;
  unitId: string | null;
}

export interface CommonEntitySelectorProps {
  /**
   * 2 = Wing (Community)
   * 3 = Wing + Flat (Unit)
   * The society is never picked here: it is the session society (admin header / login).
   */
  level?: 2 | 3;
  selectedCommunityId?: string | null;
  selectedUnitId?: string | null;
  onCommunityChange?: (communityId: string | null) => void;
  onUnitChange?: (unitId: string | null) => void;
  onChange?: (selection: EntitySelection) => void;
  className?: string;
  size?: 'sm' | 'default';
  showLabels?: boolean;
}

const CACHE_KEYS = {
  community: 'aanganos_selected_community',
  unit: 'aanganos_selected_unit',
};

export function CommonEntitySelector({
  level = 2,
  selectedCommunityId,
  selectedUnitId,
  onCommunityChange,
  onUnitChange,
  onChange,
  className = '',
  size = 'sm',
  showLabels = true,
}: CommonEntitySelectorProps) {
  const { t } = useTranslation();
  const scope = useScope();
  const { user } = useAuth();

  // Internal state initialized from props or cached storage
  const [internalCommunityId, setInternalCommunityId] = useState<string | null>(() => {
    return selectedCommunityId ?? scope.scopedCommunityId ?? safeStorage.get(CACHE_KEYS.community) ?? null;
  });

  const [internalUnitId, setInternalUnitId] = useState<string | null>(() => {
    return selectedUnitId ?? safeStorage.get(CACHE_KEYS.unit) ?? null;
  });

  // Sync external controlled props
  useEffect(() => {
    if (selectedCommunityId !== undefined) setInternalCommunityId(selectedCommunityId);
  }, [selectedCommunityId]);

  useEffect(() => {
    if (selectedUnitId !== undefined) setInternalUnitId(selectedUnitId);
  }, [selectedUnitId]);

  // Session society: wings/flats below are scoped to it by the API.
  const sessionOrgId = scope.organizationId;
  // If user is locked to a community (e.g. community admin), enforce it
  const effectiveCommunityId = scope.scopedCommunityId ?? internalCommunityId;

  // 1. Wings of the session society
  const commsQuery = useAsync(
    (signal) => communities.list({ pageSize: 150 }, {}, { signal }).catch(() => null),
    [sessionOrgId]
  );

  const commOptions = useMemo(() => {
    if (scope.scopedCommunityId) {
      return [{ value: scope.scopedCommunityId, label: user?.communityName || t('common.myCommunity') }];
    }
    return (commsQuery.data?.items ?? []).map((c) => ({ value: c.id, label: c.name }));
  }, [scope.scopedCommunityId, user?.communityName, commsQuery.data, t]);

  // 2. Flats of the selected wing, or of the whole session society
  const unitsQuery = useAsync(
    (signal) => {
      if (level < 3) return Promise.resolve(null);
      return unitsApi.list({ pageSize: 250 }, effectiveCommunityId ? { communityId: effectiveCommunityId } : {}, { signal }).catch(() => null);
    },
    [level, effectiveCommunityId, sessionOrgId]
  );

  const unitOptions = useMemo(() => {
    const raw = unitsQuery.data?.items ?? [];
    // Units arrive in unit order from the API.
    return raw
      .map((u) => ({
        value: u.id,
        label: u.floor ? `${t('common.flat')} ${unitLabel(u)} (${u.floor}F)` : `${t('common.flat')} ${unitLabel(u)}`,
      }));
  }, [unitsQuery.data, t]);

  // Change handlers with cache persistence
  const handleCommunity = (val: string) => {
    const next = val === '__all__' ? null : val;
    setInternalCommunityId(next);
    setInternalUnitId(null);
    if (next) safeStorage.set(CACHE_KEYS.community, next);
    else safeStorage.remove(CACHE_KEYS.community);
    safeStorage.remove(CACHE_KEYS.unit);
    onCommunityChange?.(next);
    onUnitChange?.(null);
    onChange?.({ communityId: next, unitId: null });
  };

  const handleUnit = (val: string) => {
    const next = val === '__all__' ? null : val;
    setInternalUnitId(next);
    if (next) safeStorage.set(CACHE_KEYS.unit, next);
    else safeStorage.remove(CACHE_KEYS.unit);
    onUnitChange?.(next);
    onChange?.({ communityId: effectiveCommunityId ?? null, unitId: next });
  };

  const hClass = size === 'sm' ? 'h-8 text-xs' : 'h-9 text-sm';

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {/* Wing (Community) */}
      {level >= 2 ? (
        <div className="flex flex-col gap-0.5 min-w-[140px]">
          {showLabels ? <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1"><Layers className="h-3 w-3" /> {t('common.community')}</span> : null}
          {scope.scopedCommunityId ? (
            <div className={`flex items-center gap-1.5 px-2.5 ${hClass} rounded-[4px] bg-muted/60 border border-border/50 font-semibold text-foreground`}>
              <Layers className="h-3.5 w-3.5 text-emerald-600" />
              <span>{user?.communityName || t('common.myCommunity')}</span>
            </div>
          ) : (
            <Select value={effectiveCommunityId ?? '__all__'} onValueChange={handleCommunity}>
              <SelectTrigger className={`${hClass} rounded-[4px] border-border/80 bg-background`}>
                <SelectValue placeholder={t('common.allCommunities')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">{t('common.allCommunities')}</SelectItem>
                {commOptions.map((c) => (
                  <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      ) : null}

      {/* Flat / Room (Unit) */}
      {level >= 3 ? (
        <div className="flex flex-col gap-0.5 min-w-[130px]">
          {showLabels ? <span className="text-[10px] font-semibold text-muted-foreground uppercase flex items-center gap-1"><Home className="h-3 w-3" /> {t('common.unit')}</span> : null}
          <Select value={internalUnitId ?? '__all__'} onValueChange={handleUnit}>
            <SelectTrigger className={`${hClass} rounded-[4px] border-border/80 bg-background`}>
              <SelectValue placeholder={t('common.allUnits')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{t('common.allUnits')}</SelectItem>
              {unitOptions.map((u) => (
                <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </div>
  );
}
