import type { Metadata } from 'next';
import Link from 'next/link';
import { ScrollText, Search } from 'lucide-react';
import { requireSuperAdmin } from '@/lib/auth/guards';
import { getServerI18n } from '@/lib/i18n-server';
import { createClient } from '@/lib/supabase/server';
import { Badge } from '@/components/ui/badge';
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from '@/components/ui/primitives';
import { formatDateTime, humanizeAction } from '@/lib/format';
import type { AuditLog } from '@/lib/types';

export const metadata: Metadata = { title: 'Audit log' };

const PAGE_SIZE = 50;

function metadataText(metadata: AuditLog['metadata'] | null | undefined): string {
  if (!metadata) return '—';
  const entries = Object.entries(metadata);
  if (entries.length === 0) return '—';
  return entries
    .map(([key, value]) => {
      const label = key.replace(/_/g, ' ');
      if (value === null || value === undefined) return `${label}: —`;
      if (typeof value === 'object') return `${label}: ${JSON.stringify(value)}`;
      return `${label}: ${String(value)}`;
    })
    .join(' · ');
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string; page?: string }>;
}) {
  await requireSuperAdmin();
  const { locale, t } = await getServerI18n();
  const params = await searchParams;
  const supabase = await createClient();

  const q = (params.q ?? '').trim().slice(0, 100);
  const actionFilter = (params.action ?? '').trim().slice(0, 100);
  const pageParam = Number.parseInt(params.page ?? '1', 10);
  const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const fromIndex = (page - 1) * PAGE_SIZE;

  let query = supabase
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(fromIndex, fromIndex + PAGE_SIZE - 1);
  if (actionFilter) query = query.eq('action', actionFilter);

  // Strip PostgREST filter syntax characters from free-text search.
  const searchTerm = q.replace(/[,()*%"\\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (searchTerm) {
    query = query.or(`action.ilike.%${searchTerm}%,entity_type.ilike.%${searchTerm}%`);
  }

  const [logsRes, profilesRes, storesRes, actionsRes] = await Promise.all([
    query,
    supabase.from('profiles').select('id, full_name'),
    supabase.from('stores').select('id, name'),
    supabase
      .from('audit_logs')
      .select('action')
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  for (const [label, res] of [
    ['logs', logsRes],
    ['profiles', profilesRes],
    ['stores', storesRes],
    ['actions', actionsRes],
  ] as const) {
    if (res.error) console.error(`[androdex:audit] ${label}:`, res.error.message);
  }

  const logs = (logsRes.data ?? []) as AuditLog[];
  const total = logsRes.count ?? logs.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const profileName = new Map(
    ((profilesRes.data ?? []) as Array<{ id: string; full_name: string }>).map((profile) => [
      profile.id,
      profile.full_name,
    ]),
  );
  const storeName = new Map(
    ((storesRes.data ?? []) as Array<{ id: string; name: string }>).map((store) => [
      store.id,
      store.name,
    ]),
  );
  const actionOptions = [
    ...new Set(((actionsRes.data ?? []) as Array<{ action: string }>).map((row) => row.action)),
  ].sort();

  const buildHref = (targetPage: number) => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (actionFilter) sp.set('action', actionFilter);
    if (targetPage > 1) sp.set('page', String(targetPage));
    const qs = sp.toString();
    return qs ? `/audit?${qs}` : '/audit';
  };

  const linkButtonClass =
    'inline-flex h-11 items-center justify-center rounded-full border border-border-strong bg-surface px-4 text-xs font-medium text-foreground transition hover:bg-surface-2';
  const disabledButtonClass =
    'inline-flex h-11 items-center justify-center rounded-full border border-border bg-surface px-4 text-xs font-medium text-muted opacity-50';

  return (
    <div>
      <PageHeader title={t('audit.title')} description={t('audit.subtitle')} />

      <form
        method="get"
        action="/audit"
        className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-3.5"
      >
        <div className="min-w-56 flex-1">
          <label
            htmlFor="audit-q"
            className="mb-1 block text-[11px] font-semibold text-muted uppercase"
          >
            {t('common.search')}
          </label>
          <Input
            id="audit-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder={t('audit.searchPlaceholder')}
            className="h-11"
          />
        </div>
        <div>
          <label
            htmlFor="audit-action"
            className="mb-1 block text-[11px] font-semibold text-muted uppercase"
          >
            {t('audit.action')}
          </label>
          <Select
            id="audit-action"
            name="action"
            defaultValue={actionFilter}
            className="h-11 w-auto min-w-44"
          >
            <option value="">{t('audit.allActions')}</option>
            {actionOptions.map((action) => (
              <option key={action} value={action}>
                {humanizeAction(action)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" size="sm" variant="secondary">
          <Search className="size-3.5" aria-hidden />
          {t('common.apply')}
        </Button>
        {(q || actionFilter || page > 1) && (
          <Link
            href="/audit"
            className="inline-flex h-11 items-center rounded-lg px-2 text-xs font-medium text-muted transition hover:text-foreground"
          >
            {t('common.reset')}
          </Link>
        )}
        <span className="ml-auto self-center text-xs text-muted">
          {t('common.showing', { count: total })}
        </span>
      </form>

      {logs.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="size-5" aria-hidden />}
          title={t('audit.noLogs')}
          description={t('audit.emptyHint')}
        />
      ) : (
        <Card className="overflow-hidden">
          {/* Mobile: stacked audit entries (no horizontal table scroll) */}
          <ul className="divide-y divide-border md:hidden">
            {logs.map((log) => (
              <li key={log.id} className="space-y-2.5 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge tone="primary">{humanizeAction(log.action)}</Badge>
                  <span className="text-[11px] whitespace-nowrap text-muted">
                    {formatDateTime(log.created_at, locale)}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <dt className="text-muted">{t('audit.actor')}</dt>
                    <dd className="mt-0.5 font-medium break-words">
                      {log.actor_id ? (profileName.get(log.actor_id) ?? '—') : t('audit.system')}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('audit.store')}</dt>
                    <dd className="mt-0.5 break-words">
                      {log.store_id ? (storeName.get(log.store_id) ?? '—') : '—'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-muted">{t('audit.entity')}</dt>
                    <dd className="mt-0.5 font-medium break-words">
                      {log.entity_type}
                      {log.entity_id && (
                        <span className="mt-0.5 block font-mono text-[10px] text-muted">
                          {log.entity_id.slice(0, 8)}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
                <div
                  className="rounded-xl border border-border bg-surface-2 px-3 py-2.5 font-mono text-[11px] leading-relaxed break-words text-muted"
                  aria-label={t('audit.metadata')}
                >
                  {metadataText(log.metadata)}
                </div>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-2 text-left text-xs text-muted">
                  <th className="px-4 py-3 font-medium">{t('audit.time')}</th>
                  <th className="px-4 py-3 font-medium">{t('audit.actor')}</th>
                  <th className="px-4 py-3 font-medium">{t('audit.action')}</th>
                  <th className="px-4 py-3 font-medium">{t('audit.entity')}</th>
                  <th className="px-4 py-3 font-medium">{t('audit.store')}</th>
                  <th className="px-4 py-3 font-medium">{t('audit.metadata')}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-border/60 align-top last:border-0"
                  >
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted">
                      {formatDateTime(log.created_at, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                      {log.actor_id ? (profileName.get(log.actor_id) ?? '—') : t('audit.system')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="primary">{humanizeAction(log.action)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="block font-medium break-words">{log.entity_type}</span>
                      {log.entity_id && (
                        <span className="mt-0.5 block font-mono text-[10px] text-muted">
                          {log.entity_id.slice(0, 8)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs whitespace-nowrap text-muted">
                      {log.store_id ? (storeName.get(log.store_id) ?? '—') : '—'}
                    </td>
                    <td className="max-w-md px-4 py-3 font-mono text-[11px] leading-relaxed break-words text-muted">
                      {metadataText(log.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
              <span className="text-xs text-muted">
                {page} / {totalPages}
              </span>
              <div className="flex items-center gap-2">
                {page > 1 ? (
                  <Link href={buildHref(page - 1)} className={linkButtonClass}>
                    {t('common.previous')}
                  </Link>
                ) : (
                  <span className={disabledButtonClass}>{t('common.previous')}</span>
                )}
                {page < totalPages ? (
                  <Link href={buildHref(page + 1)} className={linkButtonClass}>
                    {t('common.next')}
                  </Link>
                ) : (
                  <span className={disabledButtonClass}>{t('common.next')}</span>
                )}
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
