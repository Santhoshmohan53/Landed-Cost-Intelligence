import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, Search, XCircle } from 'lucide-react';
import {
  CHARGE_CATEGORY_LABELS,
  CustomsValuationBasis,
  INCOTERM_2020_MATRIX,
  Incoterm2020,
  InputClassification,
  RuleLifecycleStatus,
  TariffRule,
} from '../core/types';
import { ProvenanceText } from './StatusText';

interface TariffRulesViewProps {
  rules: TariffRule[];
  onAddRule: (rule: TariffRule) => void;
  onUpdateRule: (updatedRule: TariffRule) => void;
}

export function TariffRulesView({ rules, onAddRule, onUpdateRule }: TariffRulesViewProps) {
  const [search, setSearch] = useState('');
  const [referenceDate, setReferenceDate] = useState('2026-03-10');
  const [showAddForm, setShowAddForm] = useState(false);

  const [formState, setFormState] = useState({
    ruleId: 'AE-8504.40-MFN-2026-V2',
    destinationCountry: 'AE',
    hsCode: '8504.40',
    originCountry: '*',
    regime: 'STANDARD_IMPORT',
    customsValuationBasis: CustomsValuationBasis.CIF,
    adValoremDutyRate: '0.05',
    vatRate: '0.05',
    requiresCertificateOfOrigin: false,
    effectiveFrom: '2026-01-01',
    effectiveTo: '2026-12-31',
    reviewBy: '2026-10-01',
    sourceName: 'UAE ICP Central Customs Tariff Schedule 2026',
  });

  const filteredRules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rules;
    return rules.filter(
      (r) =>
        r.ruleId.toLowerCase().includes(q) ||
        r.hsCode.toLowerCase().includes(q) ||
        r.destinationCountry.toLowerCase().includes(q) ||
        r.regime.toLowerCase().includes(q) ||
        r.provenance.sourceName.toLowerCase().includes(q)
    );
  }, [rules, search]);

  const getRuleValidity = (rule: TariffRule): { label: string; cls: string } => {
    const st = rule.lifecycleStatus ?? RuleLifecycleStatus.ACTIVE;
    if (st === RuleLifecycleStatus.REJECTED) {
      return { label: 'Rejected (Blocks)', cls: 'text-red-700 font-semibold' };
    }
    if (st !== RuleLifecycleStatus.ACTIVE && st !== RuleLifecycleStatus.APPROVED) {
      return {
        label: `Pending Approval (${st} — Blocks)`,
        cls: 'text-amber-700 font-semibold',
      };
    }
    const p = rule.provenance;
    if (p.effectiveFrom && referenceDate < p.effectiveFrom) {
      return { label: 'Not Yet Effective (Blocks)', cls: 'text-amber-700 font-semibold' };
    }
    if (p.effectiveTo && referenceDate > p.effectiveTo) {
      return { label: 'Expired (Blocks)', cls: 'text-red-700 font-semibold' };
    }
    if (p.reviewBy && referenceDate > p.reviewBy) {
      return { label: 'Past Review Date (Blocks)', cls: 'text-red-700 font-semibold' };
    }
    return { label: `Active (${st})`, cls: 'text-emerald-700 font-medium' };
  };

  const handleLifecycleTransition = (rule: TariffRule, nextStatus: RuleLifecycleStatus) => {
    const nextClass =
      nextStatus === RuleLifecycleStatus.ACTIVE || nextStatus === RuleLifecycleStatus.APPROVED
        ? InputClassification.VERIFIED
        : rule.provenance.classification;

    onUpdateRule({
      ...rule,
      lifecycleStatus: nextStatus,
      provenance: {
        ...rule.provenance,
        classification: nextClass,
        reviewedBy:
          nextStatus === RuleLifecycleStatus.REVIEWED ||
          nextStatus === RuleLifecycleStatus.APPROVED ||
          nextStatus === RuleLifecycleStatus.ACTIVE
            ? 'Trade Compliance Reviewer'
            : rule.provenance.reviewedBy,
        approvedBy:
          nextStatus === RuleLifecycleStatus.APPROVED ||
          nextStatus === RuleLifecycleStatus.ACTIVE
            ? 'Head of Procurement & Compliance'
            : rule.provenance.approvedBy,
      },
    });
  };

  const handleSubmitRule = (e: React.FormEvent) => {
    e.preventDefault();
    const newRule: TariffRule = {
      ruleId: formState.ruleId.trim(),
      destinationCountry: formState.destinationCountry.trim().toUpperCase(),
      hsCode: formState.hsCode.trim(),
      originCountry: formState.originCountry.trim().toUpperCase() || '*',
      regime: formState.regime.trim().toUpperCase(),
      customsValuationBasis: formState.customsValuationBasis,
      adValoremDutyRate: formState.adValoremDutyRate.trim() || '0.00',
      specificDutyPerUnit: '0.00',
      specificDutyCurrency: 'AED',
      exciseRate: '0.00',
      vatRate: formState.vatRate.trim() || '0.00',
      merchandiseProcessingFeeRate: '0.00',
      mpfMinAmount: '0.00',
      mpfMaxAmount: '0.00',
      lifecycleStatus: RuleLifecycleStatus.DRAFT,
      requiresCertificateOfOrigin: formState.requiresCertificateOfOrigin,
      provenance: {
        classification: InputClassification.SOURCED_ESTIMATE,
        sourceName: formState.sourceName.trim() || 'Controlled Manual UAE Tariff Pack',
        sourceDate: referenceDate,
        effectiveFrom: formState.effectiveFrom,
        effectiveTo: formState.effectiveTo,
        reviewBy: formState.reviewBy,
        notes: 'Registered as DRAFT — Requires explicit Review → Approval before activation',
      },
    };
    onAddRule(newRule);
    setShowAddForm(false);
  };

  return (
    <div className="space-y-8">
      {/* Tariff Rule Registry & Governance State Machine */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Single-User Governance & Effective-Dated UAE Tariff Rule Packs (Draft → Reviewed → Approved → Active)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Controlled manual tariff packs with authority source citations · Newly entered rules
              start in DRAFT and cannot be applied until promoted to APPROVED/ACTIVE
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter HS code, regime, status..."
                className="text-xs pl-8 pr-3 py-2 border border-slate-300 rounded-md w-56 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <label htmlFor="ref-date" className="whitespace-nowrap">
                Eval Date:
              </label>
              <input
                id="ref-date"
                type="date"
                value={referenceDate}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="font-mono text-xs px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{showAddForm ? 'Close Form' : 'Draft New Tariff Rule'}</span>
            </button>
          </div>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleSubmitRule}
            className="p-6 border-b border-slate-200 bg-slate-50/70 space-y-4"
          >
            <div className="text-sm font-semibold text-slate-900">
              Create Draft Tariff Rule (Requires Review & Approval Transition Before Activation)
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Rule ID</label>
                <input
                  required
                  value={formState.ruleId}
                  onChange={(e) => setFormState((s) => ({ ...s, ruleId: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">HS Code</label>
                <input
                  required
                  value={formState.hsCode}
                  onChange={(e) => setFormState((s) => ({ ...s, hsCode: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Destination (ISO-2)</label>
                <input
                  required
                  maxLength={2}
                  value={formState.destinationCountry}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, destinationCountry: e.target.value }))
                  }
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Origin (* for MFN)
                </label>
                <input
                  required
                  value={formState.originCountry}
                  onChange={(e) => setFormState((s) => ({ ...s, originCountry: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Regime</label>
                <select
                  value={formState.regime}
                  onChange={(e) => setFormState((s) => ({ ...s, regime: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="STANDARD_IMPORT">STANDARD_IMPORT</option>
                  <option value="FTA_PREFERENTIAL">FTA_PREFERENTIAL</option>
                  <option value="FREE_ZONE">FREE_ZONE</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Valuation Basis</label>
                <select
                  value={formState.customsValuationBasis}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      customsValuationBasis: e.target.value as CustomsValuationBasis,
                    }))
                  }
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value={CustomsValuationBasis.CIF}>CIF</option>
                  <option value={CustomsValuationBasis.FOB}>FOB</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Duty Rate (e.g. 0.05)
                </label>
                <input
                  required
                  value={formState.adValoremDutyRate}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, adValoremDutyRate: e.target.value }))
                  }
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  VAT Rate (e.g. 0.05)
                </label>
                <input
                  required
                  value={formState.vatRate}
                  onChange={(e) => setFormState((s) => ({ ...s, vatRate: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Effective From</label>
                <input
                  type="date"
                  value={formState.effectiveFrom}
                  onChange={(e) => setFormState((s) => ({ ...s, effectiveFrom: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Effective To</label>
                <input
                  type="date"
                  value={formState.effectiveTo}
                  onChange={(e) => setFormState((s) => ({ ...s, effectiveTo: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Mandatory Review By</label>
                <input
                  type="date"
                  value={formState.reviewBy}
                  onChange={(e) => setFormState((s) => ({ ...s, reviewBy: e.target.value }))}
                  className="w-full font-mono px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Official Authority Source Citation
                </label>
                <input
                  required
                  value={formState.sourceName}
                  onChange={(e) => setFormState((s) => ({ ...s, sourceName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-2">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={formState.requiresCertificateOfOrigin}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      requiresCertificateOfOrigin: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 rounded border-slate-300 text-blue-700"
                />
                <span>Requires Verified Certificate of Origin (CoO) to apply</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors"
                >
                  Save Rule as DRAFT
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4">Rule ID</th>
                <th className="py-3 px-3">Dest / Origin</th>
                <th className="py-3 px-3">HS Code</th>
                <th className="py-3 px-3">Regime / CoO</th>
                <th className="py-3 px-3 text-right">Duty %</th>
                <th className="py-3 px-3 text-right">VAT %</th>
                <th className="py-3 px-3">Effective Window</th>
                <th className="py-3 px-3">Lifecycle & Status on {referenceDate}</th>
                <th className="py-3 px-3">Provenance</th>
                <th className="py-3 px-4 text-right">Governance Transition</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRules.map((r) => {
                const validity = getRuleValidity(r);
                const st = r.lifecycleStatus ?? RuleLifecycleStatus.ACTIVE;
                return (
                  <tr key={r.ruleId} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {r.ruleId}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {r.destinationCountry} ← {r.originCountry}
                    </td>
                    <td className="py-3 px-3 font-mono font-semibold text-slate-900">
                      {r.hsCode}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      <div>{r.regime}</div>
                      {r.requiresCertificateOfOrigin && (
                        <div className="text-[10px] text-blue-700 font-sans">
                          Requires Verified CoO
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                      {(Number(r.adValoremDutyRate) * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                      {(Number(r.vatRate) * 100).toFixed(2)}%
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {r.provenance.effectiveFrom} → {r.provenance.effectiveTo}
                      <div className="text-[10px] text-slate-400">
                        Review by {r.provenance.reviewBy || 'N/A'}
                      </div>
                    </td>
                    <td className={`py-3 px-3 whitespace-nowrap ${validity.cls}`}>
                      {validity.label}
                    </td>
                    <td className="py-3 px-3">
                      <ProvenanceText classification={r.provenance.classification} />
                      <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                        {r.provenance.sourceName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {st === RuleLifecycleStatus.DRAFT && (
                          <button
                            type="button"
                            onClick={() =>
                              handleLifecycleTransition(r, RuleLifecycleStatus.SUBMITTED)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100"
                          >
                            <span>Submit</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        {st === RuleLifecycleStatus.SUBMITTED && (
                          <button
                            type="button"
                            onClick={() =>
                              handleLifecycleTransition(r, RuleLifecycleStatus.REVIEWED)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100"
                          >
                            <span>Mark Reviewed</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        {st === RuleLifecycleStatus.REVIEWED && (
                          <button
                            type="button"
                            onClick={() =>
                              handleLifecycleTransition(r, RuleLifecycleStatus.ACTIVE)
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approve & Activate</span>
                          </button>
                        )}
                        {st !== RuleLifecycleStatus.REJECTED && (
                          <button
                            type="button"
                            onClick={() =>
                              handleLifecycleTransition(r, RuleLifecycleStatus.REJECTED)
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-red-700"
                            title="Reject Rule"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {st === RuleLifecycleStatus.REJECTED && (
                          <button
                            type="button"
                            onClick={() => handleLifecycleTransition(r, RuleLifecycleStatus.DRAFT)}
                            className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200"
                          >
                            Reopen as Draft
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Incoterms 2020 Responsibility Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-base font-semibold text-slate-900">
            Incoterms 2020 Double-Counting Prevention Matrix
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Defines contractual seller-included charge categories enforced by the calculation core
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-500 font-medium">
                <th className="py-3 px-4 whitespace-nowrap">Incoterm</th>
                <th className="py-3 px-3 whitespace-nowrap">Seller-Included Categories</th>
                <th className="py-3 px-3 whitespace-nowrap">Import Duties & VAT</th>
                <th className="py-3 px-4">Operational Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {Object.values(Incoterm2020).map((term) => {
                const spec = INCOTERM_2020_MATRIX[term];
                return (
                  <tr key={term} className="hover:bg-slate-50/60">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono font-semibold text-slate-900">{spec.incoterm}</span>
                      <span className="text-slate-500 ml-2">{spec.label}</span>
                    </td>
                    <td className="py-3 px-3 text-slate-700">
                      {spec.sellerIncludedCategories.length > 0
                        ? spec.sellerIncludedCategories
                            .map((c) => CHARGE_CATEGORY_LABELS[c])
                            .join(' · ')
                        : 'None — Buyer arranges from factory gate'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap font-medium">
                      {spec.buyerPaysImportDutyAndTaxes ? (
                        <span className="text-slate-800">Buyer Responsible</span>
                      ) : (
                        <span className="text-blue-700">Seller Responsible (DDP)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{spec.summary}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
