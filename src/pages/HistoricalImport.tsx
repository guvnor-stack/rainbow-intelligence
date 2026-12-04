import { useCallback, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileSpreadsheet,
  FileText,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useDraws, useImportJobs } from '@/lib/hooks';
import { auditRows, type AuditRow, type ImportAudit } from '@/lib/importer';
import { detectFileKind, extractRows, type FileKind } from '@/lib/fileExtract';
import type { Draw } from '@/lib/types';
import { COLOUR_HEX } from '@/lib/analytics';
import { PageHeader } from '@/components/ui';

type Phase = 'idle' | 'reading' | 'preview' | 'saving' | 'done' | 'error';

const STATUS_BADGE: Record<AuditRow['rowStatus'], { label: string; cls: string; icon: typeof Copy }> = {
  new: { label: 'New', cls: 'bg-emerald-500/10 text-emerald-400', icon: CheckCircle2 },
  duplicate: { label: 'Duplicate', cls: 'bg-slate-500/10 text-slate-400', icon: Copy },
  conflict: { label: 'Conflict', cls: 'bg-red-500/10 text-red-400', icon: AlertTriangle },
  review: { label: 'Needs review', cls: 'bg-amber-500/10 text-amber-400', icon: Clock },
};

function Balls({ balls }: { balls: number[] }) {
  return (
    <span className="inline-flex gap-1">
      {balls.map((b, i) => (
        <span
          key={i}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold text-white"
          style={{
            backgroundColor:
              b === 49 ? '#64748b' : b % 3 === 1 ? COLOUR_HEX.red : b % 3 === 2 ? COLOUR_HEX.blue : COLOUR_HEX.green,
          }}
        >
          {b}
        </span>
      ))}
    </span>
  );
}

function downloadParsedCsv(rows: AuditRow[], sourceName: string) {
  const headers = ['draw_id', 'ball_1', 'ball_2', 'ball_3', 'ball_4', 'ball_5', 'ball_6'];
  const escapeCell = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const lines = [headers.join(',')];
  for (const row of rows) {
    if (!row.parsed || row.parsed.balls.length !== 6) continue;
    lines.push([row.parsed.draw_id, ...row.parsed.balls].map(escapeCell).join(','));
  }
  const blob = new Blob(['\uFEFF', lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = sourceName.replace(/\.pdf$/i, '') + '_converted.csv';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export default function HistoricalImport() {
  const { draws, reload: reloadDraws } = useDraws(1000);
  const { jobs, reload: reloadJobs } = useImportJobs();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [audit, setAudit] = useState<ImportAudit | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [readProgress, setReadProgress] = useState('Preparing file…');
  const [filter, setFilter] = useState<'all' | AuditRow['rowStatus']>('all');

  const existingMap = new Map<string, { balls: number[]; red: number; green: number; blue: number }>();
  for (const d of draws) {
    if (d.balls && d.red_count !== null) {
      existingMap.set(d.period_id, {
        balls: d.balls,
        red: d.red_count,
        green: d.green_count ?? 0,
        blue: d.blue_count ?? 0,
      });
    }
  }

  const handleFile = useCallback(
    async (f: File) => {
      const kind = detectFileKind(f);
      if (!kind) {
        setErrorMsg('Unsupported file type. Please upload a CSV, XLSX or PDF file.');
        setPhase('error');
        return;
      }
      setFile(f);
      setErrorMsg(null);
      setPhase('reading');
      setReadProgress('Preparing file…');
      try {
        const { rows, warnings } = await extractRows(f, kind as FileKind, setReadProgress);
        setWarnings(warnings);
        const result = auditRows(rows, existingMap);
        setAudit(result);
        setPhase('preview');
      } catch (e) {
        setErrorMsg(`Could not read the file: ${(e as Error).message}`);
        setPhase('error');
      }
    },
    [draws]
  );

  async function confirmImport() {
    if (!audit || !file) return;
    setPhase('saving');
    try {
      const path = `import-files/${Date.now()}-${file.name}`;
      const { error: upErr } = await supabase.storage.from('import-files').upload(path, file);
      if (upErr) throw upErr;

      const newRows = audit.rows.filter((r) => r.rowStatus === 'new' && r.parsed);
      const { data: job, error: jobErr } = await supabase
        .from('import_jobs')
        .insert({
          filename: file.name,
          file_type: detectFileKind(file) as FileKind,
          file_size: file.size,
          storage_path: path,
          status: 'imported',
          total_rows: audit.summary.total,
          new_rows: audit.summary.valid,
          duplicate_rows: audit.summary.duplicates,
          conflict_rows: audit.summary.conflicts,
          review_rows: audit.summary.review,
          missing_gap_count: audit.summary.missingGapCount,
          confirmed_at: new Date().toISOString(),
        })
        .select()
        .single();
      if (jobErr) throw jobErr;
      if (!job) throw new Error('Import job could not be created');

      const drawRows = newRows.map((r) => ({
        period_id: r.parsed!.draw_id,
        draw_time: r.parsed!.draw_time,
        balls: r.parsed!.balls,
        red_count: r.parsed!.red_count,
        green_count: r.parsed!.green_count,
        blue_count: r.parsed!.blue_count,
        total: r.parsed!.total,
        origin: 'imported',
        source: 'live', // KuroSoft is the source; origin='imported' keeps historical imports separate from newly collected live draws.
        source_url: 'https://kurosofthub.com/',
        verified: true,
        verified_at: new Date().toISOString(),
        import_job_id: job.id,
      }));

      for (let i = 0; i < drawRows.length; i += 200) {
        const chunk = drawRows.slice(i, i + 200);
        const { error: insErr } = await supabase.from('draws').upsert(chunk, { onConflict: 'period_id', ignoreDuplicates: true });
        if (insErr) throw insErr;
      }

      const auditRecords = audit.rows
        .filter((r) => r.rowStatus !== 'new')
        .slice(0, 500)
        .map((r) => ({
          job_id: job.id,
          draw_id: r.parsed?.draw_id ?? '(unparsed)',
          draw_time: r.parsed?.draw_time ?? null,
          balls: r.parsed?.balls ?? null,
          red_count: r.parsed?.red_count ?? null,
          green_count: r.parsed?.green_count ?? null,
          blue_count: r.parsed?.blue_count ?? null,
          total: r.parsed?.total ?? null,
          row_status: r.rowStatus,
          conflict_detail: r.conflictDetail ?? null,
        }));
      if (auditRecords.length > 0) {
        const { error: recErr } = await supabase.from('import_records').insert(auditRecords);
        if (recErr) throw recErr;
      }

      if (audit.summary.missingGapCount > 0) {
        await supabase.from('system_logs').insert({
          level: 'warn',
          source: 'collector',
          message: `Import from "${file.name}": ${audit.summary.missingGapCount} missing draw ID(s) detected in sequential range — flagged as gaps.`,
          meta: { missing_ids: audit.summary.missingIds.slice(0, 50) },
        });
      }
      if (audit.summary.conflicts > 0) {
        await supabase.from('system_logs').insert({
          level: 'warn',
          source: 'collector',
          message: `Import from "${file.name}": ${audit.summary.conflicts} conflicting record(s) preserved for review — nothing overwritten.`,
          meta: { conflicts: audit.summary.conflicts },
        });
      }

      await reloadDraws();
      await reloadJobs();
      setPhase('done');
    } catch (e) {
      setErrorMsg(`Import failed: ${(e as Error).message}`);
      setPhase('error');
    }
  }

  function reset() {
    setPhase('idle');
    setAudit(null);
    setFile(null);
    setErrorMsg(null);
    setWarnings([]);
  }

  const shown = audit?.rows.filter((r) => filter === 'all' || r.rowStatus === filter).slice(0, 100) ?? [];

  return (
    <div>
      <PageHeader
        title="Historical Data Import"
        subtitle="Upload CSV, Excel or PDF draw reports — validated, deduplicated, never silently discarded"
      />

      {phase === 'idle' && (
        <div
          className="card flex flex-col items-center justify-center gap-3 border-dashed !border-blue-500/30 p-10 text-center"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
          }}
        >
          <Upload className="h-8 w-8 text-blue-400" />
          <p className="font-display text-sm font-semibold text-white">
            Drop a historical draw report here
          </p>
          <p className="max-w-md text-xs leading-relaxed text-slate-400">
            Supported: CSV / TXT, Excel XLSX, PDF reports. Every record is validated, checked for
            duplicates and conflicts, and sequential ID gaps are flagged before anything is saved.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.xlsx,.xls,.pdf"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          <button className="btn-primary" onClick={() => fileRef.current?.click()}>
            <FileText className="h-4 w-4" /> Choose file
          </button>
        </div>
      )}

      {phase === 'reading' && <div className="card mt-4 p-5 text-center"><p className="text-sm font-semibold text-white">{readProgress}</p><p className="mt-2 text-xs text-slate-400">{file?.name} · {file ? (file.size / 1048576).toFixed(2) : '0'} MB</p><button className="btn-ghost mt-3" onClick={reset}>Cancel</button></div>}

      {(phase === 'preview' || phase === 'saving' || phase === 'done' || phase === 'error') && audit && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <div className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Total rows</p>
              <p className="font-display text-xl font-semibold text-white">{audit.summary.total}</p>
            </div>
            <div className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">New</p>
              <p className="font-display text-xl font-semibold text-emerald-400">{audit.summary.valid}</p>
            </div>
            <div className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Duplicates</p>
              <p className="font-display text-xl font-semibold text-slate-400">{audit.summary.duplicates}</p>
            </div>
            <div className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Conflicts</p>
              <p className="font-display text-xl font-semibold text-red-400">{audit.summary.conflicts}</p>
            </div>
            <div className="card p-3 text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">Needs review</p>
              <p className="font-display text-xl font-semibold text-amber-400">{audit.summary.review}</p>
            </div>
          </div>

          {audit.summary.missingGapCount > 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {audit.summary.missingGapCount} missing draw ID(s) detected within the sequential
                range (e.g. {audit.summary.missingIds.slice(0, 5).join(', ')}
                {audit.summary.missingIds.length > 5 ? '...' : ''}). These are recorded as gaps —
                the live collector will resume at the latest imported ID.
              </span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="mt-3 rounded-xl border border-blue-500/20 bg-blue-500/5 px-3 py-2.5 text-xs text-blue-300/80">
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          {phase === 'done' ? (
            <div className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Import complete: {audit.summary.valid} new draws saved as verified historical
                records. Duplicates, conflicts and review items were logged, not discarded. The
                original file is preserved in storage and the import is on the history list below.
              </span>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap gap-3">
              {file && detectFileKind(file) === 'pdf' && (
                <button className="btn-ghost" onClick={() => downloadParsedCsv(audit.rows, file.name)} disabled={!audit.rows.some((row) => row.parsed?.balls.length === 6)}>
                  <FileSpreadsheet className="h-4 w-4" /> Download converted CSV
                </button>
              )}
              <button className="btn-primary" onClick={confirmImport} disabled={phase === 'saving' || audit.summary.valid === 0}>
                {phase === 'saving' ? 'Importing...' : `Confirm import of ${audit.summary.valid} new draws`}
              </button>
              <button className="btn-ghost" onClick={reset} disabled={phase === 'saving'}>
                Cancel
              </button>
            </div>
          )}

          <div className="mt-5 card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-700/60 px-4 py-3">
              <h2 className="font-display text-sm font-semibold text-white">
                Import preview {file ? `— ${file.name}` : ''}
              </h2>
              <div className="flex gap-1.5">
                {(['all', 'new', 'duplicate', 'conflict', 'review'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFilter(f)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize transition ${
                      filter === f ? 'bg-blue-600 text-white' : 'border border-ink-600 text-slate-500'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            {shown.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">No rows for this filter.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-ink-700/60 text-[11px] uppercase tracking-wider text-slate-500">
                      <th className="px-4 py-2.5 font-medium">Draw ID</th>
                      <th className="px-4 py-2.5 font-medium">Balls</th>
                      <th className="px-4 py-2.5 font-medium">R/G/B</th>
                      <th className="px-4 py-2.5 font-medium">Winner</th>
                      <th className="px-4 py-2.5 font-medium">Status</th>
                      <th className="px-4 py-2.5 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r, i) => {
                      const badge = STATUS_BADGE[r.rowStatus];
                      const Icon = badge.icon;
                      return (
                        <tr key={i} className="border-b border-ink-800/60 last:border-0">
                          <td className="px-4 py-2 font-mono text-xs text-slate-300">
                            {r.parsed?.draw_id ?? '—'}
                          </td>
                          <td className="px-4 py-2">{r.parsed ? <Balls balls={r.parsed.balls} /> : '—'}</td>
                          <td className="px-4 py-2 font-mono text-xs text-slate-400">
                            {r.parsed ? `${r.parsed.red_count}/${r.parsed.green_count}/${r.parsed.blue_count}` : '—'}
                          </td>
                          <td className="px-4 py-2">
                            {r.parsed ? (
                              <span
                                className="capitalize"
                                style={{ color: COLOUR_HEX[r.parsed.win_colour] ?? '#94a3b8' }}
                              >
                                {r.parsed.win_colour}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="px-4 py-2">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                              <Icon className="h-3 w-3" /> {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-2 text-[11px] text-slate-500">{r.issues.join('; ') || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {phase === 'error' && errorMsg && (
        <p className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {errorMsg}
        </p>
      )}

      <div className="mt-6 card p-4">
        <h2 className="mb-3 flex items-center gap-2 font-display text-sm font-semibold text-white">
          <FileSpreadsheet className="h-4 w-4 text-blue-400" /> Import history
        </h2>
        {jobs.length === 0 ? (
          <p className="text-sm text-slate-500">No imports yet.</p>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => (
              <div
                key={j.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-700/60 bg-ink-850 px-3 py-2.5 text-xs"
              >
                <div>
                  <p className="font-medium text-slate-200">{j.filename}</p>
                  <p className="text-[11px] text-slate-500">
                    {new Date(j.created_at).toLocaleString()} · {j.file_type.toUpperCase()}
                    {j.storage_path ? ' · original file preserved' : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                  <span className="text-emerald-400">+{j.new_rows} new</span>
                  <span className="text-slate-500">{j.duplicate_rows} dup</span>
                  {j.conflict_rows > 0 && <span className="text-red-400">{j.conflict_rows} conflict</span>}
                  {j.review_rows > 0 && <span className="text-amber-400">{j.review_rows} review</span>}
                  {j.missing_gap_count > 0 && <span className="text-amber-400">{j.missing_gap_count} gap</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
