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
import { useDraws, useImportJobs } from '@/lib/hooks';
import {
  addDrawsToStore,
  addImportJob,
  addSystemLog,
  getStoredCheckpoint,
  saveCheckpoint,
} from '@/lib/localStore';
import { auditRows, type AuditRow, type ImportAudit } from '@/lib/importer';
import { detectFileKind, extractRows, type FileKind } from '@/lib/fileExtract';
import type { Draw } from '@/lib/types';
import { COLOUR_HEX } from '@/lib/analytics';
import { EmptyState, PageHeader } from '@/components/ui';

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

export default function HistoricalImport() {
  const { draws, reload: reloadDraws } = useDraws(5000);
  const { jobs, reload: reloadJobs } = useImportJobs();
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [audit, setAudit] = useState<ImportAudit | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
      try {
        const { rows, warnings: w } = await extractRows(f, kind as FileKind);
        setWarnings(w);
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

  function confirmImport() {
    if (!audit || !file) return;
    setPhase('saving');
    try {
      const nowIso = new Date().toISOString();
      const jobId = `job-${Date.now()}`;
      const newRows = audit.rows.filter((r) => r.rowStatus === 'new' && r.parsed);

      const drawRows: Draw[] = newRows.map((r) => {
        const p = r.parsed!;
        return {
          id: `imp-${p.draw_id}`,
          period_id: p.draw_id,
          game_type: '49ja',
          draw_time: p.draw_time,
          number: null,
          colour: null,
          is_big: p.total >= 152,
          source: 'live',
          origin: 'imported',
          balls: p.balls,
          red_count: p.red_count,
          green_count: p.green_count,
          blue_count: p.blue_count,
          total: p.total,
          import_job_id: jobId,
          conflict_note: null,
          source_url: null,
          verified: true,
          verified_at: nowIso,
          created_at: nowIso,
        };
      });

      const inserted = addDrawsToStore(drawRows);

      addImportJob({
        id: jobId,
        filename: file.name,
        file_type: (detectFileKind(file) ?? 'csv') as FileKind,
        file_size: file.size,
        storage_path: null,
        status: 'imported',
        total_rows: audit.summary.total,
        new_rows: inserted,
        duplicate_rows: audit.summary.duplicates,
        conflict_rows: audit.summary.conflicts,
        review_rows: audit.summary.review,
        missing_gap_count: audit.summary.missingGapCount,
        notes: null,
        created_at: nowIso,
        confirmed_at: nowIso,
      });

      if (drawRows.length > 0) {
        const maxImportedId = drawRows.reduce(
          (m, d) => (Number(d.period_id) > Number(m) ? d.period_id : m),
          drawRows[0].period_id
        );
        const cp = getStoredCheckpoint();
        if (!cp?.checkpoint_draw_id || Number(maxImportedId) > Number(cp.checkpoint_draw_id)) {
          saveCheckpoint({
            id: 'local-cp',
            historical_started: true,
            checkpoint_draw_id: maxImportedId,
            checkpoint_source: `import:${file.name}`,
            updated_at: nowIso,
          });
        }
      }

      addSystemLog('info', 'collector', `Imported ${inserted} draws from "${file.name}".`);
      if (audit.summary.missingGapCount > 0) {
        addSystemLog(
          'warn',
          'collector',
          `Import "${file.name}": ${audit.summary.missingGapCount} missing draw ID(s) detected in range.`
        );
      }

      reloadDraws();
      reloadJobs();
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
        subtitle="Upload your 49ja CSV, Excel or PDF reports — saved directly in your browser and merged with 10s live draws"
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
            Drop your 49ja CSV / Excel / PDF file here
          </p>
          <p className="max-w-md text-xs leading-relaxed text-slate-400">
            Works directly with your exported 49ja CSVs (`Draw ID,Balls,...`). All draws are validated,
            deduplicated, and stored right away for instant 5-strategy backtesting.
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

      {phase === 'reading' && <EmptyState message="Reading and validating file..." />}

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
                {audit.summary.missingIds.length > 5 ? '...' : ''}).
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
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm text-emerald-300">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Import complete: {audit.summary.valid} new draws saved and ready across all strategies.
              </span>
              <button className="btn-ghost !py-1.5 text-xs" onClick={reset}>
                Import another file
              </button>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap gap-3">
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
