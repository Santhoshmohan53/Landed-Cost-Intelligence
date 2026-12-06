import { useState } from 'react';
import { Check, Copy, Info } from 'lucide-react';
import {
  D365BC_ADAPTER_SNIPPET,
  ERP_SELECTION_MATRIX,
  ERPNEXT_ADAPTER_SNIPPET,
  ODOO_ADAPTER_SNIPPET,
  RBAC_GOVERNANCE_MATRIX,
} from '../core/erpBlueprints';
import { ScenarioInput, ScenarioResult } from '../core/types';

interface ErpAdaptersViewProps {
  selectedScenario: ScenarioInput;
  selectedResult: ScenarioResult;
}

type AdapterTab = 'odoo' | 'erpnext' | 'd365bc' | 'payload';

const UAE_FEASIBILITY_MATRIX = [
  {
    provider: '1. ICP Central Customs Tariff System (icp.gov.ae)',
    intendedFunction: 'UAE HS tariff lookup, duty rates, trade agreements, restricted goods & permits.',
    apiStatus: 'Public web portal confirmed; no public OpenAPI/REST specification published.',
    stageRecommendation:
      'Stage 1 Research — Use controlled manual tariff rule packs with official source citations until approved feed is confirmed.',
  },
  {
    provider: '2. Dubai Customs Mirsal 2 B2G (dubaicustoms.gov.ae)',
    intendedFunction: 'System-to-system customs declaration submission, status, and assessed Bayan duty outcomes.',
    apiStatus:
      'B2G channel officially documented for eligible partners; current 2026 technical schema requires formal onboarding.',
    stageRecommendation:
      'Stage 2 Optional — Submit 18-question provider enquiry first; do not hardcode legacy SOAP schemas.',
  },
  {
    provider: '3. Dubai Trade TradePay Open API (dubaitrade.ae)',
    intendedFunction: 'Payment initiation and settlement reporting for Dubai Trade services.',
    apiStatus: 'Payment API only; does not provide HS tariff schedules or customs declaration valuation.',
    stageRecommendation: 'Defer — Payment settlement API only.',
  },
  {
    provider: '4. UAE PASS (Dubai Customs Notice 10/2026)',
    intendedFunction: 'Individual digital identity login and declaration signing on Dubai Trade portal.',
    apiStatus:
      'Notice 10/2026 expressly excludes B2G users from this portal signing flow; not a machine customs data API.',
    stageRecommendation: 'Defer — Do not conflate individual portal signing with B2G data integration.',
  },
  {
    provider: '5. Federal Tax Authority (FTA / EmaraTax)',
    intendedFunction: 'UAE Import VAT guidance, 15-digit TRN registration, and reverse-charge return accounting.',
    apiStatus: 'No public import-VAT calculation API confirmed; e-Invoicing ASP Peppol model is separate.',
    stageRecommendation:
      'Model locally in Stage 1 via explicit ImporterVatTreatment modes and TRN evidence.',
  },
  {
    provider: '6. Licensed UAE Customs Broker Data Exchange',
    intendedFunction: 'Import of assessed Bayan declarations and actual clearance invoices for variance reconciliation.',
    apiStatus: 'Broker-exported CSV/Excel/XML or bilateral feed.',
    stageRecommendation:
      'Stage 1 Manual Actuals Reconciliation Tab (Active) / Stage 2 Automated Broker Feed.',
  },
];

export function ErpAdaptersView({
  selectedScenario,
  selectedResult,
}: ErpAdaptersViewProps) {
  const [adapterTab, setAdapterTab] = useState<AdapterTab>('odoo');
  const [copied, setCopied] = useState(false);

  const canonicalPayload = JSON.stringify(
    {
      endpoint: 'POST /api/v1/scenarios/evaluate',
      simulation_notice: 'NON-CONNECTED STAGE 2 PAYLOAD SIMULATOR',
      engine_version: selectedResult.engineVersion,
      deterministic_hash: selectedResult.deterministicHash,
      request_payload: selectedScenario,
    },
    null,
    2
  );

  const activeCode =
    adapterTab === 'odoo'
      ? ODOO_ADAPTER_SNIPPET
      : adapterTab === 'erpnext'
      ? ERPNEXT_ADAPTER_SNIPPET
      : adapterTab === 'd365bc'
      ? D365BC_ADAPTER_SNIPPET
      : canonicalPayload;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted frames
    }
  };

  return (
    <div className="space-y-8">
      {/* Capability Honesty Disclosure Banner */}
      <div className="bg-slate-900 text-slate-100 rounded-lg px-5 py-3.5 flex items-center gap-3 text-xs">
        <Info className="w-4 h-4 shrink-0 text-blue-400" />
        <span>
          <strong>Capability Honesty Disclosure:</strong> This view is a{' '}
          <span className="font-mono font-semibold text-white">
            Stage 2 ERP Adapter Design & Payload Simulator (Non-Connected)
          </span>
          . No live external ERP or UAE government portal connection is claimed or executed without
          approved provider credentials.
        </span>
      </div>

      {/* Dubai Trade & UAE Government Integration Feasibility Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Dubai Trade & UAE Government Integration Feasibility Matrix (Stage 0 Verified Research)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Evidence-based classification of UAE customs, tariff, identity, and tax platforms · Zero
            portal scraping or undocumented API calls permitted
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4 w-64">Provider & Service</th>
                <th className="py-3 px-4">Intended Function</th>
                <th className="py-3 px-4">Official Public API / Technical Spec Status</th>
                <th className="py-3 px-4">Stage & Architecture Recommendation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {UAE_FEASIBILITY_MATRIX.map((row) => (
                <tr key={row.provider} className="align-top hover:bg-slate-50/50">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">{row.provider}</td>
                  <td className="py-3.5 px-4 text-slate-700 leading-relaxed">
                    {row.intendedFunction}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 leading-relaxed">{row.apiStatus}</td>
                  <td className="py-3.5 px-4 font-medium text-slate-900 leading-relaxed">
                    {row.stageRecommendation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Stage 2 Thin Adapter Code & Live Canonical Contract Simulator */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Stage 2 ERP Adapter Design & Payload Simulator (Non-Connected)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Simulated adapter templates & canonical REST payload for `/api/v1/scenarios/evaluate`
              · Non-destructive draft evaluation without mutating posted GL entries
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['odoo', 'Odoo 17/18 Template'],
                ['erpnext', 'ERPNext v15 Template'],
                ['d365bc', 'Dynamics 365 BC Template'],
                ['payload', 'Simulated JSON Payload'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAdapterTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  adapterTab === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          <div className="flex items-center justify-between mb-3">
            <div className="text-xs text-slate-600">
              {adapterTab === 'odoo' &&
                'Reference Python adapter blueprint inheriting purchase.order (Stage 2 Design Reference)'}
              {adapterTab === 'erpnext' &&
                'Reference Frappe v15 controller blueprint for Supplier Quotation (Stage 2 Design Reference)'}
              {adapterTab === 'd365bc' &&
                'Reference AL Codeunit blueprint calling local REST calculation endpoint (Stage 2 Design Reference)'}
              {adapterTab === 'payload' &&
                `Simulated canonical ScenarioInput payload for ${selectedScenario.scenarioId}`}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="bg-slate-950 text-slate-100 text-xs font-mono p-4 rounded-md overflow-x-auto max-h-[380px] leading-relaxed">
            <code>{activeCode}</code>
          </pre>
        </div>
      </section>

      {/* Host Platform Evaluation Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Host ERP Platform Evaluation & Selection Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4 w-44">Evaluation Dimension</th>
                <th className="py-3 px-4">Odoo 17/18 (Selected)</th>
                <th className="py-3 px-4">ERPNext v15 (Selected)</th>
                <th className="py-3 px-4">Dynamics 365 BC (Selected)</th>
                <th className="py-3 px-4">SAP S/4HANA & NetSuite (Stage 3)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ERP_SELECTION_MATRIX.map((row) => (
                <tr key={row.dimension} className="align-top hover:bg-slate-50/50">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">{row.dimension}</td>
                  <td className="py-3.5 px-4 text-slate-700 leading-relaxed">{row.odoo}</td>
                  <td className="py-3.5 px-4 text-slate-700 leading-relaxed">{row.erpnext}</td>
                  <td className="py-3.5 px-4 text-slate-700 leading-relaxed">{row.d365bc}</td>
                  <td className="py-3.5 px-4 text-slate-500 leading-relaxed">{row.sapNetSuite}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Future Multi-User Role Separation Reference Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Stage 3 Multi-User Role Separation Reference Matrix (Future Authenticated Deployment)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4 w-56">Governance Role</th>
                <th className="py-3 px-4">Permitted Actions</th>
                <th className="py-3 px-4">Prohibited Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {RBAC_GOVERNANCE_MATRIX.map((row) => (
                <tr key={row.role} className="align-top hover:bg-slate-50/50">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">{row.role}</td>
                  <td className="py-3.5 px-4 text-slate-700 leading-relaxed">
                    {row.permittedActions}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 leading-relaxed">
                    {row.prohibitedActions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
