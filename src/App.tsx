import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Download,
  FileSpreadsheet,
  Menu,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Workflow,
  X,
} from 'lucide-react';
import {
  LandedCostEngine,
  ReportExporter,
  ScenarioComparatorAndSensitivityEngine,
  TariffRuleRegistry,
} from './core/engine';
import { buildDefaultTariffRules, buildThreeGoldenScenarios } from './core/defaultData';
import {
  AllocationMethod,
  ChargeCategory,
  ChargeTreatment,
  ImporterVatTreatment,
  Incoterm2020,
  InputClassification,
  RuleLifecycleStatus,
  ScenarioInput,
  ScenarioResult,
  TariffRule,
  TransportMode,
} from './core/types';
import { ComparisonView } from './components/ComparisonView';
import { QuotationIntakeView } from './components/QuotationIntakeView';
import { ScenarioWorkbench } from './components/ScenarioWorkbench';
import { SensitivityView } from './components/SensitivityView';
import { TariffRulesView } from './components/TariffRulesView';
import { QualityAuditView } from './components/QualityAuditView';
import { ErpAdaptersView } from './components/ErpAdaptersView';

type NavSection =
  | 'comparison'
  | 'intake'
  | 'workbench'
  | 'sensitivity'
  | 'rules'
  | 'audit'
  | 'erp';

const STORAGE_SCENARIOS_KEY = 'lci_scenarios_uae_v2';
const STORAGE_RULES_KEY = 'lci_tariff_rules_uae_v2';

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof BarChart3 }[] = [
  { id: 'comparison', label: 'Comparison Overview', icon: BarChart3 },
  { id: 'intake', label: 'Quotation Intake (CSV)', icon: FileSpreadsheet },
  { id: 'workbench', label: 'Scenario Workbench', icon: SlidersHorizontal },
  { id: 'sensitivity', label: 'Sensitivity Modeling', icon: Activity },
  { id: 'rules', label: 'UAE Tariff Governance', icon: BookOpen },
  { id: 'audit', label: '24-Gate Audit & Backup', icon: ShieldCheck },
  { id: 'erp', label: 'Stage 2 ERP & UAE Matrix', icon: Workflow },
];

function loadInitialScenarios(): ScenarioInput[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCENARIOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as ScenarioInput[];
      }
    }
  } catch {
    // Fallback to golden scenarios
  }
  return buildThreeGoldenScenarios();
}

function loadInitialRules(): TariffRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_RULES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as TariffRule[];
      }
    }
  } catch {
    // Fallback to default rules
  }
  return buildDefaultTariffRules();
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('comparison');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [scenarios, setScenarios] = useState<ScenarioInput[]>(loadInitialScenarios);
  const [tariffRules, setTariffRules] = useState<TariffRule[]>(loadInitialRules);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>(
    () => scenarios[0]?.scenarioId ?? 'SCEN-A-CN-FOB-SEA'
  );
  const [lastPersistedAt, setLastPersistedAt] = useState<string | null>(null);
  const hydratedFromServerRef = useRef(false);

  // Hydrate from local Node/Express on-disk database on initial mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/v1/storage/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.scenarios) && data.scenarios.length > 0) {
          setScenarios(data.scenarios);
        }
        if (Array.isArray(data.tariffRules) && data.tariffRules.length > 0) {
          setTariffRules(data.tariffRules);
        }
        if (data.updatedAt) {
          setLastPersistedAt(new Date(data.updatedAt).toLocaleTimeString());
        }
        hydratedFromServerRef.current = true;
      })
      .catch(() => {
        hydratedFromServerRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist changes to both local on-disk database and browser offline cache
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SCENARIOS_KEY, JSON.stringify(scenarios));
      localStorage.setItem(STORAGE_RULES_KEY, JSON.stringify(tariffRules));
    } catch {
      // Ignore storage quota errors
    }

    if (!hydratedFromServerRef.current) return;

    fetch('/api/v1/storage/state', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'LandedCostWorkbench',
      },
      body: JSON.stringify({ scenarios, tariffRules }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((res) => {
        if (res?.updatedAt) {
          setLastPersistedAt(new Date(res.updatedAt).toLocaleTimeString());
        }
      })
      .catch(() => {
        // Offline cache already updated
      });
  }, [scenarios, tariffRules]);

  const { comparator, comparison } = useMemo(() => {
    const registry = new TariffRuleRegistry(tariffRules);
    const engine = new LandedCostEngine(registry);
    const comp = new ScenarioComparatorAndSensitivityEngine(engine);
    const summary = comp.compareScenarios(scenarios);
    return { comparator: comp, comparison: summary };
  }, [scenarios, tariffRules]);

  const activeScenario =
    scenarios.find((s) => s.scenarioId === selectedScenarioId) ?? scenarios[0];
  const activeResult =
    comparison.detailedResults.find((r) => r.scenarioId === activeScenario?.scenarioId) ??
    comparison.detailedResults[0];

  const hasSyntheticScenarios = scenarios.some((s) => Boolean(s.isSyntheticDemoData));

  const handleSelectAndInspect = (scenarioId: string) => {
    setSelectedScenarioId(scenarioId);
    setActiveNav('workbench');
  };

  const handleUpdateScenario = (updated: ScenarioInput) => {
    setScenarios((prev) =>
      prev.map((s) => (s.scenarioId === updated.scenarioId ? updated : s))
    );
  };

  const handleConfirmImportedScenario = (importedScenario: ScenarioInput) => {
    setScenarios((prev) => {
      const exists = prev.some((s) => s.scenarioId === importedScenario.scenarioId);
      if (exists) {
        return prev.map((s) =>
          s.scenarioId === importedScenario.scenarioId ? importedScenario : s
        );
      }
      return [...prev, importedScenario];
    });
    setSelectedScenarioId(importedScenario.scenarioId);
    setActiveNav('workbench');
  };

  const handleCreateScenario = () => {
    const num = scenarios.length + 1;
    const id = `SCEN-CUSTOM-${num}-${Date.now().toString().slice(-3)}`;
    const today = '2026-03-10';
    const newScenario: ScenarioInput = {
      scenarioId: id,
      scenarioName: `Option ${String.fromCharCode(64 + num)}: New Supplier Scenario (FOB)`,
      calculationDate: today,
      baseCurrency: 'AED',
      supplierId: `SUP-NEW-${num}`,
      supplierName: 'New Candidate Supplier',
      originCountry: 'CN',
      destinationCountry: 'AE',
      regime: 'STANDARD_IMPORT',
      incoterm: Incoterm2020.FOB,
      namedIncotermPlace: 'Jebel Ali Port, Dubai',
      transportMode: TransportMode.SEA_FCL,
      recoverableVat: true,
      importerVatTreatment: ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE,
      importerTrn: '100293847500003',
      isSyntheticDemoData: false,
      skuLines: [
        {
          lineId: 'L1',
          skuCode: 'PUMP-IND-500',
          description: 'Industrial Centrifugal Pump 500m3/h',
          hsCode: '8413.70',
          hsCodeVerified: true,
          uom: 'EA',
          quantity: '20',
          unitSupplierPrice: '1180.00',
          supplierCurrency: 'USD',
          unitGrossWeightKg: '140.0',
          unitVolumeCbm: '0.65',
          targetSellingPriceBase: '6800.00',
          skuOriginCountry: 'CN',
          hsClassificationEvidence: 'Preliminary RFQ Lookup',
          certificateOfOriginVerified: true,
          priceProvenance: {
            classification: InputClassification.USER_ASSUMPTION,
            sourceName: 'Preliminary RFQ Estimate',
            sourceDate: today,
            notes: 'Created via New Scenario action',
          },
        },
      ],
      chargeLines: [
        {
          chargeId: 'C1',
          name: 'Main Ocean Freight 20ft FCL',
          category: ChargeCategory.MAIN_FREIGHT,
          amount: '2200.00',
          currency: 'USD',
          treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
          allocationMethod: AllocationMethod.VOLUME,
          provenance: {
            classification: InputClassification.SOURCED_ESTIMATE,
            sourceName: 'Forwarder Indicative Rate',
            sourceDate: today,
          },
        },
        {
          chargeId: 'C2',
          name: 'Destination Port THC & Brokerage',
          category: ChargeCategory.IMPORT_BROKERAGE,
          amount: '1500.00',
          currency: 'AED',
          treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
          allocationMethod: AllocationMethod.VALUE,
          provenance: {
            classification: InputClassification.VERIFIED,
            sourceName: 'Brokerage Tariff',
            sourceDate: today,
          },
        },
      ],
      fxRates: [
        {
          fromCurrency: 'USD',
          toCurrency: 'AED',
          rate: '3.6725',
          ratePurpose: 'BOTH',
          maxStalenessDays: 90,
          lifecycleStatus: RuleLifecycleStatus.ACTIVE,
          provenance: {
            classification: InputClassification.VERIFIED,
            sourceName: 'UAE Central Bank Peg',
            sourceDate: today,
          },
        },
        {
          fromCurrency: 'EUR',
          toCurrency: 'AED',
          rate: '3.9850',
          ratePurpose: 'BOTH',
          maxStalenessDays: 90,
          lifecycleStatus: RuleLifecycleStatus.ACTIVE,
          provenance: {
            classification: InputClassification.VERIFIED,
            sourceName: 'ECB Spot Reference',
            sourceDate: today,
          },
        },
      ],
      riskProfile: {
        supplierOtifRate: '0.90',
        routeCongestionIndex: '0.25',
        leadTimeDaysExpected: 22,
        leadTimeDaysP95: 28,
        dailyHoldingOrStockoutCostBase: '450.00',
        provenance: {
          classification: InputClassification.USER_ASSUMPTION,
          sourceName: 'Initial Risk Estimate',
          sourceDate: today,
        },
      },
      fixedOverheadAllocationBase: '15000.00',
    };
    setScenarios((prev) => [...prev, newScenario]);
    setSelectedScenarioId(id);
    setActiveNav('workbench');
  };

  const handleDuplicateScenario = (id: string) => {
    const source = scenarios.find((s) => s.scenarioId === id);
    if (!source) return;
    const copyId = `${source.scenarioId}-COPY-${Date.now().toString().slice(-3)}`;
    const copy: ScenarioInput = {
      ...JSON.parse(JSON.stringify(source)),
      scenarioId: copyId,
      scenarioName: `${source.scenarioName} (Copy)`,
      isSyntheticDemoData: false,
    };
    setScenarios((prev) => [...prev, copy]);
    setSelectedScenarioId(copyId);
  };

  const handleDeleteScenario = (id: string) => {
    if (scenarios.length <= 1) return;
    const next = scenarios.filter((s) => s.scenarioId !== id);
    setScenarios(next);
    if (selectedScenarioId === id && next[0]) {
      setSelectedScenarioId(next[0].scenarioId);
    }
  };

  const handleAddTariffRule = (rule: TariffRule) => {
    setTariffRules((prev) => [rule, ...prev]);
  };

  const handleUpdateTariffRule = (updatedRule: TariffRule) => {
    setTariffRules((prev) =>
      prev.map((r) => (r.ruleId === updatedRule.ruleId ? updatedRule : r))
    );
  };

  const handleRestoreBackup = (
    restoredScenarios: ScenarioInput[],
    restoredRules: TariffRule[]
  ) => {
    setScenarios(restoredScenarios);
    setTariffRules(restoredRules);
    if (restoredScenarios[0]) {
      setSelectedScenarioId(restoredScenarios[0].scenarioId);
    }
  };

  const handleResetDefaults = () => {
    const golden = buildThreeGoldenScenarios();
    const defaultRules = buildDefaultTariffRules();
    setScenarios(golden);
    setTariffRules(defaultRules);
    setSelectedScenarioId(golden[0].scenarioId);
  };

  const handleDownloadCsv = (result: ScenarioResult) => {
    const csv = ReportExporter.toCsvString(result);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.scenarioId}-landed-cost.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentNavLabel =
    NAV_ITEMS.find((n) => n.id === activeNav)?.label ?? 'Comparison Overview';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-[256px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setActiveNav('comparison');
              setMobileMenuOpen(false);
            }}
            className="text-[15px] font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            Landed-Cost Intelligence
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveNav(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>Reset Synthetic Benchmark</span>
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 2 concise action buttons on right */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                UAE Landed-Cost Decision Engine
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{currentNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeResult && (
              <button
                type="button"
                onClick={() => handleDownloadCsv(activeResult)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveNav('intake')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Import Quotation CSV</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeNav === 'comparison' && (
            <ComparisonView
              comparison={comparison}
              hasSyntheticScenarios={hasSyntheticScenarios}
              onSelectScenario={handleSelectAndInspect}
              onCreateScenario={handleCreateScenario}
              onOpenQuotationIntake={() => setActiveNav('intake')}
            />
          )}

          {activeNav === 'intake' && (
            <QuotationIntakeView onConfirmImportedScenario={handleConfirmImportedScenario} />
          )}

          {activeNav === 'workbench' && activeScenario && activeResult && (
            <ScenarioWorkbench
              scenarios={scenarios}
              selectedScenarioId={activeScenario.scenarioId}
              onSelectScenario={setSelectedScenarioId}
              selectedResult={activeResult}
              comparator={comparator}
              onUpdateScenario={handleUpdateScenario}
              onDuplicateScenario={handleDuplicateScenario}
              onDeleteScenario={handleDeleteScenario}
              onDownloadCsv={handleDownloadCsv}
            />
          )}

          {activeNav === 'sensitivity' && activeScenario && activeResult && (
            <SensitivityView
              scenarios={scenarios}
              selectedScenarioId={activeScenario.scenarioId}
              onSelectScenario={setSelectedScenarioId}
              comparator={comparator}
              baselineResult={activeResult}
            />
          )}

          {activeNav === 'rules' && (
            <TariffRulesView
              rules={tariffRules}
              onAddRule={handleAddTariffRule}
              onUpdateRule={handleUpdateTariffRule}
            />
          )}

          {activeNav === 'audit' && (
            <QualityAuditView
              scenarios={scenarios}
              tariffRules={tariffRules}
              results={comparison.detailedResults}
              lastPersistedAt={lastPersistedAt}
              onDownloadCsv={handleDownloadCsv}
              onRestoreBackup={handleRestoreBackup}
            />
          )}

          {activeNav === 'erp' && activeScenario && activeResult && (
            <ErpAdaptersView
              selectedScenario={activeScenario}
              selectedResult={activeResult}
            />
          )}
        </main>
      </div>
    </div>
  );
}
