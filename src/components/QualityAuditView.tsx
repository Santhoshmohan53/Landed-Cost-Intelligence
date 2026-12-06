import { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Play,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { ReportExporter } from '../core/engine';
import {
  createDatabaseBackupBundle,
  LocalDatabaseBackupBundle,
  verifyAndRestoreDatabaseBackupBundle,
} from '../core/quotationIntake';
import { InputClassification, ScenarioInput, ScenarioResult, TariffRule } from '../core/types';
import {
  runQualityGateVerificationSuite,
  VerificationTestResult,
} from '../core/verificationSuite';
import { CalculationStatusText } from './StatusText';

interface QualityAuditViewProps {
  scenarios: ScenarioInput[];
  tariffRules: TariffRule[];
  results: ScenarioResult[];
  lastPersistedAt: string | null;
  onDownloadCsv: (result: ScenarioResult) => void;
  onRestoreBackup: (scenarios: ScenarioInput[], tariffRules: TariffRule[]) => void;
}

export function QualityAuditView({
  scenarios,
  tariffRules,
  results,
  lastPersistedAt,
  onDownloadCsv,
  onRestoreBackup,
}: QualityAuditViewProps) {
  const [testResults, setTestResults] = useState<VerificationTestResult[]>(() =>
    runQualityGateVerificationSuite()
  );
  const [lastRunAt, setLastRunAt] = useState<string>(() => new Date().toLocaleTimeString());
  const [restoreFeedback, setRestoreFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleRunSuite = () => {
    setTestResults(runQualityGateVerificationSuite());
    setLastRunAt(new Date().toLocaleTimeString());
  };

  const passedCount = testResults.filter((t) => t.passed).length;

  const handleDownloadJson = (scenario: ScenarioInput, result: ScenarioResult) => {
    const json = ReportExporter.toAuditJsonString(scenario, result);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.scenarioId}-audit-${result.deterministicHash.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportFullBackup = () => {
    const bundle = createDatabaseBackupBundle(scenarios, tariffRules);
    const json = JSON.stringify(bundle, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lci-local-db-backup-${bundle.integritySha256.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFullBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as LocalDatabaseBackupBundle;
        const verified = verifyAndRestoreDatabaseBackupBundle(parsed);
        if (!verified.valid) {
          setRestoreFeedback({
            ok: false,
            message: verified.error || 'Backup integrity verification failed.',
          });
          return;
        }
        try {
          await fetch('/api/v1/storage/restore', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'LandedCostWorkbench',
            },
            body: JSON.stringify(parsed),
          });
        } catch {
          // Local fallback handled by parent
        }
        onRestoreBackup(verified.scenarios, verified.tariffRules);
        setRestoreFeedback({
          ok: true,
          message: `Verified SHA-256 (${parsed.integritySha256.slice(0, 12)}...) and restored ${verified.scenarios.length} scenario(s) & ${verified.tariffRules.length} tariff rule(s).`,
        });
      } catch (err) {
        setRestoreFeedback({
          ok: false,
          message: `Invalid JSON backup bundle: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-8">
      {/* Local Database Persistence & Tamper-Evident Backup/Restore Bar */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Local On-Disk Persistence & Tamper-Evident Database Backup / Restore
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Persisted to local server database (`data/local-workbench-db.json`) ·{' '}
                {lastPersistedAt
                  ? `Last synced ${lastPersistedAt}`
                  : 'Local persistence active'}{' '}
                · Backup bundles verify canonical SHA-256 payload integrity before restore
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Full DB Backup (.JSON)</span>
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Verify & Restore Backup</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportFullBackup}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {restoreFeedback && (
          <div
            className={`mt-4 p-3 rounded-md border text-xs font-mono ${
              restoreFeedback.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {restoreFeedback.message}
          </div>
        )}
      </section>

      {/* Live 24-Gate Independent Golden Expected-Value Verification Suite */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              24-Gate Independent Golden Expected-Value & Compliance Verification Suite
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Executes all 24 hand-calculated expected-value, UAE customs/VAT, dual-FX, quotation
              intake, and tamper-detection gates live ·{' '}
              <span className="font-mono font-semibold text-emerald-700">
                {passedCount}/{testResults.length} passing
              </span>{' '}
              · Last executed {lastRunAt}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunSuite}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            <span>Re-Run All 24 Gates</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4 whitespace-nowrap">Gate ID</th>
                <th className="py-3 px-3 whitespace-nowrap">Verification Test</th>
                <th className="py-3 px-3 whitespace-nowrap">Result</th>
                <th className="py-3 px-3">Independent Expected-Value Assertion Outcome</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Runtime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {testResults.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50/60">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {t.id}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{t.name}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{t.gate}</div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    {t.passed ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Pass</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-red-700">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        <span>Fail</span>
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-mono text-[11px]">
                    {t.passed ? t.assertionSummary : t.errorDetail}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {t.durationMs.toFixed(2)} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tamper-Evident Calculation Fingerprint & Input Provenance Store */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Tamper-Evident Calculation Fingerprints & Input Provenance Store
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Every scenario evaluation produces a reproducible SHA-256 calculation fingerprint over
            canonical SKU inputs, charge allocation methods, FX snapshots, resolved tariff rule
            versions, and output unit costs.
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {results.map((res) => {
            const matchingScenario = scenarios.find((s) => s.scenarioId === res.scenarioId);
            return (
              <div key={res.scenarioId} className="p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {res.scenarioName}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <CalculationStatusText status={res.status} />
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="text-xs font-mono text-slate-600">
                        {matchingScenario?.isSyntheticDemoData
                          ? 'Synthetic Benchmark'
                          : 'User / Imported Data'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-mono text-slate-500 break-all">
                      Tamper-Evident SHA-256: {res.deterministicHash}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onDownloadCsv(res)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                    {matchingScenario && (
                      <button
                        type="button"
                        onClick={() => handleDownloadJson(matchingScenario, res)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Audit JSON</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600">
                  <span>
                    Verified inputs:{' '}
                    <strong className="font-mono text-emerald-700">
                      {res.provenanceSummary[InputClassification.VERIFIED]}
                    </strong>
                  </span>
                  <span>
                    Sourced estimates:{' '}
                    <strong className="font-mono text-amber-700">
                      {res.provenanceSummary[InputClassification.SOURCED_ESTIMATE]}
                    </strong>
                  </span>
                  <span>
                    User assumptions:{' '}
                    <strong className="font-mono text-orange-700">
                      {res.provenanceSummary[InputClassification.USER_ASSUMPTION]}
                    </strong>
                  </span>
                  <span>
                    Missing inputs:{' '}
                    <strong className="font-mono text-red-700">
                      {res.provenanceSummary[InputClassification.MISSING]}
                    </strong>
                  </span>
                </div>

                {res.auditLog.length > 0 && (
                  <div className="pt-2 text-xs text-slate-600 space-y-1">
                    <div className="font-medium text-slate-700">Incoterm Audit Events:</div>
                    {res.auditLog.map((entry, idx) => (
                      <div key={idx} className="font-mono text-[11px] text-slate-600">
                        [{entry.event}] {entry.name}: {entry.reason}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
