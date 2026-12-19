import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { getDictionary, createTranslator } from '@/i18n';
import { reportQuerySchema } from '@/lib/validation';
import { createClient } from '@/lib/supabase/server';
import { buildReport } from '@/lib/reports';
import { buildPdfReport, buildXlsxReport } from '@/lib/reports-export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * GET /api/reports?type=...&format=xlsx|pdf&from=YYYY-MM-DD&to=YYYY-MM-DD&storeId=...
 *
 * Identity, role and store scope are resolved server-side. All data is read
 * through the user-scoped Supabase client so RLS applies to every row.
 */
export async function GET(request: Request) {
  try {
    const ctx = await getAuthContext();
    if (!ctx || !ctx.profile.is_active) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (ctx.role === 'employee') {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }

    const url = new URL(request.url);
    const parsed = reportQuerySchema.safeParse({
      type: url.searchParams.get('type') ?? '',
      format: url.searchParams.get('format') || 'xlsx',
      from: url.searchParams.get('from') ?? '',
      to: url.searchParams.get('to') ?? '',
      storeId: url.searchParams.get('storeId') || null,
    });
    if (!parsed.success) {
      return NextResponse.json({ error: 'invalid_query' }, { status: 400 });
    }
    const { type, format, from, to, storeId } = parsed.data;

    if (storeId && ctx.role !== 'super_admin' && !ctx.accessibleStoreIds.includes(storeId)) {
      return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    }

    const locale = ctx.profile.preferred_language;
    const t = createTranslator(getDictionary(locale));
    const supabase = await createClient();

    const report = await buildReport({
      supabase,
      type,
      from,
      to,
      storeId: storeId ?? null,
      locale,
      t,
    });

    const filename = `androdex-${type}-${from}_${to}.${format}`;
    const headers = {
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    };

    if (format === 'pdf') {
      const pdf = buildPdfReport(report);
      return new Response(new Uint8Array(pdf), {
        status: 200,
        headers: { ...headers, 'Content-Type': 'application/pdf' },
      });
    }

    const xlsx = await buildXlsxReport(report);
    return new Response(new Uint8Array(xlsx), {
      status: 200,
      headers: { ...headers, 'Content-Type': XLSX_MIME },
    });
  } catch (error) {
    console.error('[androdex:reports] export failed:', error);
    return NextResponse.json({ error: 'export_failed' }, { status: 500 });
  }
}
