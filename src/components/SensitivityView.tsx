import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import {
  formatDisplayMoney,
  ScenarioComparatorAndSensitivityEngine,
} from '../core/engine';
import { CalculationStatus, ScenarioInput, ScenarioResult, SensitivityParams } from '../core/types';

interface SensitivityViewProps {
  scenarios: ScenarioInput[];
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  comparator: ScenarioComparatorAndSensitivityEngine;
  baselineResult: ScenarioResult;
}

const DEFAULT_PARAMS: SensitivityParams = {
  fxShockPct: '0.10',
  freightShockPct: '0.25',
  quantityShockPct: '-0.20',
  delayExtraDays: 7,
  priceShockPct: '-0.05',
};

export function SensitivityView({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  comparator,
  baselineResult,
}: SensitivityViewProps) {
  const [params, setParams] = useState<SensitivityParams>(DEFAULT_PARAMS);
  const scenario = scenarios.find((s) => s.scenarioId === selectedScenarioId) ?? scenarios[0];

  const rows = useMemo(() => {
    if (!scenario) return [];
    return comparator.runSensitivityAnalysis(scenario, params, scenarios);
  }, [scenario, comparator, params, scenarios]);

  if (!scenario) return null;
  const baseCurr = scenario.baseCurrency;
  const isBaselineBlocked =
    baselineResult.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES;

  const chartData = rows
    .filter((r) => !r.blocked)
    .map((r) => ({
      parameter: r.parameter,
      landedImpact: Number(r.landedCostImpact),
      marginImpact: Number(r.marginImpact),
    }));

  const setPctParam = (
    key: 'fxShockPct' | 'freightShockPct' | 'quantityShockPct' | 'priceShockPct',
    percentInt: number
  ) => {
    setParams((prev) => ({
      ...prev,
      [key]: (percentInt / 100).toFixed(2),
    }));
  };

  return (
    <div className="space-y-6">
      {/* Controls Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Single-Exposure Sensitivity, Per-SKU Unit Delta & Ranking Flip Analysis
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Re-executes the full Decimal engine across 5 independent macro and operational
              shocks · Automatically blocks if baseline scenario is non-compliant
            </p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={scenario.scenarioId}
              onChange={(e) => onSelectScenario(e.target.value)}
              className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-xs truncate"
            >
              {scenarios.map((s) => (
                <option key={s.scenarioId} value={s.scenarioId}>
                  {s.scenarioName}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setParams(DEFAULT_PARAMS)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Shocks</span>
            </button>
          </div>
        </div>

        {/* Baseline Metrics Reference */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 py-4 border-b border-slate-200 text-xs">
          <div>
            <span className="text-slate-500">Baseline Economic Landed</span>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(baselineResult.totalEconomicLandedCostBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <span className="text-slate-500">Baseline Gross Margin</span>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700">
              {formatDisplayMoney(baselineResult.totalGrossMarginBase, baseCurr)} {baseCurr} (
              {baselineResult.portfolioGrossMarginPct}%)
            </div>
          </div>
          <div>
            <span className="text-slate-500">Baseline Risk-Adjusted Cost</span>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(
                baselineResult.riskResult.riskAdjustedTotalLandedCostBase,
                baseCurr
              )}{' '}
              {baseCurr}
            </div>
          </div>
          <div>
            <span className="text-slate-500">Incoterm / Origin</span>
            <div className="mt-1 text-base font-semibold font-mono text-slate-900">
              {scenario.incoterm} · {scenario.originCountry} → {scenario.destinationCountry}
            </div>
          </div>
        </div>

        {/* Interactive Shock Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 pt-5">
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="shock-fx" className="font-medium text-slate-700">
                FX Rate Shock
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {Number(params.fxShockPct) >= 0 ? '+' : ''}
                {Math.round(Number(params.fxShockPct) * 100)}%
              </span>
            </div>
            <input
              id="shock-fx"
              type="range"
              min={-25}
              max={35}
              step={1}
              value={Math.round(Number(params.fxShockPct) * 100)}
              onChange={(e) => setPctParam('fxShockPct', Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="shock-freight" className="font-medium text-slate-700">
                Main Freight Shock
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {Number(params.freightShockPct) >= 0 ? '+' : ''}
                {Math.round(Number(params.freightShockPct) * 100)}%
              </span>
            </div>
            <input
              id="shock-freight"
              type="range"
              min={-30}
              max={100}
              step={5}
              value={Math.round(Number(params.freightShockPct) * 100)}
              onChange={(e) => setPctParam('freightShockPct', Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="shock-qty" className="font-medium text-slate-700">
                Volume / Quantity
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {Number(params.quantityShockPct) >= 0 ? '+' : ''}
                {Math.round(Number(params.quantityShockPct) * 100)}%
              </span>
            </div>
            <input
              id="shock-qty"
              type="range"
              min={-50}
              max={50}
              step={5}
              value={Math.round(Number(params.quantityShockPct) * 100)}
              onChange={(e) => setPctParam('quantityShockPct', Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="shock-price" className="font-medium text-slate-700">
                Selling Price Shock
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {Number(params.priceShockPct) >= 0 ? '+' : ''}
                {Math.round(Number(params.priceShockPct) * 100)}%
              </span>
            </div>
            <input
              id="shock-price"
              type="range"
              min={-25}
              max={25}
              step={1}
              value={Math.round(Number(params.priceShockPct) * 100)}
              onChange={(e) => setPctParam('priceShockPct', Number(e.target.value))}
              className="w-full accent-blue-700"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="shock-delay" className="font-medium text-slate-700">
                Extra Route Delay
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                +{params.delayExtraDays} days
              </span>
            </div>
            <input
              id="shock-delay"
              type="range"
              min={0}
              max={30}
              step={1}
              value={params.delayExtraDays}
              onChange={(e) =>
                setParams((prev) => ({ ...prev, delayExtraDays: Number(e.target.value) }))
              }
              className="w-full accent-blue-700"
            />
          </div>
        </div>
      </div>

      {/* Blocked Baseline Warning */}
      {isBaselineBlocked && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Sensitivity Execution Blocked — Baseline Scenario Has Unresolved Compliance Errors
            </span>
          </div>
          <p className="mt-1.5 text-xs text-red-700">
            Running shock sensitivity on a blocked scenario would produce misleading 0.00 duty/VAT
            deltas. Resolve the following baseline compliance errors in the Scenario Workbench
            first:
          </p>
          <ul className="mt-2 space-y-1 text-xs font-mono text-red-800">
            {baselineResult.validationErrors.map((err, i) => (
              <li key={i}>• {err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Impact Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Shock Impact Matrix, Per-SKU Unit Cost Deltas & Ranking Flip Detection ({baseCurr})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Shock Parameter</th>
                <th className="py-3 px-3 text-right">New Landed Cost</th>
                <th className="py-3 px-3 text-right">Landed Cost Delta</th>
                <th className="py-3 px-3 text-right">New Gross Margin</th>
                <th className="py-3 px-3 text-right">Margin Delta</th>
                <th className="py-3 px-4">Per-SKU Unit Cost Delta (0.0001 {baseCurr})</th>
                <th className="py-3 px-4">Portfolio Ranking Flip?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {rows.map((r) => {
                const costDelta = Number(r.landedCostImpact);
                const marginDelta = Number(r.marginImpact);
                return (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      <div>{r.parameter}</div>
                      {r.blockReason && (
                        <div className="text-red-700 font-mono mt-0.5">{r.blockReason}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {r.blocked ? 'BLOCKED' : formatDisplayMoney(r.newEconomicLandedCost, baseCurr)}
                    </td>
                    <td
                      className={`py-3.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        costDelta > 0
                          ? 'text-red-700'
                          : costDelta < 0
                          ? 'text-emerald-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {r.blocked
                        ? '—'
                        : `${costDelta > 0 ? '+' : ''}${formatDisplayMoney(r.landedCostImpact, baseCurr)}`}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums text-slate-800">
                      {r.blocked ? 'BLOCKED' : formatDisplayMoney(r.newGrossMargin, baseCurr)}
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={
                          marginDelta < 0
                            ? 'text-red-700 font-semibold'
                            : marginDelta > 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-600'
                        }
                      >
                        {r.blocked
                          ? '—'
                          : `${marginDelta > 0 ? '+' : ''}${formatDisplayMoney(r.marginImpact, baseCurr)}`}
                      </span>
                      {r.marginNote && (
                        <div className="text-[11px] font-sans text-slate-500 mt-0.5">
                          {r.marginNote}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono">
                      {r.skuUnitCostDeltas.length === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <div className="space-y-0.5">
                          {r.skuUnitCostDeltas.map((d) => {
                            const dNum = Number(d.deltaUnitCost);
                            return (
                              <div key={d.skuCode} className="whitespace-nowrap">
                                <span className="text-slate-700 font-semibold">{d.skuCode}:</span>{' '}
                                <span className="text-slate-600">{d.shockedUnitCost}</span>{' '}
                                <span
                                  className={
                                    dNum > 0
                                      ? 'text-red-700'
                                      : dNum < 0
                                      ? 'text-emerald-700'
                                      : 'text-slate-500'
                                  }
                                >
                                  ({dNum > 0 ? '+' : ''}
                                  {d.deltaUnitCost})
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      {r.blocked ? (
                        <span className="text-red-700 font-medium">Blocked</span>
                      ) : r.flipsPreferredScenario ? (
                        <span className="text-amber-700 font-semibold">
                          Flips Leader → {r.newPreferredScenarioId}
                        </span>
                      ) : (
                        <span className="text-slate-600">
                          Rank Unchanged ({r.newPreferredScenarioId || 'Current'})
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Horizontal Tornado Impact Chart */}
      {!isBaselineBlocked && (
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <h3 className="text-base font-semibold text-slate-900">
            Landed Cost Delta by Risk Factor ({baseCurr})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-5">
            Positive values indicate cost increase; negative values indicate cost reduction relative
            to baseline.
          </p>
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 8, right: 32, left: 24, bottom: 8 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: '#475569', fontSize: 12, fontFamily: 'IBM Plex Mono' }}
                  tickFormatter={(v: number) => `${v >= 0 ? '+' : ''}${(v / 1000).toFixed(1)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="parameter"
                  width={210}
                  tick={{ fill: '#334155', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine x={0} stroke="#64748B" />
                <Tooltip
                  formatter={(value: unknown) => [
                    `${Number(value ?? 0) >= 0 ? '+' : ''}${formatDisplayMoney(String(value ?? 0), baseCurr)} ${baseCurr}`,
                    'Cost Impact',
                  ]}
                  contentStyle={{
                    borderRadius: '6px',
                    border: '1px solid #CBD5E1',
                    fontFamily: 'IBM Plex Mono',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="landedImpact" radius={[0, 4, 4, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.landedImpact > 0 ? '#DC2626' : '#16A34A'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
