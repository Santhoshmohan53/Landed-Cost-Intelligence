import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  formatDisplayMoney,
  ReportExporter,
  ScenarioComparatorAndSensitivityEngine,
} from '../core/engine';
import {
  ActualSettlementRecord,
  ALLOCATION_METHOD_LABELS,
  AllocationMethod,
  CHARGE_CATEGORY_LABELS,
  ChargeCategory,
  ChargeLineInput,
  ChargeTreatment,
  FXRateEntry,
  FXRatePurpose,
  IMPORTER_VAT_TREATMENT_LABELS,
  ImporterVatTreatment,
  INCOTERM_2020_MATRIX,
  Incoterm2020,
  InputClassification,
  RuleLifecycleStatus,
  ScenarioInput,
  ScenarioResult,
  SKULineInput,
  TransportMode,
  TREATMENT_LABELS,
} from '../core/types';
import { CalculationStatusText, ProvenanceText, RiskBandText } from './StatusText';

interface ScenarioWorkbenchProps {
  scenarios: ScenarioInput[];
  selectedScenarioId: string;
  onSelectScenario: (id: string) => void;
  selectedResult: ScenarioResult;
  comparator: ScenarioComparatorAndSensitivityEngine;
  onUpdateScenario: (updated: ScenarioInput) => void;
  onDuplicateScenario: (id: string) => void;
  onDeleteScenario: (id: string) => void;
  onDownloadCsv: (result: ScenarioResult) => void;
}

type WorkbenchTab = 'breakdown' | 'settings' | 'skus' | 'charges' | 'fx_risk' | 'actuals';

export function ScenarioWorkbench({
  scenarios,
  selectedScenarioId,
  onSelectScenario,
  selectedResult,
  comparator,
  onUpdateScenario,
  onDuplicateScenario,
  onDeleteScenario,
  onDownloadCsv,
}: ScenarioWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('breakdown');
  const scenario = scenarios.find((s) => s.scenarioId === selectedScenarioId) ?? scenarios[0];

  const defaultActuals: ActualSettlementRecord = useMemo(() => {
    if (scenario?.actualSettlement) {
      return scenario.actualSettlement;
    }
    const estPre = selectedResult.skuResults
      .reduce((acc, r) => acc + Number(r.allocatedPreImportChargesBase), 0)
      .toFixed(2);
    const estPost = selectedResult.skuResults
      .reduce((acc, r) => acc + Number(r.allocatedPostImportChargesBase), 0)
      .toFixed(2);
    return {
      bayanDeclarationNumber: 'DXB-BAYAN-2026-0091204',
      clearanceDate: scenario?.calculationDate || '2026-03-10',
      actualMerchandiseBase: selectedResult.totalMerchandiseBase,
      actualPreImportFreightInsuranceBase: estPre,
      actualCustomsDutyBase: selectedResult.totalDutyBase,
      actualPostImportPortHaulageBase: estPost,
      actualImportVatBase: selectedResult.totalImportVatBase,
      actualLeadTimeDays: scenario?.riskProfile.leadTimeDaysExpected ?? 14,
      notes: 'Baseline actuals initialized from estimated figures for variance comparison.',
    };
  }, [scenario, selectedResult]);

  if (!scenario) {
    return null;
  }

  const baseCurr = scenario.baseCurrency;
  const incotermSpec = INCOTERM_2020_MATRIX[scenario.incoterm];
  const activeVatTreatment =
    scenario.importerVatTreatment ??
    (scenario.recoverableVat
      ? ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE
      : ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE);

  const varianceReport = comparator.reconcileEstimatedVsActual(
    scenario,
    selectedResult,
    defaultActuals
  );

  const handleField = <K extends keyof ScenarioInput>(key: K, value: ScenarioInput[K]) => {
    onUpdateScenario({ ...scenario, [key]: value });
  };

  const handleVatTreatmentChange = (nextTreatment: ImporterVatTreatment) => {
    onUpdateScenario({
      ...scenario,
      importerVatTreatment: nextTreatment,
      recoverableVat: nextTreatment !== ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE,
    });
  };

  const handleUpdateSku = (idx: number, patch: Partial<SKULineInput>) => {
    const next = scenario.skuLines.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onUpdateScenario({ ...scenario, skuLines: next });
  };

  const handleAddSku = () => {
    const nextIdx = scenario.skuLines.length + 1;
    const newSku: SKULineInput = {
      lineId: `L${Date.now().toString().slice(-4)}`,
      skuCode: `SKU-NEW-0${nextIdx}`,
      description: 'New Industrial Component',
      hsCode: '8413.70',
      hsCodeVerified: true,
      uom: 'EA',
      quantity: '10',
      unitSupplierPrice: '500.00',
      supplierCurrency: 'USD',
      unitGrossWeightKg: '25.0',
      unitVolumeCbm: '0.15',
      targetSellingPriceBase: '2800.00',
      skuOriginCountry: scenario.originCountry,
      hsClassificationEvidence: 'Manual HS Tariff Lookup',
      certificateOfOriginVerified: true,
      priceProvenance: {
        classification: InputClassification.USER_ASSUMPTION,
        sourceName: 'Manual Workbench Entry',
        sourceDate: scenario.calculationDate,
        notes: 'Added interactively in Scenario Workbench',
      },
    };
    onUpdateScenario({ ...scenario, skuLines: [...scenario.skuLines, newSku] });
  };

  const handleDeleteSku = (idx: number) => {
    const next = scenario.skuLines.filter((_, i) => i !== idx);
    onUpdateScenario({ ...scenario, skuLines: next });
  };

  const handleUpdateCharge = (idx: number, patch: Partial<ChargeLineInput>) => {
    const next = scenario.chargeLines.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onUpdateScenario({ ...scenario, chargeLines: next });
  };

  const handleAddCharge = () => {
    const newCharge: ChargeLineInput = {
      chargeId: `C${Date.now().toString().slice(-4)}`,
      name: 'Additional Port / Handling Charge',
      category: ChargeCategory.OTHER_POST_IMPORT,
      amount: '500.00',
      currency: scenario.baseCurrency,
      treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
      allocationMethod: AllocationMethod.VALUE,
      targetSkuLineId: scenario.skuLines[0]?.lineId,
      provenance: {
        classification: InputClassification.USER_ASSUMPTION,
        sourceName: 'Manual Workbench Entry',
        sourceDate: scenario.calculationDate,
        notes: 'User-entered logistics charge',
      },
    };
    onUpdateScenario({ ...scenario, chargeLines: [...scenario.chargeLines, newCharge] });
  };

  const handleDeleteCharge = (idx: number) => {
    const next = scenario.chargeLines.filter((_, i) => i !== idx);
    onUpdateScenario({ ...scenario, chargeLines: next });
  };

  const handleUpdateFx = (idx: number, patch: Partial<FXRateEntry>) => {
    const next = scenario.fxRates.map((item, i) => (i === idx ? { ...item, ...patch } : item));
    onUpdateScenario({ ...scenario, fxRates: next });
  };

  const handleAddFx = () => {
    const newFx: FXRateEntry = {
      fromCurrency: 'USD',
      toCurrency: scenario.baseCurrency,
      rate: '3.6725',
      ratePurpose: 'CUSTOMS',
      maxStalenessDays: 90,
      lifecycleStatus: RuleLifecycleStatus.ACTIVE,
      provenance: {
        classification: InputClassification.VERIFIED,
        sourceName: 'UAE Central Bank Customs Declaration FX',
        sourceDate: scenario.calculationDate,
        notes: 'Dedicated customs declaration FX rate',
      },
    };
    onUpdateScenario({ ...scenario, fxRates: [...scenario.fxRates, newFx] });
  };

  const handleUpdateActuals = (patch: Partial<ActualSettlementRecord>) => {
    onUpdateScenario({
      ...scenario,
      actualSettlement: {
        ...defaultActuals,
        ...patch,
      },
    });
  };

  const handleExportAuditJson = () => {
    const json = ReportExporter.toAuditJsonString(scenario, selectedResult);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${scenario.scenarioId}-audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Scenario Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <label
              htmlFor="scenario-select"
              className="text-xs font-medium text-slate-500 whitespace-nowrap"
            >
              Active Scenario
            </label>
            <select
              id="scenario-select"
              value={scenario.scenarioId}
              onChange={(e) => onSelectScenario(e.target.value)}
              className="text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-md truncate"
            >
              {scenarios.map((s) => (
                <option key={s.scenarioId} value={s.scenarioId}>
                  {s.scenarioName}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <CalculationStatusText status={selectedResult.status} />
              <span aria-hidden="true">·</span>
              <span className="font-mono">{scenario.incoterm}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {scenario.originCountry} → {scenario.destinationCountry}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono" title={selectedResult.deterministicHash}>
                Fingerprint: {selectedResult.deterministicHash.slice(0, 12)}
              </span>
              <span aria-hidden="true">·</span>
              {scenario.isSyntheticDemoData ? (
                <span className="text-amber-700 font-medium">
                  Synthetic Demonstration Data (Pending User Quotation Import)
                </span>
              ) : scenario.quotationImportMeta ? (
                <span className="text-emerald-700 font-medium">
                  Imported Quotation: {scenario.quotationImportMeta.fileName} (SHA-256:{' '}
                  {scenario.quotationImportMeta.rawFileSha256.slice(0, 8)})
                </span>
              ) : (
                <span className="text-slate-700 font-medium">User-Authored Scenario</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDuplicateScenario(scenario.scenarioId)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              onClick={handleExportAuditJson}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Audit JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onDownloadCsv(selectedResult)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            {scenarios.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteScenario(scenario.scenarioId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white border border-red-200 rounded-md hover:bg-red-50 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Totals Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 mt-5 pt-5 border-t border-slate-200">
          <div>
            <div className="text-xs text-slate-500">Merchandise Total</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(selectedResult.totalMerchandiseBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Allocated Charges</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(selectedResult.totalAllocatedChargesBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">UAE Customs Duty</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(selectedResult.totalDutyBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Economic Landed Cost</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-blue-700">
              {formatDisplayMoney(selectedResult.totalEconomicLandedCostBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Border Cash Outlay</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatDisplayMoney(selectedResult.totalCashOutlayBase, baseCurr)} {baseCurr}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Portfolio Gross Margin</div>
            <div className="mt-1 text-base font-semibold font-mono tabular-nums text-emerald-700">
              {selectedResult.portfolioGrossMarginPct}%
            </div>
          </div>
        </div>
      </div>

      {/* Compliance Blocking Errors & Warnings Banner */}
      {selectedResult.validationErrors.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Compliance Validation Block ({selectedResult.validationErrors.length} blocking{' '}
              {selectedResult.validationErrors.length === 1 ? 'issue' : 'issues'})
            </span>
          </div>
          <ul className="mt-2 space-y-1 text-xs text-red-700 font-mono">
            {selectedResult.validationErrors.map((err, i) => (
              <li key={i}>• {err}</li>
            ))}
          </ul>
        </div>
      )}

      {selectedResult.warnings.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Provenance Notices ({selectedResult.warnings.length})</span>
          </div>
          <ul className="mt-2 space-y-1 text-xs text-amber-800">
            {selectedResult.warnings.map((w, i) => (
              <li key={i}>• {w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Workbench Sub-Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit max-w-full overflow-x-auto">
        {(
          [
            ['breakdown', 'SKU Breakdown'],
            ['settings', 'Shipment, UAE VAT & Incoterms'],
            ['skus', `SKU Lines (${scenario.skuLines.length})`],
            ['charges', `Logistics Charges (${scenario.chargeLines.length})`],
            ['fx_risk', 'Dual FX & Risk'],
            ['actuals', 'Actual vs. Estimated Variance'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              activeTab === key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: SKU BREAKDOWN TABLE */}
      {activeTab === 'breakdown' && (
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Line-Level SKU Landed Cost & Unit Economics
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Penny-reconciled charge allocation · VAT Mode: {activeVatTreatment} · Unit
                precision 0.0001 {baseCurr}
              </p>
            </div>
            <div className="text-xs text-slate-500">
              Risk Profile:{' '}
              <RiskBandText
                band={selectedResult.riskResult.riskBand}
                score={selectedResult.riskResult.compositeRiskScore}
              />{' '}
              · Delay Penalty:{' '}
              <span className="font-mono tabular-nums text-slate-900">
                {formatDisplayMoney(selectedResult.riskResult.expectedDelayPenaltyBase, baseCurr)}{' '}
                {baseCurr}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4 whitespace-nowrap">SKU / HS Code</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Qty / UOM</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Merchandise</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Pre-Import</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Customs CIF</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">UAE Duty</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Post-Import</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Import VAT (5%)</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Econ. Landed</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Cash Outlay</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Unit Landed</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Sell Price</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">GM % / Markup</th>
                  <th className="py-3 px-4 whitespace-nowrap">Applied Rule</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {selectedResult.skuResults.map((sku) => (
                  <tr key={sku.lineId} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 font-mono">{sku.skuCode}</div>
                      <div className="text-slate-500 mt-0.5 truncate max-w-[180px]">
                        {sku.description} · HS {sku.hsCode}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                      {sku.quantity} {sku.uom}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatDisplayMoney(sku.supplierMerchandiseTotalBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatDisplayMoney(sku.allocatedPreImportChargesBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatDisplayMoney(sku.customsValueBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatDisplayMoney(sku.customsDutyBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatDisplayMoney(sku.allocatedPostImportChargesBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      <div>{formatDisplayMoney(sku.importVatBase, baseCurr)}</div>
                      <div className="text-[10px] text-slate-400">
                        {activeVatTreatment ===
                        ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE
                          ? 'Reverse-Charge (FTA Return)'
                          : activeVatTreatment ===
                            ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE
                          ? 'Border Cash Recoverable'
                          : 'Non-Recoverable Capitalized'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatDisplayMoney(sku.economicLandedCostTotalBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatDisplayMoney(sku.cashOutlayTotalBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {sku.landedUnitCostBase}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800">
                      {formatDisplayMoney(sku.targetSellingPriceBase, baseCurr)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-emerald-700">{sku.grossMarginPct}%</div>
                      <div className="text-[10px] text-slate-500">+{sku.markupPct}% mkp</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {sku.appliedRuleId}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-mono text-xs font-semibold text-slate-900">
                  <td className="py-3 px-4 font-sans">Portfolio Total ({baseCurr})</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {selectedResult.skuResults.reduce((acc, r) => acc + Number(r.quantity), 0)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalMerchandiseBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-slate-500">—</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalCustomsValueBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalDutyBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalAllocatedChargesBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalImportVatBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-blue-700">
                    {formatDisplayMoney(selectedResult.totalEconomicLandedCostBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalCashOutlayBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-slate-500">—</td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {formatDisplayMoney(selectedResult.totalExpectedRevenueBase, baseCurr)}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums text-emerald-700">
                    {selectedResult.portfolioGrossMarginPct}%
                  </td>
                  <td className="py-3 px-4 font-sans font-normal text-slate-500">
                    GM: {formatDisplayMoney(selectedResult.totalGrossMarginBase, baseCurr)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SHIPMENT & INCOTERMS SETTINGS */}
      {activeTab === 'settings' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Shipment Parameters, UAE FTA Import VAT Treatment & Incoterms 2020 Contract Rules
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Changes immediately re-evaluate UAE tariff rules, customs valuation basis, TRN
              evidence, and double-counting checks.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Scenario Name
              </label>
              <input
                type="text"
                value={scenario.scenarioName}
                onChange={(e) => handleField('scenarioName', e.target.value)}
                className="w-full text-sm px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Supplier Name
              </label>
              <input
                type="text"
                value={scenario.supplierName}
                onChange={(e) => handleField('supplierName', e.target.value)}
                className="w-full text-sm px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Calculation Date (Effective Rule & FX Staleness Check)
              </label>
              <input
                type="date"
                value={scenario.calculationDate}
                onChange={(e) => handleField('calculationDate', e.target.value)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Origin Country (ISO-2)
              </label>
              <input
                type="text"
                maxLength={2}
                value={scenario.originCountry}
                onChange={(e) => handleField('originCountry', e.target.value.toUpperCase())}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Destination Jurisdiction (UAE-First Stage 1)
              </label>
              <select
                value={scenario.destinationCountry}
                onChange={(e) => handleField('destinationCountry', e.target.value)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                <option value="AE">AE (United Arab Emirates — Dubai / Jebel Ali CIF)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                UAE Customs Tariff Regime
              </label>
              <select
                value={scenario.regime}
                onChange={(e) => handleField('regime', e.target.value)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                <option value="STANDARD_IMPORT">STANDARD_IMPORT (UAE 5% MFN)</option>
                <option value="FTA_PREFERENTIAL">FTA_PREFERENTIAL (UAE-India CEPA 0%)</option>
                <option value="FREE_ZONE">FREE_ZONE (JAFZA Duty/VAT Suspended)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Incoterm 2020
              </label>
              <select
                value={scenario.incoterm}
                onChange={(e) => handleField('incoterm', e.target.value as Incoterm2020)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                {Object.values(Incoterm2020).map((term) => (
                  <option key={term} value={term}>
                    {term} — {INCOTERM_2020_MATRIX[term].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Named Port / Place of Delivery
              </label>
              <input
                type="text"
                value={scenario.namedIncotermPlace || ''}
                onChange={(e) => handleField('namedIncotermPlace', e.target.value)}
                placeholder="e.g. Jebel Ali Port, Dubai"
                className="w-full text-sm px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Transport Mode
              </label>
              <select
                value={scenario.transportMode}
                onChange={(e) => handleField('transportMode', e.target.value as TransportMode)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                {Object.values(TransportMode).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                UAE FTA Importer VAT Accounting Treatment
              </label>
              <select
                value={activeVatTreatment}
                onChange={(e) =>
                  handleVatTreatmentChange(e.target.value as ImporterVatTreatment)
                }
                className="w-full text-sm px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                {Object.values(ImporterVatTreatment).map((t) => (
                  <option key={t} value={t}>
                    {IMPORTER_VAT_TREATMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Importer FTA TRN (15-Digit Tax Registration No.)
              </label>
              <input
                type="text"
                value={scenario.importerTrn ?? ''}
                onChange={(e) => handleField('importerTrn', e.target.value)}
                placeholder="100293847500003"
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Base Reporting Currency
              </label>
              <select
                value={scenario.baseCurrency}
                onChange={(e) => handleField('baseCurrency', e.target.value)}
                className="w-full text-sm font-mono px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 bg-white"
              >
                {['AED', 'USD', 'EUR', 'GBP', 'SAR', 'KWD'].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Fixed Overhead Allocation ({baseCurr})
              </label>
              <input
                type="text"
                value={scenario.fixedOverheadAllocationBase}
                onChange={(e) => handleField('fixedOverheadAllocationBase', e.target.value)}
                className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-700">
              Active Incoterm Contract Matrix: {incotermSpec.incoterm} ({incotermSpec.label})
              {scenario.namedIncotermPlace ? ` — ${scenario.namedIncotermPlace}` : ''}
            </div>
            <p className="text-xs text-slate-600 mt-1">{incotermSpec.summary}</p>
            <div className="mt-2 text-xs text-slate-500">
              <span className="font-medium text-slate-700">Seller-included obligations: </span>
              {incotermSpec.sellerIncludedCategories.length > 0
                ? incotermSpec.sellerIncludedCategories
                    .map((c) => CHARGE_CATEGORY_LABELS[c])
                    .join(' · ')
                : 'None (Ex Works)'}
              <span className="mx-2 text-slate-300">|</span>
              <span className="font-medium text-slate-700">Import duties & VAT: </span>
              {incotermSpec.buyerPaysImportDutyAndTaxes
                ? 'Buyer responsible'
                : 'Seller responsible (DDP)'}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SKU LINES EDITOR */}
      {activeTab === 'skus' && (
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                SKU Line Items & HS / Origin Evidence
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Uncheck HS Verified, uncheck CoO under FTA_PREFERENTIAL, or enter an expired HS
                code (9999.99) to test the fail-visibly compliance gates.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddSku}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add SKU Line</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                  <th className="py-2.5 px-3">SKU Code</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">HS Code</th>
                  <th className="py-2.5 px-3 text-center">HS Ver.</th>
                  <th className="py-2.5 px-3 text-center">CoO Ver.</th>
                  <th className="py-2.5 px-3">UOM</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3">Curr</th>
                  <th className="py-2.5 px-3 text-right">Wt (kg)</th>
                  <th className="py-2.5 px-3 text-right">Vol (CBM)</th>
                  <th className="py-2.5 px-3 text-right">Target Sell ({baseCurr})</th>
                  <th className="py-2.5 px-3">Provenance</th>
                  <th className="py-2.5 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scenario.skuLines.map((sku, idx) => (
                  <tr key={sku.lineId}>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={sku.skuCode}
                        onChange={(e) => handleUpdateSku(idx, { skuCode: e.target.value })}
                        className="w-28 font-mono px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={sku.description}
                        onChange={(e) => handleUpdateSku(idx, { description: e.target.value })}
                        className="w-40 px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={sku.hsCode}
                        onChange={(e) => handleUpdateSku(idx, { hsCode: e.target.value })}
                        className="w-20 font-mono px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={sku.hsCodeVerified}
                        onChange={(e) => handleUpdateSku(idx, { hsCodeVerified: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        aria-label={`Verify HS code for ${sku.skuCode}`}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={sku.certificateOfOriginVerified ?? true}
                        onChange={(e) =>
                          handleUpdateSku(idx, { certificateOfOriginVerified: e.target.checked })
                        }
                        className="w-4 h-4 rounded border-slate-300 text-blue-700"
                        aria-label={`Verify Certificate of Origin for ${sku.skuCode}`}
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={sku.uom || 'EA'}
                        onChange={(e) =>
                          handleUpdateSku(idx, { uom: e.target.value.toUpperCase() })
                        }
                        className="w-12 font-mono px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={sku.quantity}
                        onChange={(e) => handleUpdateSku(idx, { quantity: e.target.value })}
                        className="w-16 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={sku.unitSupplierPrice}
                        onChange={(e) =>
                          handleUpdateSku(idx, { unitSupplierPrice: e.target.value })
                        }
                        className="w-24 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={sku.supplierCurrency}
                        onChange={(e) => handleUpdateSku(idx, { supplierCurrency: e.target.value })}
                        className="font-mono px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {['USD', 'EUR', 'AED', 'GBP', 'CNY', 'SAR'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={sku.unitGrossWeightKg}
                        onChange={(e) =>
                          handleUpdateSku(idx, { unitGrossWeightKg: e.target.value })
                        }
                        className="w-16 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={sku.unitVolumeCbm}
                        onChange={(e) => handleUpdateSku(idx, { unitVolumeCbm: e.target.value })}
                        className="w-16 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={sku.targetSellingPriceBase}
                        onChange={(e) =>
                          handleUpdateSku(idx, { targetSellingPriceBase: e.target.value })
                        }
                        className="w-24 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <ProvenanceText classification={sku.priceProvenance.classification} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteSku(idx)}
                        className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
                        aria-label={`Remove SKU ${sku.skuCode}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: LOGISTICS CHARGES EDITOR */}
      {activeTab === 'charges' && (
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Freight, Insurance, Port & Brokerage Charges (Including Direct SKU Assignment)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Every charge reconciles to the exact penny across SKUs. Setting a seller-obligated
                category under {scenario.incoterm} to Buyer Pays Separately triggers a double-count
                block unless a contractual exception override reason is recorded.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddCharge}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Charge</span>
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                  <th className="py-2.5 px-3">Charge Name</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Curr</th>
                  <th className="py-2.5 px-3">Incoterm Treatment</th>
                  <th className="py-2.5 px-3">Allocation Basis</th>
                  <th className="py-2.5 px-3">Target SKU (if Direct)</th>
                  <th className="py-2.5 px-3">Provenance</th>
                  <th className="py-2.5 px-3 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {scenario.chargeLines.map((ch, idx) => (
                  <tr key={ch.chargeId}>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        value={ch.name}
                        onChange={(e) => handleUpdateCharge(idx, { name: e.target.value })}
                        className="w-48 px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={ch.category}
                        onChange={(e) =>
                          handleUpdateCharge(idx, { category: e.target.value as ChargeCategory })
                        }
                        className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {Object.values(ChargeCategory).map((cat) => (
                          <option key={cat} value={cat}>
                            {CHARGE_CATEGORY_LABELS[cat]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <input
                        type="text"
                        value={ch.amount}
                        onChange={(e) => handleUpdateCharge(idx, { amount: e.target.value })}
                        className="w-24 text-right font-mono tabular-nums px-2 py-1.5 border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={ch.currency}
                        onChange={(e) => handleUpdateCharge(idx, { currency: e.target.value })}
                        className="font-mono px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {['AED', 'USD', 'EUR', 'GBP', 'SAR'].map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={ch.treatment}
                        onChange={(e) =>
                          handleUpdateCharge(idx, { treatment: e.target.value as ChargeTreatment })
                        }
                        className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {Object.values(ChargeTreatment).map((t) => (
                          <option key={t} value={t}>
                            {TREATMENT_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={ch.allocationMethod}
                        onChange={(e) => {
                          const nextMethod = e.target.value as AllocationMethod;
                          handleUpdateCharge(idx, {
                            allocationMethod: nextMethod,
                            targetSkuLineId:
                              nextMethod === AllocationMethod.DIRECT_SKU
                                ? ch.targetSkuLineId || scenario.skuLines[0]?.lineId
                                : ch.targetSkuLineId,
                          });
                        }}
                        className="px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {Object.values(AllocationMethod).map((m) => (
                          <option key={m} value={m}>
                            {ALLOCATION_METHOD_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-3">
                      {ch.allocationMethod === AllocationMethod.DIRECT_SKU ? (
                        <select
                          value={ch.targetSkuLineId || scenario.skuLines[0]?.lineId || ''}
                          onChange={(e) =>
                            handleUpdateCharge(idx, { targetSkuLineId: e.target.value })
                          }
                          className="font-mono px-2 py-1.5 border border-slate-300 rounded bg-white"
                        >
                          {scenario.skuLines.map((sku) => (
                            <option key={sku.lineId} value={sku.lineId}>
                              {sku.skuCode} ({sku.lineId})
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-slate-400">All SKUs</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <ProvenanceText classification={ch.provenance.classification} />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteCharge(idx)}
                        className="p-1.5 text-slate-400 hover:text-red-700 transition-colors"
                        aria-label={`Remove charge ${ch.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: DUAL FX RATES & RISK PROFILE */}
      {activeTab === 'fx_risk' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Dual Foreign Exchange Rates (Commercial vs. Customs Declaration FX)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Validates FX staleness against Calculation Date ({scenario.calculationDate}) ·
                  Supports separate bank settlement vs. UAE Central Bank customs valuation rates
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddFx}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add FX Pair</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-medium">
                    <th className="py-2">Pair</th>
                    <th className="py-2">Purpose</th>
                    <th className="py-2 text-right">Rate</th>
                    <th className="py-2 pl-2">Source Date</th>
                    <th className="py-2 pl-2">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {scenario.fxRates.map((fx, idx) => (
                    <tr key={`${fx.fromCurrency}-${fx.toCurrency}-${idx}`}>
                      <td className="py-2.5 pr-2 whitespace-nowrap font-mono">
                        <input
                          type="text"
                          maxLength={3}
                          value={fx.fromCurrency}
                          onChange={(e) =>
                            handleUpdateFx(idx, { fromCurrency: e.target.value.toUpperCase() })
                          }
                          className="w-12 font-mono px-1.5 py-1 border border-slate-300 rounded"
                        />
                        <span className="mx-1">→</span>
                        <input
                          type="text"
                          maxLength={3}
                          value={fx.toCurrency}
                          onChange={(e) =>
                            handleUpdateFx(idx, { toCurrency: e.target.value.toUpperCase() })
                          }
                          className="w-12 font-mono px-1.5 py-1 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2.5 pr-2">
                        <select
                          value={fx.ratePurpose ?? 'BOTH'}
                          onChange={(e) =>
                            handleUpdateFx(idx, { ratePurpose: e.target.value as FXRatePurpose })
                          }
                          className="font-mono px-1.5 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="BOTH">BOTH</option>
                          <option value="COMMERCIAL">COMMERCIAL</option>
                          <option value="CUSTOMS">CUSTOMS</option>
                        </select>
                      </td>
                      <td className="py-2.5 text-right">
                        <input
                          type="text"
                          value={fx.rate}
                          onChange={(e) => handleUpdateFx(idx, { rate: e.target.value })}
                          className="w-20 text-right font-mono tabular-nums px-2 py-1 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2.5 pl-2">
                        <input
                          type="date"
                          value={fx.provenance.sourceDate}
                          onChange={(e) =>
                            handleUpdateFx(idx, {
                              provenance: { ...fx.provenance, sourceDate: e.target.value },
                            })
                          }
                          className="font-mono px-1.5 py-1 border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-2.5 pl-2 text-slate-600">
                        <div className="truncate max-w-[140px]">{fx.provenance.sourceName}</div>
                        <ProvenanceText classification={fx.provenance.classification} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Supplier & Route Risk Profile
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Quantifies OTIF reliability, port congestion, and P95 lead-time delay penalty
                </p>
              </div>
              <RiskBandText
                band={selectedResult.riskResult.riskBand}
                score={selectedResult.riskResult.compositeRiskScore}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Supplier OTIF Rate (0.00–1.00)
                </label>
                <input
                  type="text"
                  value={scenario.riskProfile.supplierOtifRate ?? ''}
                  onChange={(e) =>
                    handleField('riskProfile', {
                      ...scenario.riskProfile,
                      supplierOtifRate: e.target.value.trim() === '' ? null : e.target.value,
                    })
                  }
                  className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Route Congestion Index (0.00–1.00)
                </label>
                <input
                  type="text"
                  value={scenario.riskProfile.routeCongestionIndex ?? ''}
                  onChange={(e) =>
                    handleField('riskProfile', {
                      ...scenario.riskProfile,
                      routeCongestionIndex: e.target.value.trim() === '' ? null : e.target.value,
                    })
                  }
                  className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Expected Lead Time (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  value={scenario.riskProfile.leadTimeDaysExpected}
                  onChange={(e) =>
                    handleField('riskProfile', {
                      ...scenario.riskProfile,
                      leadTimeDaysExpected: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  P95 Lead Time (Days)
                </label>
                <input
                  type="number"
                  min={0}
                  value={scenario.riskProfile.leadTimeDaysP95}
                  onChange={(e) =>
                    handleField('riskProfile', {
                      ...scenario.riskProfile,
                      leadTimeDaysP95: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Daily Holding / Stockout Cost ({baseCurr})
                </label>
                <input
                  type="text"
                  value={scenario.riskProfile.dailyHoldingOrStockoutCostBase}
                  onChange={(e) =>
                    handleField('riskProfile', {
                      ...scenario.riskProfile,
                      dailyHoldingOrStockoutCostBase: e.target.value,
                    })
                  }
                  className="w-full text-sm font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                P95 Expected Delay ({selectedResult.riskResult.expectedDelayDays} days) Penalty
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                +{formatDisplayMoney(selectedResult.riskResult.expectedDelayPenaltyBase, baseCurr)}{' '}
                {baseCurr}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600">Risk-Adjusted Total Landed Cost</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {formatDisplayMoney(
                  selectedResult.riskResult.riskAdjustedTotalLandedCostBase,
                  baseCurr
                )}{' '}
                {baseCurr}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: ACTUAL VS. ESTIMATED COST & BAYAN RECONCILIATION */}
      {activeTab === 'actuals' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Estimated-vs-Actual Cost & Customs Bayan Variance Reconciliation
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compare pre-shipment landed-cost estimates against actual Dubai Customs Bayan
                assessed duties, forwarder invoices, and actual delivery lead time.
              </p>
            </div>
            <div className="text-xs font-mono text-slate-600">
              Bayan Ref: <strong className="text-slate-900">{defaultActuals.bayanDeclarationNumber}</strong> · Cleared:{' '}
              {defaultActuals.clearanceDate}
            </div>
          </div>

          {/* Editable Actual Clearance Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Customs Bayan Declaration No.
              </label>
              <input
                type="text"
                value={defaultActuals.bayanDeclarationNumber}
                onChange={(e) => handleUpdateActuals({ bayanDeclarationNumber: e.target.value })}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Customs Clearance Date
              </label>
              <input
                type="date"
                value={defaultActuals.clearanceDate}
                onChange={(e) => handleUpdateActuals({ clearanceDate: e.target.value })}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Merchandise Invoiced ({baseCurr})
              </label>
              <input
                type="text"
                value={defaultActuals.actualMerchandiseBase}
                onChange={(e) => handleUpdateActuals({ actualMerchandiseBase: e.target.value })}
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Pre-Import Freight & Ins. ({baseCurr})
              </label>
              <input
                type="text"
                value={defaultActuals.actualPreImportFreightInsuranceBase}
                onChange={(e) =>
                  handleUpdateActuals({ actualPreImportFreightInsuranceBase: e.target.value })
                }
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Bayan Assessed Duty ({baseCurr})
              </label>
              <input
                type="text"
                value={defaultActuals.actualCustomsDutyBase}
                onChange={(e) => handleUpdateActuals({ actualCustomsDutyBase: e.target.value })}
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Post-Import Port & Haulage ({baseCurr})
              </label>
              <input
                type="text"
                value={defaultActuals.actualPostImportPortHaulageBase}
                onChange={(e) =>
                  handleUpdateActuals({ actualPostImportPortHaulageBase: e.target.value })
                }
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Import VAT Assessed ({baseCurr})
              </label>
              <input
                type="text"
                value={defaultActuals.actualImportVatBase}
                onChange={(e) => handleUpdateActuals({ actualImportVatBase: e.target.value })}
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Actual Transit & Clearance Days
              </label>
              <input
                type="number"
                min={0}
                value={defaultActuals.actualLeadTimeDays}
                onChange={(e) =>
                  handleUpdateActuals({ actualLeadTimeDays: Number(e.target.value) || 0 })
                }
                className="w-full font-mono tabular-nums px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          {/* Variance Reconciliation Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-3 px-4">Cost / Operational Category</th>
                  <th className="py-3 px-4 text-right">Estimated ({baseCurr})</th>
                  <th className="py-3 px-4 text-right">Actual Settled ({baseCurr})</th>
                  <th className="py-3 px-4 text-right">Variance ({baseCurr})</th>
                  <th className="py-3 px-4 text-right">Variance %</th>
                  <th className="py-3 px-4">Direction</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {varianceReport.lines.map((line) => {
                  const varNum = Number(line.varianceBase);
                  return (
                    <tr key={line.categoryLabel}>
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {line.categoryLabel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {formatDisplayMoney(line.estimatedBase, baseCurr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900 font-medium">
                        {formatDisplayMoney(line.actualBase, baseCurr)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          varNum > 0
                            ? 'text-red-700'
                            : varNum < 0
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                        }`}
                      >
                        {varNum > 0 ? '+' : ''}
                        {formatDisplayMoney(line.varianceBase, baseCurr)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {varNum > 0 ? '+' : ''}
                        {line.variancePct}%
                      </td>
                      <td className="py-3 px-4">
                        {varNum === 0 ? (
                          <span className="text-slate-500">On Budget</span>
                        ) : line.favorable ? (
                          <span className="text-emerald-700 font-medium">Favorable Saving</span>
                        ) : (
                          <span className="text-red-700 font-medium">Unfavorable Overrun</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-mono text-xs font-semibold text-slate-900">
                  <td className="py-3 px-4 font-sans">Total Economic Landed Cost</td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {formatDisplayMoney(varianceReport.estimatedEconomicLandedBase, baseCurr)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {formatDisplayMoney(varianceReport.actualEconomicLandedBase, baseCurr)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right tabular-nums ${
                      Number(varianceReport.totalEconomicVarianceBase) > 0
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    {Number(varianceReport.totalEconomicVarianceBase) > 0 ? '+' : ''}
                    {formatDisplayMoney(varianceReport.totalEconomicVarianceBase, baseCurr)}
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    {Number(varianceReport.totalEconomicVarianceBase) > 0 ? '+' : ''}
                    {varianceReport.totalEconomicVariancePct}%
                  </td>
                  <td className="py-3 px-4 font-sans font-normal text-slate-600">
                    Lead Time: Est {varianceReport.estimatedLeadTimeDays}d vs Act{' '}
                    {varianceReport.actualLeadTimeDays}d (
                    {varianceReport.leadTimeVarianceDays >= 0 ? '+' : ''}
                    {varianceReport.leadTimeVarianceDays}d)
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
