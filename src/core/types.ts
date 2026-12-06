export enum InputClassification {
  VERIFIED = 'VERIFIED',
  SOURCED_ESTIMATE = 'SOURCED_ESTIMATE',
  USER_ASSUMPTION = 'USER_ASSUMPTION',
  MISSING = 'MISSING',
}

export enum RuleLifecycleStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  REVIEWED = 'REVIEWED',
  APPROVED = 'APPROVED',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
  REJECTED = 'REJECTED',
}

export enum ImporterVatTreatment {
  UAE_VAT_REGISTERED_REVERSE_CHARGE = 'UAE_VAT_REGISTERED_REVERSE_CHARGE',
  UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE = 'UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE',
  NON_REGISTERED_NON_RECOVERABLE = 'NON_REGISTERED_NON_RECOVERABLE',
}

export const IMPORTER_VAT_TREATMENT_LABELS: Record<ImporterVatTreatment, string> = {
  [ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE]:
    'UAE VAT-Registered — Reverse Charge on FTA VAT Return (Excluded from Economic Cost & Border Cash)',
  [ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE]:
    'UAE VAT-Registered — Cash Paid at Border & Recoverable on Return (Excluded from Economic Cost, Included in Border Cash)',
  [ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE]:
    'Non-Registered / Non-Recoverable Entity (Capitalized in Both Economic Cost & Border Cash)',
};

export enum Incoterm2020 {
  EXW = 'EXW',
  FCA = 'FCA',
  FOB = 'FOB',
  CFR = 'CFR',
  CIF = 'CIF',
  CPT = 'CPT',
  CIP = 'CIP',
  DAP = 'DAP',
  DPU = 'DPU',
  DDP = 'DDP',
}

export enum TransportMode {
  SEA_FCL = 'SEA_FCL',
  SEA_LCL = 'SEA_LCL',
  AIR = 'AIR',
  ROAD = 'ROAD',
  RAIL = 'RAIL',
  MULTIMODAL = 'MULTIMODAL',
}

export enum ChargeCategory {
  ORIGIN_INLAND_FREIGHT = 'ORIGIN_INLAND_FREIGHT',
  ORIGIN_THC_HANDLING = 'ORIGIN_THC_HANDLING',
  EXPORT_CLEARANCE = 'EXPORT_CLEARANCE',
  MAIN_FREIGHT = 'MAIN_FREIGHT',
  MARINE_INSURANCE = 'MARINE_INSURANCE',
  DEST_THC_HANDLING = 'DEST_THC_HANDLING',
  IMPORT_BROKERAGE = 'IMPORT_BROKERAGE',
  DEST_INLAND_FREIGHT = 'DEST_INLAND_FREIGHT',
  OTHER_PRE_IMPORT = 'OTHER_PRE_IMPORT',
  OTHER_POST_IMPORT = 'OTHER_POST_IMPORT',
}

export enum ChargeTreatment {
  BUYER_PAYS_SEPARATELY = 'BUYER_PAYS_SEPARATELY',
  INCLUDED_IN_UNIT_PRICE = 'INCLUDED_IN_UNIT_PRICE',
  SELLER_ACCOUNT_NOT_BILLED = 'SELLER_ACCOUNT_NOT_BILLED',
}

export enum AllocationMethod {
  VALUE = 'VALUE',
  QUANTITY = 'QUANTITY',
  GROSS_WEIGHT = 'GROSS_WEIGHT',
  VOLUME = 'VOLUME',
  EQUAL_PER_LINE = 'EQUAL_PER_LINE',
  DIRECT_SKU = 'DIRECT_SKU',
}

export enum CustomsValuationBasis {
  CIF = 'CIF',
  FOB = 'FOB',
}

export enum CalculationStatus {
  VALID = 'VALID',
  WARNING_ASSUMPTIONS_USED = 'WARNING_ASSUMPTIONS_USED',
  BLOCKED_MISSING_OR_STALE_RULES = 'BLOCKED_MISSING_OR_STALE_RULES',
}

export const CURRENCY_DECIMALS: Record<string, number> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  AED: 2,
  SAR: 2,
  CNY: 2,
  INR: 2,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JPY: 0,
};

export interface ProvenanceMeta {
  classification: InputClassification;
  sourceName: string;
  sourceDate: string; // YYYY-MM-DD
  effectiveFrom?: string;
  effectiveTo?: string;
  reviewBy?: string;
  notes?: string;
  overrideReason?: string;
  reviewedBy?: string;
  approvedBy?: string;
}

export type FXRatePurpose = 'BOTH' | 'COMMERCIAL' | 'CUSTOMS';

export interface FXRateEntry {
  fromCurrency: string;
  toCurrency: string;
  rate: string; // Strict Decimal string
  ratePurpose?: FXRatePurpose;
  maxStalenessDays?: number;
  lifecycleStatus?: RuleLifecycleStatus;
  provenance: ProvenanceMeta;
}

export interface TariffRule {
  ruleId: string;
  destinationCountry: string;
  hsCode: string;
  originCountry: string; // "*" for MFN default, or ISO-2
  regime: string; // e.g., STANDARD_IMPORT, FTA_PREFERENTIAL, FREE_ZONE
  customsValuationBasis: CustomsValuationBasis;
  adValoremDutyRate: string; // e.g. "0.05"
  specificDutyPerUnit: string;
  specificDutyCurrency: string;
  exciseRate: string;
  vatRate: string;
  merchandiseProcessingFeeRate: string;
  mpfMinAmount: string;
  mpfMaxAmount: string;
  lifecycleStatus?: RuleLifecycleStatus;
  requiresCertificateOfOrigin?: boolean;
  provenance: ProvenanceMeta;
}

export interface IncotermRuleSpec {
  incoterm: Incoterm2020;
  label: string;
  sellerIncludedCategories: ChargeCategory[];
  buyerPaysImportDutyAndTaxes: boolean;
  summary: string;
}

export const INCOTERM_2020_MATRIX: Record<Incoterm2020, IncotermRuleSpec> = {
  [Incoterm2020.EXW]: {
    incoterm: Incoterm2020.EXW,
    label: 'Ex Works',
    sellerIncludedCategories: [],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Buyer bears all transport, export clearance, freight, insurance, and import duties from seller premises.',
  },
  [Incoterm2020.FCA]: {
    incoterm: Incoterm2020.FCA,
    label: 'Free Carrier',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.EXPORT_CLEARANCE,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller delivers goods cleared for export to carrier at named place; buyer pays main carriage and import.',
  },
  [Incoterm2020.FOB]: {
    incoterm: Incoterm2020.FOB,
    label: 'Free On Board',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller loads goods onto vessel at port of shipment; buyer arranges main ocean freight, insurance, and import.',
  },
  [Incoterm2020.CFR]: {
    incoterm: Incoterm2020.CFR,
    label: 'Cost and Freight',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller pays main freight to destination port; buyer covers marine insurance, destination THC, and import.',
  },
  [Incoterm2020.CIF]: {
    incoterm: Incoterm2020.CIF,
    label: 'Cost, Insurance and Freight',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
      ChargeCategory.MARINE_INSURANCE,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller pays main freight and minimum marine insurance to port; buyer pays destination THC, brokerage, and duties.',
  },
  [Incoterm2020.CPT]: {
    incoterm: Incoterm2020.CPT,
    label: 'Carriage Paid To',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Multimodal equivalent of CFR; seller pays carriage to named place, buyer covers insurance and import.',
  },
  [Incoterm2020.CIP]: {
    incoterm: Incoterm2020.CIP,
    label: 'Carriage and Insurance Paid To',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
      ChargeCategory.MARINE_INSURANCE,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Multimodal equivalent of CIF with higher Clause A insurance coverage; buyer handles import clearance and duties.',
  },
  [Incoterm2020.DAP]: {
    incoterm: Incoterm2020.DAP,
    label: 'Delivered at Place',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
      ChargeCategory.MARINE_INSURANCE,
      ChargeCategory.DEST_THC_HANDLING,
      ChargeCategory.DEST_INLAND_FREIGHT,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller delivers ready for unloading at destination; buyer handles import customs clearance, duties, and VAT.',
  },
  [Incoterm2020.DPU]: {
    incoterm: Incoterm2020.DPU,
    label: 'Delivered at Place Unloaded',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
      ChargeCategory.MARINE_INSURANCE,
      ChargeCategory.DEST_THC_HANDLING,
      ChargeCategory.DEST_INLAND_FREIGHT,
    ],
    buyerPaysImportDutyAndTaxes: true,
    summary:
      'Seller delivers and unloads at named place; buyer remains responsible for import brokerage, duties, and taxes.',
  },
  [Incoterm2020.DDP]: {
    incoterm: Incoterm2020.DDP,
    label: 'Delivered Duty Paid',
    sellerIncludedCategories: [
      ChargeCategory.ORIGIN_INLAND_FREIGHT,
      ChargeCategory.ORIGIN_THC_HANDLING,
      ChargeCategory.EXPORT_CLEARANCE,
      ChargeCategory.MAIN_FREIGHT,
      ChargeCategory.MARINE_INSURANCE,
      ChargeCategory.DEST_THC_HANDLING,
      ChargeCategory.IMPORT_BROKERAGE,
      ChargeCategory.DEST_INLAND_FREIGHT,
    ],
    buyerPaysImportDutyAndTaxes: false,
    summary:
      'Maximum seller obligation: seller pays all freight, clearance, import duties, and border taxes to buyer door.',
  },
};

export const CIF_CUSTOMS_ADDABLE_CATEGORIES = new Set<ChargeCategory>([
  ChargeCategory.ORIGIN_INLAND_FREIGHT,
  ChargeCategory.ORIGIN_THC_HANDLING,
  ChargeCategory.EXPORT_CLEARANCE,
  ChargeCategory.MAIN_FREIGHT,
  ChargeCategory.MARINE_INSURANCE,
  ChargeCategory.OTHER_PRE_IMPORT,
]);

export const FOB_CUSTOMS_ADDABLE_CATEGORIES = new Set<ChargeCategory>([
  ChargeCategory.ORIGIN_INLAND_FREIGHT,
  ChargeCategory.ORIGIN_THC_HANDLING,
  ChargeCategory.EXPORT_CLEARANCE,
]);

export const CHARGE_CATEGORY_LABELS: Record<ChargeCategory, string> = {
  [ChargeCategory.ORIGIN_INLAND_FREIGHT]: 'Origin Inland Freight',
  [ChargeCategory.ORIGIN_THC_HANDLING]: 'Origin THC & Handling',
  [ChargeCategory.EXPORT_CLEARANCE]: 'Export Clearance',
  [ChargeCategory.MAIN_FREIGHT]: 'Main Carriage Freight',
  [ChargeCategory.MARINE_INSURANCE]: 'Marine / Cargo Insurance',
  [ChargeCategory.DEST_THC_HANDLING]: 'Destination THC & DO',
  [ChargeCategory.IMPORT_BROKERAGE]: 'Import Customs Brokerage',
  [ChargeCategory.DEST_INLAND_FREIGHT]: 'Destination Inland Haulage',
  [ChargeCategory.OTHER_PRE_IMPORT]: 'Other Pre-Import Charge',
  [ChargeCategory.OTHER_POST_IMPORT]: 'Other Post-Import Charge',
};

export const ALLOCATION_METHOD_LABELS: Record<AllocationMethod, string> = {
  [AllocationMethod.VALUE]: 'FOB Value',
  [AllocationMethod.QUANTITY]: 'Unit Quantity',
  [AllocationMethod.GROSS_WEIGHT]: 'Gross Weight (kg)',
  [AllocationMethod.VOLUME]: 'Volume (CBM)',
  [AllocationMethod.EQUAL_PER_LINE]: 'Equal per Line',
  [AllocationMethod.DIRECT_SKU]: 'Direct SKU Assignment',
};

export const TREATMENT_LABELS: Record<ChargeTreatment, string> = {
  [ChargeTreatment.BUYER_PAYS_SEPARATELY]: 'Buyer Pays Separately',
  [ChargeTreatment.INCLUDED_IN_UNIT_PRICE]: 'Included in Unit Price',
  [ChargeTreatment.SELLER_ACCOUNT_NOT_BILLED]: 'Seller Account (Not Billed)',
};

export interface SKULineInput {
  lineId: string;
  skuCode: string;
  description: string;
  hsCode: string;
  hsCodeVerified: boolean;
  uom?: string;
  quantity: string; // Decimal string
  unitSupplierPrice: string; // Decimal string
  supplierCurrency: string;
  unitNetWeightKg?: string;
  unitGrossWeightKg: string;
  unitVolumeCbm: string;
  targetSellingPriceBase: string;
  skuOriginCountry?: string;
  hsClassificationEvidence?: string;
  certificateOfOriginVerified?: boolean;
  restrictedOrPermitRequired?: boolean;
  permitReference?: string;
  priceProvenance: ProvenanceMeta;
}

export interface ChargeLineInput {
  chargeId: string;
  name: string;
  category: ChargeCategory;
  amount: string; // Decimal string
  currency: string;
  treatment: ChargeTreatment;
  allocationMethod: AllocationMethod;
  targetSkuLineId?: string;
  contractualOverrideApproved?: boolean;
  provenance: ProvenanceMeta;
}

export interface RiskInputProfile {
  supplierOtifRate: string | null; // "0.00" to "1.00"
  routeCongestionIndex: string | null; // "0.00" to "1.00"
  leadTimeDaysExpected: number;
  leadTimeDaysP95: number;
  dailyHoldingOrStockoutCostBase: string;
  provenance: ProvenanceMeta;
}

export interface QuotationImportRecord {
  importId: string;
  fileName: string;
  importedAt: string;
  rawFileSha256: string;
  supplierName: string;
  quoteReference: string;
  quoteValidityDate: string;
  paymentTerms: string;
  moqNote: string;
  rowCount: number;
}

export interface ActualSettlementRecord {
  bayanDeclarationNumber: string;
  clearanceDate: string;
  actualMerchandiseBase: string;
  actualPreImportFreightInsuranceBase: string;
  actualPostImportPortHaulageBase: string;
  actualCustomsDutyBase: string;
  actualImportVatBase: string;
  actualLeadTimeDays: number;
  notes?: string;
}

export interface ScenarioInput {
  scenarioId: string;
  scenarioName: string;
  calculationDate: string; // YYYY-MM-DD
  baseCurrency: string;
  supplierId: string;
  supplierName: string;
  originCountry: string;
  destinationCountry: string;
  regime: string;
  incoterm: Incoterm2020;
  namedIncotermPlace?: string;
  transportMode: TransportMode;
  recoverableVat: boolean;
  importerVatTreatment?: ImporterVatTreatment;
  importerTrn?: string;
  isSyntheticDemoData?: boolean;
  quotationImportMeta?: QuotationImportRecord;
  actualSettlement?: ActualSettlementRecord;
  skuLines: SKULineInput[];
  chargeLines: ChargeLineInput[];
  fxRates: FXRateEntry[];
  riskProfile: RiskInputProfile;
  fixedOverheadAllocationBase: string;
}

export interface SKULineResult {
  lineId: string;
  skuCode: string;
  description: string;
  hsCode: string;
  uom: string;
  quantity: string;
  supplierMerchandiseTotalBase: string;
  allocatedChargesByCategoryBase: Record<string, string>;
  allocatedPreImportChargesBase: string;
  allocatedPostImportChargesBase: string;
  customsValueBase: string;
  customsDutyBase: string;
  exciseTaxBase: string;
  mpfFeeBase: string;
  importVatBase: string;
  recoverableVatBase: string;
  deferredReverseChargeVatBase: string;
  nonRecoverableVatBase: string;
  economicLandedCostTotalBase: string;
  cashOutlayTotalBase: string;
  landedUnitCostBase: string;
  targetSellingPriceBase: string;
  grossMarginPerUnitBase: string;
  grossMarginPct: string;
  markupPct: string;
  contributionMarginTotalBase: string;
  breakEvenUnits: string | null;
  appliedRuleId: string;
}

export interface RiskEvaluationResult {
  compositeRiskScore: string;
  riskBand: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  expectedDelayDays: number;
  expectedDelayPenaltyBase: string;
  riskAdjustedTotalLandedCostBase: string;
  warnings: string[];
  evidenceSummary: {
    source: string;
    sourceDate: string;
    classification: string;
    supplierOtifRate: string;
    routeCongestionIndex: string;
  };
}

export interface AuditLogEntry {
  event: string;
  chargeId?: string;
  name?: string;
  reason: string;
}

export interface ScenarioResult {
  scenarioId: string;
  scenarioName: string;
  engineVersion: string;
  deterministicHash: string;
  status: CalculationStatus;
  baseCurrency: string;
  incoterm: Incoterm2020;
  importerVatTreatment: ImporterVatTreatment;
  supplierName: string;
  originCountry: string;
  destinationCountry: string;
  totalMerchandiseBase: string;
  totalAllocatedChargesBase: string;
  totalCustomsValueBase: string;
  totalDutyBase: string;
  totalExciseBase: string;
  totalMpfBase: string;
  totalImportVatBase: string;
  totalRecoverableVatBase: string;
  totalDeferredReverseChargeVatBase: string;
  totalNonRecoverableVatBase: string;
  totalEconomicLandedCostBase: string;
  totalCashOutlayBase: string;
  totalExpectedRevenueBase: string;
  totalGrossMarginBase: string;
  portfolioGrossMarginPct: string;
  skuResults: SKULineResult[];
  riskResult: RiskEvaluationResult;
  validationErrors: string[];
  warnings: string[];
  provenanceSummary: Record<InputClassification, number>;
  auditLog: AuditLogEntry[];
}

export interface ComparisonRow {
  scenarioId: string;
  scenarioName: string;
  status: CalculationStatus;
  supplier: string;
  origin: string;
  incoterm: Incoterm2020;
  merchandiseBase: string;
  allocatedChargesBase: string;
  dutyAndExciseBase: string;
  recoverableVatBase: string;
  deferredReverseChargeVatBase: string;
  nonRecoverableVatBase: string;
  economicLandedCostBase: string;
  cashOutlayBase: string;
  grossMarginPct: string;
  riskBand: RiskEvaluationResult['riskBand'];
  delayPenaltyBase: string;
  riskAdjustedLandedCostBase: string;
  deltaVsLowestEconomicBase: string | null;
  assumptionCount: number;
  deterministicHash: string;
}

export interface ComparisonSummary {
  recommendedLowestLandedCostScenario: string | null;
  recommendedLowestRiskAdjustedScenario: string | null;
  tradeOffNarrative: string[];
  scenarios: ComparisonRow[];
  detailedResults: ScenarioResult[];
}

export interface SensitivitySkuUnitDelta {
  skuCode: string;
  baselineUnitCost: string;
  shockedUnitCost: string;
  deltaUnitCost: string;
}

export interface SensitivityRow {
  id: string;
  parameter: string;
  blocked: boolean;
  blockReason?: string;
  newEconomicLandedCost: string;
  landedCostImpact: string;
  newGrossMargin: string;
  marginImpact: string;
  marginNote?: string;
  flipsPreferredScenario?: boolean;
  newPreferredScenarioId?: string;
  skuUnitCostDeltas: SensitivitySkuUnitDelta[];
}

export interface SensitivityParams {
  fxShockPct: string; // e.g. "0.10" for +10%
  freightShockPct: string; // e.g. "0.25" for +25%
  quantityShockPct: string; // e.g. "-0.20" for -20%
  delayExtraDays: number; // e.g. 7
  priceShockPct: string; // e.g. "-0.05" for -5%
}

export interface VarianceLineComparison {
  categoryLabel: string;
  estimatedBase: string;
  actualBase: string;
  varianceBase: string;
  variancePct: string;
  favorable: boolean;
}

export interface VarianceReconciliationReport {
  scenarioId: string;
  bayanDeclarationNumber: string;
  clearanceDate: string;
  baseCurrency: string;
  lines: VarianceLineComparison[];
  estimatedEconomicLandedBase: string;
  actualEconomicLandedBase: string;
  totalEconomicVarianceBase: string;
  totalEconomicVariancePct: string;
  estimatedLeadTimeDays: number;
  actualLeadTimeDays: number;
  leadTimeVarianceDays: number;
}

export interface CustomsTariffDataProvider {
  providerId: string;
  providerName: string;
  isOnlineFeedAvailable(): boolean;
  fetchRulesWithOfflineFallback(localApprovedPack: TariffRule[]): {
    rules: TariffRule[];
    usedOfflineSnapshot: boolean;
    fallbackReason?: string;
  };
}
