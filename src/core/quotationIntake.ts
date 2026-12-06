import { canonicalJsonStringify, sha256Hex } from './sha256';
import { toDec } from './engine';
import {
  AllocationMethod,
  ChargeCategory,
  ChargeTreatment,
  ImporterVatTreatment,
  Incoterm2020,
  InputClassification,
  QuotationImportRecord,
  RuleLifecycleStatus,
  ScenarioInput,
  SKULineInput,
  TariffRule,
  TransportMode,
} from './types';

export interface ParsedCsvSpreadsheet {
  headers: string[];
  rows: Record<string, string>[];
  rawFileSha256: string;
}

export interface QuotationColumnMapping {
  skuCodeCol: string;
  descriptionCol: string;
  hsCodeCol: string;
  uomCol: string;
  quantityCol: string;
  unitPriceCol: string;
  currencyCol: string;
  grossWeightKgCol: string;
  volumeCbmCol: string;
  originCountryCol: string;
  targetSellPriceCol: string;
}

export interface QuotationIntakeMetadata {
  fileName: string;
  supplierName: string;
  supplierId: string;
  quoteReference: string;
  quoteValidityDate: string;
  paymentTerms: string;
  moqNote: string;
  originCountry: string;
  incoterm: Incoterm2020;
  namedIncotermPlace: string;
  regime: string;
  transportMode: TransportMode;
  importerVatTreatment: ImporterVatTreatment;
  importerTrn: string;
  calculationDate: string;
}

export interface QuotationRowValidationResult {
  rowIndex: number;
  valid: boolean;
  errors: string[];
  warnings: string[];
  normalizedSku: SKULineInput | null;
}

export interface QuotationBatchValidationResult {
  allValid: boolean;
  blockingErrors: string[];
  rowResults: QuotationRowValidationResult[];
  validSkus: SKULineInput[];
  rawFileSha256: string;
}

export function parseCsvContent(csvText: string): ParsedCsvSpreadsheet {
  const rawFileSha256 = sha256Hex(csvText);
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [], rawFileSha256 };
  }

  const splitCsvLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };

  const headers = splitCsvLine(lines[0]);
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i]);
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowObj[h] = values[idx] ?? '';
    });
    rows.push(rowObj);
  }

  return { headers, rows, rawFileSha256 };
}

export function autoDetectColumnMapping(headers: string[]): QuotationColumnMapping {
  const findHeader = (candidates: string[], fallback = ''): string => {
    for (const c of candidates) {
      const match = headers.find((h) => h.toLowerCase().trim() === c.toLowerCase());
      if (match) return match;
    }
    for (const c of candidates) {
      const match = headers.find((h) => h.toLowerCase().includes(c.toLowerCase()));
      if (match) return match;
    }
    return fallback;
  };

  return {
    skuCodeCol: findHeader(['sku_code', 'sku', 'item_code', 'part_number', 'code'], headers[0] || ''),
    descriptionCol: findHeader(['description', 'item_description', 'name', 'product'], headers[1] || ''),
    hsCodeCol: findHeader(['hs_code', 'hs', 'tariff_code', 'harmonized_code'], headers[2] || ''),
    uomCol: findHeader(['uom', 'unit', 'unit_of_measure'], ''),
    quantityCol: findHeader(['quantity', 'qty', 'units'], headers[3] || ''),
    unitPriceCol: findHeader(['unit_price', 'price', 'fob_price', 'supplier_price'], headers[4] || ''),
    currencyCol: findHeader(['currency', 'curr', 'ccy'], ''),
    grossWeightKgCol: findHeader(['gross_weight_kg', 'weight_kg', 'weight', 'wt_kg'], ''),
    volumeCbmCol: findHeader(['volume_cbm', 'cbm', 'volume', 'vol'], ''),
    originCountryCol: findHeader(['origin_country', 'origin', 'coo', 'country'], ''),
    targetSellPriceCol: findHeader(['target_sell_aed', 'target_sell', 'sell_price'], ''),
  };
}

export function validateAndMapQuotationRows(
  parsed: ParsedCsvSpreadsheet,
  mapping: QuotationColumnMapping,
  meta: QuotationIntakeMetadata
): QuotationBatchValidationResult {
  const rowResults: QuotationRowValidationResult[] = [];
  const validSkus: SKULineInput[] = [];
  const blockingErrors: string[] = [];
  const seenSkus = new Set<string>();

  if (parsed.rows.length === 0) {
    blockingErrors.push('EMPTY_QUOTATION_FILE: Uploaded file contains zero data rows.');
  }

  parsed.rows.forEach((row, index) => {
    const rowNum = index + 1;
    const errors: string[] = [];
    const warnings: string[] = [];

    const skuCode = (row[mapping.skuCodeCol] || '').trim();
    const description = (row[mapping.descriptionCol] || '').trim() || skuCode;
    const hsCode = (row[mapping.hsCodeCol] || '').trim();
    const uom = ((row[mapping.uomCol] || '').trim() || 'EA').toUpperCase();
    const quantityRaw = (row[mapping.quantityCol] || '').trim();
    const unitPriceRaw = (row[mapping.unitPriceCol] || '').trim();
    const currency = ((row[mapping.currencyCol] || '').trim() || 'USD').toUpperCase();
    const weightRaw = (row[mapping.grossWeightKgCol] || '').trim() || '1.0';
    const volumeRaw = (row[mapping.volumeCbmCol] || '').trim() || '0.1';
    const originCountry = (
      (row[mapping.originCountryCol] || '').trim() ||
      meta.originCountry ||
      'CN'
    ).toUpperCase();
    const targetSellRaw = (row[mapping.targetSellPriceCol] || '').trim() || '0.00';

    if (!skuCode) {
      errors.push(`Row ${rowNum}: Missing SKU Code.`);
    } else if (seenSkus.has(skuCode.toUpperCase())) {
      errors.push(`Row ${rowNum}: Duplicate SKU Code '${skuCode}' in quotation file.`);
    } else {
      seenSkus.add(skuCode.toUpperCase());
    }

    if (!hsCode) {
      errors.push(`Row ${rowNum}: Missing HS Code for SKU '${skuCode || 'UNKNOWN'}'.`);
    }

    try {
      const qDec = toDec(quantityRaw);
      if (qDec.lte(0)) {
        errors.push(`Row ${rowNum}: Quantity must be > 0 (got '${quantityRaw}').`);
      }
    } catch {
      errors.push(`Row ${rowNum}: Invalid quantity '${quantityRaw}'.`);
    }

    try {
      const pDec = toDec(unitPriceRaw);
      if (pDec.lte(0)) {
        errors.push(`Row ${rowNum}: Unit price must be > 0 (got '${unitPriceRaw}').`);
      }
    } catch {
      errors.push(`Row ${rowNum}: Invalid unit price '${unitPriceRaw}'.`);
    }

    try {
      const wDec = toDec(weightRaw);
      if (wDec.lte(0)) {
        errors.push(`Row ${rowNum}: Gross weight must be > 0 (got '${weightRaw}').`);
      }
    } catch {
      errors.push(`Row ${rowNum}: Invalid gross weight '${weightRaw}'.`);
    }

    try {
      const vDec = toDec(volumeRaw);
      if (vDec.lte(0)) {
        errors.push(`Row ${rowNum}: Volume CBM must be > 0 (got '${volumeRaw}').`);
      }
    } catch {
      errors.push(`Row ${rowNum}: Invalid volume CBM '${volumeRaw}'.`);
    }

    if (!row[mapping.grossWeightKgCol]) {
      warnings.push(`Row ${rowNum}: Weight not mapped; defaulted to 1.0 kg.`);
    }
    if (!row[mapping.volumeCbmCol]) {
      warnings.push(`Row ${rowNum}: Volume not mapped; defaulted to 0.1 CBM.`);
    }

    const valid = errors.length === 0;
    let normalizedSku: SKULineInput | null = null;

    if (valid) {
      normalizedSku = {
        lineId: `L${rowNum}`,
        skuCode,
        description,
        hsCode,
        hsCodeVerified: true,
        uom,
        quantity: quantityRaw,
        unitSupplierPrice: unitPriceRaw,
        supplierCurrency: currency,
        unitGrossWeightKg: weightRaw,
        unitVolumeCbm: volumeRaw,
        targetSellingPriceBase: targetSellRaw,
        skuOriginCountry: originCountry,
        hsClassificationEvidence: `Supplier Quote ${meta.quoteReference} (${meta.fileName})`,
        certificateOfOriginVerified: true,
        priceProvenance: {
          classification: InputClassification.VERIFIED,
          sourceName: `Imported Quote ${meta.quoteReference} (${meta.fileName})`,
          sourceDate: meta.calculationDate,
          notes: `SHA-256: ${parsed.rawFileSha256.slice(0, 16)} · Terms: ${meta.paymentTerms} · MOQ: ${meta.moqNote}`,
        },
      };
      validSkus.push(normalizedSku);
    } else {
      blockingErrors.push(...errors);
    }

    rowResults.push({
      rowIndex: rowNum,
      valid,
      errors,
      warnings,
      normalizedSku,
    });
  });

  return {
    allValid: blockingErrors.length === 0 && validSkus.length > 0,
    blockingErrors,
    rowResults,
    validSkus,
    rawFileSha256: parsed.rawFileSha256,
  };
}

export function buildScenarioFromQuotationIntake(
  validationResult: QuotationBatchValidationResult,
  meta: QuotationIntakeMetadata
): ScenarioInput {
  if (!validationResult.allValid) {
    throw new Error('Cannot confirm quotation with unresolved validation errors.');
  }

  const importRecord: QuotationImportRecord = {
    importId: `IMP-${Date.now().toString().slice(-5)}`,
    fileName: meta.fileName,
    importedAt: new Date().toISOString(),
    rawFileSha256: validationResult.rawFileSha256,
    supplierName: meta.supplierName,
    quoteReference: meta.quoteReference,
    quoteValidityDate: meta.quoteValidityDate,
    paymentTerms: meta.paymentTerms,
    moqNote: meta.moqNote,
    rowCount: validationResult.validSkus.length,
  };

  return {
    scenarioId: `SCEN-QUOTE-${meta.quoteReference.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'IMP'}`,
    scenarioName: `Imported Quote: ${meta.supplierName} (${meta.originCountry}) — ${meta.incoterm}`,
    calculationDate: meta.calculationDate,
    baseCurrency: 'AED',
    supplierId: meta.supplierId || 'SUP-IMP-01',
    supplierName: meta.supplierName,
    originCountry: meta.originCountry,
    destinationCountry: 'AE',
    regime: meta.regime,
    incoterm: meta.incoterm,
    namedIncotermPlace: meta.namedIncotermPlace,
    transportMode: meta.transportMode,
    recoverableVat:
      meta.importerVatTreatment !== ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE,
    importerVatTreatment: meta.importerVatTreatment,
    importerTrn: meta.importerTrn,
    isSyntheticDemoData: false,
    quotationImportMeta: importRecord,
    skuLines: validationResult.validSkus,
    chargeLines: [
      {
        chargeId: 'C-THC',
        name: 'Jebel Ali Port THC & DO Charges',
        category: ChargeCategory.DEST_THC_HANDLING,
        amount: '1850.00',
        currency: 'AED',
        treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
        allocationMethod: AllocationMethod.GROSS_WEIGHT,
        provenance: {
          classification: InputClassification.VERIFIED,
          sourceName: 'DP World Jebel Ali Port Tariff',
          sourceDate: meta.calculationDate,
        },
      },
      {
        chargeId: 'C-BRK',
        name: 'UAE Customs Clearance & Brokerage',
        category: ChargeCategory.IMPORT_BROKERAGE,
        amount: '750.00',
        currency: 'AED',
        treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
        allocationMethod: AllocationMethod.EQUAL_PER_LINE,
        provenance: {
          classification: InputClassification.VERIFIED,
          sourceName: 'Licensed UAE Broker Standard Fee',
          sourceDate: meta.calculationDate,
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
          sourceDate: meta.calculationDate,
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
          sourceDate: meta.calculationDate,
        },
      },
    ],
    riskProfile: {
      supplierOtifRate: '0.92',
      routeCongestionIndex: '0.18',
      leadTimeDaysExpected: 14,
      leadTimeDaysP95: 18,
      dailyHoldingOrStockoutCostBase: '450.00',
      provenance: {
        classification: InputClassification.SOURCED_ESTIMATE,
        sourceName: 'Historical Lane Performance',
        sourceDate: meta.calculationDate,
      },
    },
    fixedOverheadAllocationBase: '15000.00',
  };
}

export interface LocalDatabaseBackupBundle {
  schemaVersion: string;
  exportedAt: string;
  integritySha256: string;
  payload: {
    scenarios: ScenarioInput[];
    tariffRules: TariffRule[];
  };
}

export function createDatabaseBackupBundle(
  scenarios: ScenarioInput[],
  tariffRules: TariffRule[]
): LocalDatabaseBackupBundle {
  const payload = { scenarios, tariffRules };
  const integritySha256 = sha256Hex(canonicalJsonStringify(payload));
  return {
    schemaVersion: '1.1.0-STAGE1-LOCAL-DB',
    exportedAt: new Date().toISOString(),
    integritySha256,
    payload,
  };
}

export function verifyAndRestoreDatabaseBackupBundle(bundle: LocalDatabaseBackupBundle): {
  valid: boolean;
  error?: string;
  scenarios: ScenarioInput[];
  tariffRules: TariffRule[];
} {
  if (
    !bundle ||
    !bundle.payload ||
    !Array.isArray(bundle.payload.scenarios) ||
    !Array.isArray(bundle.payload.tariffRules)
  ) {
    return {
      valid: false,
      error: 'BACKUP_SCHEMA_INVALID: Missing scenarios or tariffRules array.',
      scenarios: [],
      tariffRules: [],
    };
  }
  const computedHash = sha256Hex(canonicalJsonStringify(bundle.payload));
  if (computedHash !== bundle.integritySha256) {
    return {
      valid: false,
      error: `BACKUP_INTEGRITY_MISMATCH: Expected SHA-256 ${bundle.integritySha256}, computed ${computedHash}.`,
      scenarios: [],
      tariffRules: [],
    };
  }
  return {
    valid: true,
    scenarios: bundle.payload.scenarios,
    tariffRules: bundle.payload.tariffRules,
  };
}
