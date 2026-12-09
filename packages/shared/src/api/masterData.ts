import type { ApiClient } from './client';
import type { PagedData } from './types';

export interface MasterDataEntry {
  code: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
}

export class MasterDataClient {
  private readonly cache = new Map<string, Promise<MasterDataEntry[]>>();

  constructor(private readonly api: ApiClient) {}

  list(listKey: string, communityId?: string | null, _options?: { signal?: AbortSignal }): Promise<MasterDataEntry[]> {
    const cacheKey = `${listKey}:${communityId ?? ''}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const promise = (async () => {
      try {
        const params = new URLSearchParams({ pageSize: '200' });
        if (communityId) params.set('communityId', communityId);
        // Do not pass caller abort signal to master data so it won't be killed mid-flight on component re-render
        const data = await this.api.get<PagedData<MasterDataEntry>>(`/api/v1/master-data/${listKey}?${params.toString()}`);
        return (data.items ?? []).slice().sort((a, b) => a.sortOrder - b.sortOrder);
      } catch (err) {
        this.cache.delete(cacheKey);
        throw err;
      }
    })();

    this.cache.set(cacheKey, promise);
    return promise;
  }

  /** Fill the cache from the startup bootstrap so screens don't fetch these lists again. */
  prime(listKey: string, communityId: string | null, entries: MasterDataEntry[]): void {
    const cacheKey = `${listKey}:${communityId ?? ''}`;
    if (this.cache.has(cacheKey)) return;
    this.cache.set(cacheKey, Promise.resolve(entries.slice().sort((a, b) => a.sortOrder - b.sortOrder)));
  }

  /** Admin view: active AND inactive entries, never cached. */
  async listAll(listKey: string, options?: { signal?: AbortSignal }): Promise<MasterDataEntry[]> {
    const data = await this.api.get<PagedData<MasterDataEntry>>(
      `/api/v1/master-data/${encodeURIComponent(listKey)}?pageSize=200&includeInactive=true`, options);
    return (data.items ?? []).slice().sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async remove(listKey: string, code: string): Promise<void> {
    await this.api.delete(`/api/v1/master-data/${encodeURIComponent(listKey)}/${encodeURIComponent(code)}`);
    this.invalidate(listKey);
  }

  listKeys(options?: { signal?: AbortSignal }): Promise<string[]> {
    return this.api.get<string[]>('/api/v1/master-data-keys', options);
  }

  async setEntry(
    listKey: string,
    entry: { code: string; label: string; sortOrder: number; isActive: boolean },
    communityId?: string | null
  ): Promise<MasterDataEntry> {
    const params = communityId ? `?communityId=${communityId}` : '';
    const result = await this.api.put<MasterDataEntry>(`/api/v1/master-data/${listKey}${params}`, { body: entry });
    this.invalidate(listKey);
    return result;
  }

  invalidate(listKey?: string): void {
    if (listKey) {
      for (const k of this.cache.keys()) {
        if (k.startsWith(`${listKey}:`)) this.cache.delete(k);
      }
    } else {
      this.cache.clear();
    }
  }
}
