import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { SAMPLE_SUPPLIER_QUOTATION_CSV } from '../core/defaultData';
import {
  autoDetectColumnMapping,
  buildScenarioFromQuotationIntake,
  parseCsvContent,
  QuotationColumnMapping,
  QuotationIntakeMetadata,
  validateAndMapQuotationRows,
} from '../core/quotationIntake';
import {
  IMPORTER_VAT_TREATMENT_LABELS,
  ImporterVatTreatment,
  INCOTERM_2020_MATRIX,
  Incoterm2020,
  ScenarioInput,
  TransportMode,
} from '../core/types';

interface QuotationIntakeViewProps {
  onConfirmImportedScenario: (scenario: ScenarioInput) => void;
}

type IntakeStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS: { step: IntakeStep; title: string; subtitle: string }[] = [
  { step: 1, title: '1. Import File', subtitle: 'CSV / Spreadsheet Upload & SHA-256 Hash' },
  { step: 2, title: '2. Map Columns', subtitle: 'Canonical SKU & Currency Mapping' },
  { step: 3, title: '3. Validate Rows', subtitle: 'Duplicate, Missing & Decimal Gate' },
  { step: 4, title: '4. Commercial Terms', subtitle: 'Incoterms, UAE VAT Mode & Origin' },
  { step: 5, title: '5. Confirm & Calculate', subtitle: 'Commit Provenance & Evaluate' },
];

export function QuotationIntakeView({ onConfirmImportedScenario }: QuotationIntakeViewProps) {
  const [step, setStep] = useState<IntakeStep>(1);
  const [csvText, setCsvText] = useState<string>(SAMPLE_SUPPLIER_QUOTATION_CSV);

  const parsed = useMemo(() => parseCsvContent(csvText), [csvText]);

  const [mapping, setMapping] = useState<QuotationColumnMapping>(() =>
    autoDetectColumnMapping(parseCsvContent(SAMPLE_SUPPLIER_QUOTATION_CSV).headers)
  );

  const [meta, setMeta] = useState<QuotationIntakeMetadata>({
    fileName: 'bharat_flow_q1_2026_quote.csv',
    supplierName: 'Bharat Flow Systems Ltd. (Mumbai)',
    supplierId: 'SUP-IN-009',
    quoteReference: 'QT-BFS-2026-118',
    quoteValidityDate: '2026-06-30',
    paymentTerms: '30% Advance / 70% Against BL Copy',
    moqNote: 'Min 1x20ft FCL Combined Shipment',
    originCountry: 'IN',
    incoterm: Incoterm2020.CIF,
    namedIncotermPlace: 'Jebel Ali Port, Dubai',
    regime: 'FTA_PREFERENTIAL',
    transportMode: TransportMode.SEA_FCL,
    importerVatTreatment: ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE,
    importerTrn: '100293847500003',
    calculationDate: '2026-03-10',
  });

  const validation = useMemo(
    () => validateAndMapQuotationRows(parsed, mapping, meta),
    [parsed, mapping, meta]
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setCsvText(content);
      const nextParsed = parseCsvContent(content);
      setMapping(autoDetectColumnMapping(nextParsed.headers));
      setMeta((prev) => ({ ...prev, fileName: file.name }));
      setStep(2);
    };
    reader.readAsText(file);
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_SUPPLIER_QUOTATION_CSV], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'supplier-quotation-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadSample = () => {
    setCsvText(SAMPLE_SUPPLIER_QUOTATION_CSV);
    const nextParsed = parseCsvContent(SAMPLE_SUPPLIER_QUOTATION_CSV);
    setMapping(autoDetectColumnMapping(nextParsed.headers));
    setMeta((prev) => ({ ...prev, fileName: 'bharat_flow_q1_2026_quote.csv' }));
  };

  const handleConfirmAndCalculate = () => {
    if (!validation.allValid) return;
    const scenario = buildScenarioFromQuotationIntake(validation, meta);
    onConfirmImportedScenario(scenario);
  };

  return (
    <div className="space-y-6">
      {/* 6-Step Pipeline Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Supplier Quotation Intake Pipeline (Import → Map → Validate → Review → Confirm → Calculate)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Structured CSV/spreadsheet ingestion with deterministic column mapping, unit/currency
              normalization, duplicate SKU blocking, and raw file SHA-256 provenance retention.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV Template</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSample}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Reset Sample Quote</span>
            </button>
          </div>
        </div>

        {/* Step Indicator Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-5">
          {STEP_LABELS.map((item) => {
            const isCurrent = step === item.step;
            const isComplete = step > item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setStep(item.step)}
                className={`text-left p-3 rounded-md border transition-colors ${
                  isCurrent
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : isComplete
                    ? 'border-emerald-200 bg-emerald-50/60 text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-semibold">{item.title}</div>
                <div
                  className={`text-[11px] mt-0.5 truncate ${
                    isCurrent ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {item.subtitle}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1: IMPORT FILE */}
      {step === 1 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Step 1: Upload Supplier Quotation CSV or Paste Raw Spreadsheet Data
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                The raw file content is hashed immediately with SHA-256 and attached to the
                resulting scenario audit record.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload .CSV Quotation File</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-md text-xs">
            <div>
              <span className="text-slate-500">Source File Name:</span>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">{meta.fileName}</div>
            </div>
            <div>
              <span className="text-slate-500">Detected Columns / Rows:</span>
              <div className="font-mono font-semibold text-slate-900 mt-0.5">
                {parsed.headers.length} columns · {parsed.rows.length} SKU rows
              </div>
            </div>
            <div>
              <span className="text-slate-500">Raw File SHA-256 Provenance Fingerprint:</span>
              <div className="font-mono text-[11px] text-slate-800 mt-0.5 break-all">
                {parsed.rawFileSha256}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Raw Quotation CSV Content (Editable for Live Validation Testing)
            </label>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                const nextP = parseCsvContent(e.target.value);
                setMapping(autoDetectColumnMapping(nextP.headers));
              }}
              className="w-full font-mono text-xs p-3 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              <span>Proceed to Column Mapping</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: MAP COLUMNS */}
      {step === 2 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Step 2: Map Supplier Spreadsheet Columns to Canonical SKU Schema
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Map each quotation header to the canonical domain model fields before running
              numeric and compliance validation.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            {(
              [
                ['skuCodeCol', 'SKU Code (Required)'],
                ['descriptionCol', 'SKU Description'],
                ['hsCodeCol', 'HS Tariff Code (Required)'],
                ['uomCol', 'Unit of Measure (UOM)'],
                ['quantityCol', 'Quantity (Required)'],
                ['unitPriceCol', 'Unit Supplier Price (Required)'],
                ['currencyCol', 'Quote Currency'],
                ['grossWeightKgCol', 'Unit Gross Weight (kg)'],
                ['volumeCbmCol', 'Unit Volume (CBM)'],
                ['originCountryCol', 'Country of Origin (ISO-2)'],
                ['targetSellPriceCol', 'Target Selling Price (AED)'],
              ] as const
            ).map(([fieldKey, label]) => (
              <div key={fieldKey}>
                <label className="block font-medium text-slate-700 mb-1">{label}</label>
                <select
                  value={mapping[fieldKey]}
                  onChange={(e) =>
                    setMapping((prev) => ({ ...prev, [fieldKey]: e.target.value }))
                  }
                  className="w-full font-mono px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="">-- Unmapped / Use Default --</option>
                  {parsed.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Back to File Upload
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              <span>Run Row Validation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: VALIDATE ROWS */}
      {step === 3 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Step 3: Row-Level Validation & Normalization Gate
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifies strict Decimal parsing, positive quantities/prices, non-empty HS codes,
                and zero duplicate SKU codes.
              </p>
            </div>
            <div className="text-xs font-mono">
              {validation.allValid ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>All {validation.validSkus.length} SKU rows passed validation</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-red-700 font-semibold">
                  <ShieldAlert className="w-4 h-4" />
                  <span>{validation.blockingErrors.length} blocking validation error(s)</span>
                </span>
              )}
            </div>
          </div>

          {validation.blockingErrors.length > 0 && (
            <div className="bg-red-50 border border-red-200 rounded-md p-4">
              <div className="text-xs font-semibold text-red-800">
                Blocking Quotation Validation Issues:
              </div>
              <ul className="mt-1.5 space-y-1 text-xs font-mono text-red-700">
                {validation.blockingErrors.map((err, i) => (
                  <li key={i}>• {err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
                  <th className="py-2.5 px-3">Row</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">SKU Code</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">HS Code</th>
                  <th className="py-2.5 px-3">UOM</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit Price</th>
                  <th className="py-2.5 px-3">Curr</th>
                  <th className="py-2.5 px-3 text-right">Wt (kg)</th>
                  <th className="py-2.5 px-3 text-right">Vol (CBM)</th>
                  <th className="py-2.5 px-3">Validation Findings</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {validation.rowResults.map((r) => (
                  <tr key={r.rowIndex}>
                    <td className="py-2.5 px-3 font-mono text-slate-500">#{r.rowIndex}</td>
                    <td className="py-2.5 px-3">
                      {r.valid ? (
                        <span className="text-emerald-700 font-medium">Valid</span>
                      ) : (
                        <span className="text-red-700 font-semibold">Blocked</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                      {r.normalizedSku?.skuCode || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      {r.normalizedSku?.description || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-800">
                      {r.normalizedSku?.hsCode || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {r.normalizedSku?.uom || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.normalizedSku?.quantity || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.normalizedSku?.unitSupplierPrice || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono">
                      {r.normalizedSku?.supplierCurrency || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.normalizedSku?.unitGrossWeightKg || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {r.normalizedSku?.unitVolumeCbm || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {r.errors.length > 0 ? (
                        <span className="text-red-700 font-mono">{r.errors.join('; ')}</span>
                      ) : r.warnings.length > 0 ? (
                        <span className="text-amber-700">{r.warnings.join('; ')}</span>
                      ) : (
                        <span className="text-emerald-700">Normalized cleanly</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Back to Column Mapping
            </button>
            <button
              type="button"
              disabled={!validation.allValid}
              onClick={() => setStep(4)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-40"
            >
              <span>Configure Commercial & UAE Customs Terms</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: COMMERCIAL & UAE CUSTOMS TERMS */}
      {step === 4 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Step 4: Commercial Quotation Header, Incoterms 2020 & UAE Importer VAT Mode
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Attach supplier quote reference, validity date, MOQ, payment terms, Incoterm named
              place, and UAE FTA import VAT treatment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Supplier Name</label>
              <input
                type="text"
                value={meta.supplierName}
                onChange={(e) => setMeta((p) => ({ ...p, supplierName: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Supplier Quote Reference
              </label>
              <input
                type="text"
                value={meta.quoteReference}
                onChange={(e) => setMeta((p) => ({ ...p, quoteReference: e.target.value }))}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Quote Validity Date</label>
              <input
                type="date"
                value={meta.quoteValidityDate}
                onChange={(e) => setMeta((p) => ({ ...p, quoteValidityDate: e.target.value }))}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Terms</label>
              <input
                type="text"
                value={meta.paymentTerms}
                onChange={(e) => setMeta((p) => ({ ...p, paymentTerms: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                MOQ / Packaging Constraint
              </label>
              <input
                type="text"
                value={meta.moqNote}
                onChange={(e) => setMeta((p) => ({ ...p, moqNote: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Default Origin Country (ISO-2)
              </label>
              <input
                type="text"
                maxLength={2}
                value={meta.originCountry}
                onChange={(e) =>
                  setMeta((p) => ({ ...p, originCountry: e.target.value.toUpperCase() }))
                }
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Incoterm 2020</label>
              <select
                value={meta.incoterm}
                onChange={(e) =>
                  setMeta((p) => ({ ...p, incoterm: e.target.value as Incoterm2020 }))
                }
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {Object.values(Incoterm2020).map((term) => (
                  <option key={term} value={term}>
                    {term} — {INCOTERM_2020_MATRIX[term].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Named Port / Place of Delivery
              </label>
              <input
                type="text"
                value={meta.namedIncotermPlace}
                onChange={(e) => setMeta((p) => ({ ...p, namedIncotermPlace: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                UAE Customs Tariff Regime
              </label>
              <select
                value={meta.regime}
                onChange={(e) => setMeta((p) => ({ ...p, regime: e.target.value }))}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="STANDARD_IMPORT">STANDARD_IMPORT (UAE 5% MFN)</option>
                <option value="FTA_PREFERENTIAL">FTA_PREFERENTIAL (UAE-India CEPA 0%)</option>
                <option value="FREE_ZONE">FREE_ZONE (JAFZA Duty/VAT Suspended)</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">
                UAE Importer VAT Accounting Treatment
              </label>
              <select
                value={meta.importerVatTreatment}
                onChange={(e) =>
                  setMeta((p) => ({
                    ...p,
                    importerVatTreatment: e.target.value as ImporterVatTreatment,
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                {Object.values(ImporterVatTreatment).map((t) => (
                  <option key={t} value={t}>
                    {IMPORTER_VAT_TREATMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                UAE Importer TRN (15-Digit FTA Tax Reg. No.)
              </label>
              <input
                type="text"
                value={meta.importerTrn}
                onChange={(e) => setMeta((p) => ({ ...p, importerTrn: e.target.value }))}
                className="w-full font-mono px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Back to Row Validation
            </button>
            <button
              type="button"
              onClick={() => setStep(5)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800"
            >
              <span>Review & Confirm Quotation</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5: CONFIRM & CALCULATE */}
      {step === 5 && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Step 5: Final Provenance Review & Scenario Confirmation
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Confirming creates a persistent, non-synthetic procurement scenario linked to the
              original quotation SHA-256 fingerprint and opens it in the Scenario Workbench.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-md text-xs space-y-2">
            <div>
              <div className="text-slate-500">Supplier & Quotation Reference</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {meta.supplierName} · Ref: {meta.quoteReference} (Valid until{' '}
                {meta.quoteValidityDate})
              </div>
              <div className="text-slate-600 mt-1">
                Incoterm: {meta.incoterm} ({meta.namedIncotermPlace}) · Regime: {meta.regime}
              </div>
              <div className="text-slate-600 mt-0.5">
                Terms: {meta.paymentTerms} · MOQ: {meta.moqNote}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Retained Source File Provenance</div>
              <div className="font-mono text-slate-900 mt-0.5">
                File: {meta.fileName} ({validation.validSkus.length} verified SKU lines)
              </div>
              <div className="font-mono text-[11px] text-slate-600 mt-1 break-all">
                Raw File SHA-256: {validation.rawFileSha256}
              </div>
              <div className="text-emerald-700 font-medium mt-1">
                Data Classification: User-Imported Supplier Quotation (Non-Synthetic)
              </div>
            </div>
          </div>

          {!validation.allValid && (
            <div className="bg-amber-50 border border-amber-200 rounded-md p-4 text-xs text-amber-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Please resolve all row validation errors in Step 3 before confirming the scenario.
              </span>
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setStep(4)}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Back to Commercial Terms
            </button>
            <button
              type="button"
              disabled={!validation.allValid}
              onClick={handleConfirmAndCalculate}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-40"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm Quotation & Calculate Landed Cost</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
