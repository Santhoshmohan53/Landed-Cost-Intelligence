import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, FileSpreadsheet, Info, Plus } from 'lucide-react';
import { formatDisplayMoney } from '../core/engine';
import { CalculationStatus, ComparisonSummary } from '../core/types';
import { CalculationStatusText, RiskBandText } from './StatusText';

interface ComparisonViewProps {
  comparison: ComparisonSummary;
  hasSyntheticScenarios: boolean;
  onSelectScenario: (scenarioId: string) => void;
  onCreateScenario: () => void;
  onOpenQuotationIntake: () => void;
}

export function ComparisonView({
  comparison,
  hasSyntheticScenarios,
  onSelectScenario,
  onCreateScenario,
  onOpenQuotationIntake,
}: ComparisonViewProps) {
  const [chartMode, setChartMode] = useState<'composition' | 'cashflow'>('composition');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VALID_ONLY' | 'BLOCKED'>('ALL');

  const baseCurrency = comparison.detailedResults[0]?.baseCurrency || 'AED';

  const bestEconRow = comparison.scenarios.find(
    (s) => s.scenarioId === comparison.recommendedLowestLandedCostScenario
  );
  const bestRiskRow = comparison.scenarios.find(
    (s) => s.scenarioId === comparison.recommendedLowestRiskAdjustedScenario
  );

  const filteredScenarios = useMemo(() => {
    if (statusFilter === 'VALID_ONLY') {
      return comparison.scenarios.filter(
        (s) => s.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
      );
    }
    if (statusFilter === 'BLOCKED') {
      return comparison.scenarios.filter(
        (s) => s.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
      );
    }
    return comparison.scenarios;
  }, [comparison.scenarios, statusFilter]);

  const chartData = useMemo(() => {
    return comparison.scenarios.map((row) => ({
      name: row.scenarioId.replace(/^SCEN-/, ''),
      fullName: row.scenarioName,
      Merchandise: Number(row.merchandiseBase),
      'Logistics Charges': Number(row.allocatedChargesBase),
      'UAE Customs Duty': Number(row.dutyAndExciseBase),
      'Delay Penalty': Number(row.delayPenaltyBase),
      'Economic Landed': Number(row.economicLandedCostBase),
      'Border Cash Outlay': Number(row.cashOutlayBase),
      'Risk-Adjusted Cost': Number(row.riskAdjustedLandedCostBase),
    }));
  }, [comparison.scenarios]);

  if (comparison.scenarios.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-12 text-center">
        <h2 className="text-lg font-semibold text-slate-900">No sourcing scenarios configured</h2>
        <p className="text-sm text-slate-600 mt-2 max-w-md mx-auto">
          Import a supplier quotation CSV or create a procurement scenario to compare supplier
          merchandise prices, Incoterms 2020 freight obligations, UAE customs duties, FTA import
          VAT treatments, and lead-time delay risk.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            onClick={onOpenQuotationIntake}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Import Supplier Quotation CSV</span>
          </button>
          <button
            onClick={onCreateScenario}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Manual Scenario</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Capability Honesty Notice for Synthetic Benchmark Data */}
      {hasSyntheticScenarios && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-amber-900">
            <Info className="w-4 h-4 shrink-0 text-amber-700" />
            <span>
              <strong>Data Provenance Disclosure:</strong> Default startup scenarios are labeled{' '}
              <span className="font-mono font-semibold">
                Synthetic Demonstration Data (Pending User Quotation Import)
              </span>
              . Use the Quotation Intake Pipeline to import and hash real supplier quotation files.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenQuotationIntake}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Import Supplier Quote CSV</span>
          </button>
        </div>
      )}

      {/* Executive Decision Summary Strip */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Lowest Economic Landed Cost</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {bestEconRow
              ? `${formatDisplayMoney(bestEconRow.economicLandedCostBase, baseCurrency)} ${baseCurrency}`
              : 'No Valid Scenario'}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            {bestEconRow
              ? `${bestEconRow.supplier} · ${bestEconRow.incoterm} · GM ${bestEconRow.grossMarginPct}%`
              : 'Resolve compliance blocks to rank'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Lowest Risk-Adjusted Cost</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {bestRiskRow
              ? `${formatDisplayMoney(bestRiskRow.riskAdjustedLandedCostBase, baseCurrency)} ${baseCurrency}`
              : 'No Valid Scenario'}
          </div>
          <div className="mt-1.5 text-xs text-slate-600 truncate">
            {bestRiskRow
              ? `${bestRiskRow.supplier} · Delay penalty +${formatDisplayMoney(bestRiskRow.delayPenaltyBase, baseCurrency)}`
              : 'Resolve compliance blocks to rank'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Border Cash Outlay (Lowest Econ.)</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {bestEconRow
              ? `${formatDisplayMoney(bestEconRow.cashOutlayBase, baseCurrency)} ${baseCurrency}`
              : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-600">
            {bestEconRow
              ? Number(bestEconRow.recoverableVatBase) > 0
                ? `Includes ${formatDisplayMoney(bestEconRow.recoverableVatBase, baseCurrency)} ${baseCurrency} border recoverable VAT`
                : `Deferred reverse-charge VAT: ${formatDisplayMoney(bestEconRow.deferredReverseChargeVatBase, baseCurrency)} ${baseCurrency}`
              : 'Working capital required at customs'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Evaluated Scenarios</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900">
            {comparison.scenarios.length}
          </div>
          <div className="mt-1.5 text-xs text-slate-600">
            {
              comparison.scenarios.filter(
                (s) => s.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
              ).length
            }{' '}
            compliant ·{' '}
            {
              comparison.scenarios.filter(
                (s) => s.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
              ).length
            }{' '}
            blocked · Base {baseCurrency}
          </div>
        </div>
      </section>

      {/* Explainable Commercial Trade-Off Narrative */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="text-xs font-semibold text-slate-900 uppercase tracking-wider">
          Explainable Procurement Trade-Off Analysis & Recommendation Qualification
        </div>
        <ul className="mt-2.5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
          {comparison.tradeOffNarrative.map((line, idx) => (
            <li key={idx}>• {line}</li>
          ))}
        </ul>
      </section>

      {/* Side-by-Side Scenario Comparison Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Multi-Scenario Sourcing Comparison Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic Decimal evaluation in {baseCurrency} · Click any scenario to inspect
              SKU breakdown, UAE VAT treatment, or Bayan actuals variance
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['ALL', 'All Scenarios'],
                ['VALID_ONLY', 'Compliant'],
                ['BLOCKED', 'Blocked'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4 whitespace-nowrap">Scenario & Supplier</th>
                <th className="py-3 px-3 whitespace-nowrap">Status</th>
                <th className="py-3 px-3 whitespace-nowrap">Route / Term</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Merchandise</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Charges</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">UAE Duty</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Econ. Landed</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Cash Outlay</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">GM %</th>
                <th className="py-3 px-3 whitespace-nowrap">Risk Band</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Risk-Adjusted</th>
                <th className="py-3 px-3 text-right whitespace-nowrap">Delta vs. Best</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredScenarios.map((row) => {
                const isBestEcon =
                  row.scenarioId === comparison.recommendedLowestLandedCostScenario;
                const isBestRisk =
                  row.scenarioId === comparison.recommendedLowestRiskAdjustedScenario;
                return (
                  <tr
                    key={row.scenarioId}
                    onClick={() => onSelectScenario(row.scenarioId)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="font-medium text-slate-900 truncate">{row.scenarioName}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                        <span>{row.supplier}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px]">
                          {row.deterministicHash.slice(0, 10)}
                        </span>
                        {isBestEcon && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-blue-700 font-medium">Lowest Landed</span>
                          </>
                        )}
                        {isBestRisk && !isBestEcon && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 font-medium">Lowest Risk-Adj</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3">
                      <CalculationStatusText status={row.status} />
                    </td>
                    <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                      <span className="font-mono font-medium text-slate-800">{row.origin}</span>
                      <span className="mx-1 text-slate-400">/</span>
                      <span className="font-mono font-medium text-slate-800">{row.incoterm}</span>
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDisplayMoney(row.merchandiseBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDisplayMoney(row.allocatedChargesBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDisplayMoney(row.dutyAndExciseBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatDisplayMoney(row.economicLandedCostBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {formatDisplayMoney(row.cashOutlayBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {row.grossMarginPct}%
                    </td>
                    <td className="py-3.5 px-3">
                      <RiskBandText band={row.riskBand} />
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                      {formatDisplayMoney(row.riskAdjustedLandedCostBase, baseCurrency)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      {row.deltaVsLowestEconomicBase === null ? (
                        <span className="text-slate-400">N/A</span>
                      ) : row.deltaVsLowestEconomicBase === '0.00' ? (
                        <span className="text-emerald-700 font-medium">Baseline</span>
                      ) : (
                        <span className="text-slate-600">
                          +{formatDisplayMoney(row.deltaVsLowestEconomicBase, baseCurrency)}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectScenario(row.scenarioId);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                      >
                        <span>Inspect</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredScenarios.length === 0 && (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-sm text-slate-500">
                    No scenarios match the selected compliance filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Analytical Cost Comparison Charts */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Cost Architecture & Working-Capital Comparison
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare stacked landed-cost components or Economic Cost vs. Border Cash Outlay (all
              figures in {baseCurrency})
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              onClick={() => setChartMode('composition')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'composition'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Cost Composition
            </button>
            <button
              onClick={() => setChartMode('cashflow')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                chartMode === 'cashflow'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Economic vs. Cash Outlay
            </button>
          </div>
        </div>

        <div className="h-[340px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            {chartMode === 'composition' ? (
              <BarChart data={chartData} margin={{ top: 8, right: 20, left: 16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${formatDisplayMoney(String(value ?? 0), baseCurrency)} ${baseCurrency}`,
                    '',
                  ]}
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontFamily: 'IBM Plex Mono',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                <Bar dataKey="Merchandise" stackId="a" fill="#0F172A" />
                <Bar dataKey="Logistics Charges" stackId="a" fill="#2563EB" />
                <Bar dataKey="UAE Customs Duty" stackId="a" fill="#D97706" />
                <Bar dataKey="Delay Penalty" stackId="a" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              </BarChart>
            ) : (
              <BarChart data={chartData} margin={{ top: 8, right: 20, left: 16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${formatDisplayMoney(String(value ?? 0), baseCurrency)} ${baseCurrency}`,
                    '',
                  ]}
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontFamily: 'IBM Plex Mono',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                <Bar dataKey="Economic Landed" fill="#0F172A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Border Cash Outlay" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Risk-Adjusted Cost" fill="#64748B" radius={[4, 4, 0, 0]} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
