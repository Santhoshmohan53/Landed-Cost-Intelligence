import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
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

export function ErpAdaptersView({
  selectedScenario,
  selectedResult,
}: ErpAdaptersViewProps) {
  const [adapterTab, setAdapterTab] = useState<AdapterTab>('odoo');
  const [copied, setCopied] = useState(false);

  const canonicalPayload = JSON.stringify(
    {
      endpoint: 'POST /api/v1/scenarios/evaluate',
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
      {/* Stage 2 Thin Adapter Code & Live Canonical Contract */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Stage 2 Thin ERP Adapters & Canonical REST Contract
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Zero duplicated business logic · Non-destructive RFQ/Quote evaluation without mutating
              posted GL or valuation entries
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {(
              [
                ['odoo', 'Odoo 17/18'],
                ['erpnext', 'ERPNext v15'],
                ['d365bc', 'Dynamics 365 BC'],
                ['payload', 'Live JSON Contract'],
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
                'In-process Python adapter inheriting purchase.order (LGPLv3 addon: supply_chain_landed_cost_intel)'}
              {adapterTab === 'erpnext' &&
                'In-process Frappe v15 whitelisted controller for Supplier Quotation (landed_cost_intelligence)'}
              {adapterTab === 'd365bc' &&
                'AL Codeunit calling stateless FastAPI calculation core from Purchase Quote'}
              {adapterTab === 'payload' &&
                `Live canonical ScenarioInput payload for ${selectedScenario.scenarioId}`}
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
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

      {/* Stage 3 RBAC Governance Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Stage 3 Role-Based Access Control & Override Governance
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
