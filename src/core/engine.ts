import Decimal from 'decimal.js';
import {
  ActualSettlementRecord,
  AllocationMethod,
  AuditLogEntry,
  CalculationStatus,
  ChargeCategory,
  ChargeTreatment,
  CIF_CUSTOMS_ADDABLE_CATEGORIES,
  ComparisonRow,
  ComparisonSummary,
  CURRENCY_DECIMALS,
  CustomsTariffDataProvider,
  CustomsValuationBasis,
  FOB_CUSTOMS_ADDABLE_CATEGORIES,
  FXRateEntry,
  FXRatePurpose,
  ImporterVatTreatment,
  INCOTERM_2020_MATRIX,
  InputClassification,
  ProvenanceMeta,
  RiskEvaluationResult,
  RuleLifecycleStatus,
  ScenarioInput,
  ScenarioResult,
  SensitivityParams,
  SensitivityRow,
  SensitivitySkuUnitDelta,
  SKULineInput,
  SKULineResult,
  TariffRule,
  VarianceLineComparison,
  VarianceReconciliationReport,
} from './types';
import { canonicalJsonStringify, sha256Hex } from './sha256';

Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export function toDec(val: unknown): Decimal {
  if (val instanceof Decimal) {
    return val;
  }
  if (typeof val === 'number') {
    if (!Number.isInteger(val)) {
      throw new TypeError(
        'Float inputs are prohibited in monetary engine. Pass string, integer, or Decimal.'
      );
    }
    return new Decimal(val);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') {
      throw new TypeError('Empty string cannot be converted to Decimal.');
    }
    return new Decimal(trimmed);
  }
  throw new TypeError(`Unsupported value type for Decimal conversion: ${typeof val}`);
}

export function getCurrencyDecimals(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

export function roundCurr(amount: Decimal, currency: string): Decimal {
  const dp = getCurrencyDecimals(currency);
  return amount.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);
}

export function fmtCurr(amount: Decimal, currency: string): string {
  const dp = getCurrencyDecimals(currency);
  return roundCurr(amount, currency).toFixed(dp);
}

export function roundUnit(amount: Decimal): Decimal {
  return amount.toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export function fmtUnit(amount: Decimal): string {
  return roundUnit(amount).toFixed(4);
}

export function formatDisplayMoney(value: string, currency?: string): string {
  const dp = currency ? getCurrencyDecimals(currency) : 2;
  let dec: Decimal;
  try {
    dec = new Decimal(value);
  } catch {
    return value;
  }
  const fixed = dec.toFixed(dp);
  const [intPart, fracPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fracPart !== undefined ? `${formattedInt}.${fracPart}` : formattedInt;
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const parsed = Date.parse(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(parsed);
}

export function daysBetweenIsoDates(earlierDate: string, laterDate: string): number {
  const t1 = Date.parse(`${earlierDate}T00:00:00Z`);
  const t2 = Date.parse(`${laterDate}T00:00:00Z`);
  return Math.round((t2 - t1) / 86400000);
}

export class TariffRuleRegistry {
  private readonly rules: TariffRule[];

  constructor(rules: TariffRule[]) {
    this.rules = [...rules];
  }

  getAllRules(): TariffRule[] {
    return [...this.rules];
  }

  findApplicableRule(
    destinationCountry: string,
    hsCode: string,
    originCountry: string,
    regime: string,
    calculationDate: string
  ): { rule: TariffRule | null; errors: string[] } {
    const errors: string[] = [];
    const destUpper = destinationCountry.toUpperCase().trim();
    const origUpper = originCountry.toUpperCase().trim();
    const regimeUpper = regime.toUpperCase().trim();
    const hsTrim = hsCode.trim();

    const allMatching = this.rules.filter(
      (r) =>
        r.destinationCountry.toUpperCase() === destUpper &&
        r.hsCode.trim() === hsTrim &&
        r.regime.toUpperCase() === regimeUpper &&
        (r.originCountry.toUpperCase() === origUpper || r.originCountry === '*')
    );

    if (allMatching.length === 0) {
      errors.push(
        `MISSING_RULE: No tariff rule found for dest=${destUpper}, hs_code=${hsTrim}, origin=${origUpper}, regime=${regimeUpper}.`
      );
      return { rule: null, errors };
    }

    const activeCandidates = allMatching.filter((r) => {
      const st = r.lifecycleStatus ?? RuleLifecycleStatus.ACTIVE;
      return st === RuleLifecycleStatus.ACTIVE || st === RuleLifecycleStatus.APPROVED;
    });

    if (activeCandidates.length === 0) {
      const firstInactive = allMatching[0];
      errors.push(
        `INACTIVE_RULE_STATE: Matching rule ${firstInactive.ruleId} is in lifecycle status ${firstInactive.lifecycleStatus} and is not ACTIVE/APPROVED.`
      );
      return { rule: null, errors };
    }

    const specific = activeCandidates.filter((r) => r.originCountry.toUpperCase() === origUpper);
    const selected = specific.length > 0 ? specific[0] : activeCandidates[0];

    const prov = selected.provenance;
    if (prov.effectiveFrom && calculationDate < prov.effectiveFrom) {
      errors.push(
        `RULE_NOT_YET_EFFECTIVE: Rule ${selected.ruleId} effective_from ${prov.effectiveFrom} is after calculation_date ${calculationDate}.`
      );
      return { rule: null, errors };
    }

    if (prov.effectiveTo && calculationDate > prov.effectiveTo) {
      errors.push(
        `STALE_EXPIRED_RULE: Rule ${selected.ruleId} expired on ${prov.effectiveTo} (calculation_date=${calculationDate}).`
      );
      return { rule: null, errors };
    }

    if (prov.reviewBy && calculationDate > prov.reviewBy) {
      errors.push(
        `STALE_UNREVIEWED_RULE: Rule ${selected.ruleId} passed mandatory review date ${prov.reviewBy} (calculation_date=${calculationDate}).`
      );
      return { rule: null, errors };
    }

    if (prov.classification === InputClassification.MISSING) {
      errors.push(`MISSING_CLASSIFICATION: Rule ${selected.ruleId} is marked MISSING.`);
      return { rule: null, errors };
    }

    if (!prov.sourceName || prov.sourceName.trim() === '') {
      errors.push(`MISSING_RULE_EVIDENCE: Rule ${selected.ruleId} has no authority sourceName.`);
      return { rule: null, errors };
    }

    return { rule: selected, errors };
  }
}

export class LandedCostEngine {
  static readonly ENGINE_VERSION = '1.1.0-STAGE1-UAE';
  private readonly ruleRegistry: TariffRuleRegistry;

  constructor(ruleRegistry: TariffRuleRegistry) {
    this.ruleRegistry = ruleRegistry;
  }

  private convertCurrency(
    amount: Decimal,
    fromCurr: string,
    toCurr: string,
    purpose: 'COMMERCIAL' | 'CUSTOMS',
    fxMap: Map<string, FXRateEntry>,
    calculationDate: string,
    validationErrors: string[],
    checkedFxKeys: Set<string>
  ): Decimal {
    const fC = fromCurr.toUpperCase().trim();
    const tC = toCurr.toUpperCase().trim();
    if (fC === tC) {
      return amount;
    }

    const specificKey = `${fC}->${tC}:${purpose}`;
    const fallbackKey = `${fC}->${tC}:BOTH`;
    const entry = fxMap.get(specificKey) ?? fxMap.get(fallbackKey);

    if (!entry) {
      const errMsg = `MISSING_FX_RATE: No FX rate provided for ${fC} -> ${tC} (${purpose}).`;
      if (!validationErrors.includes(errMsg)) {
        validationErrors.push(errMsg);
      }
      return new Decimal(0);
    }

    const usedKey = fxMap.has(specificKey) ? specificKey : fallbackKey;
    if (!checkedFxKeys.has(usedKey)) {
      checkedFxKeys.add(usedKey);

      const st = entry.lifecycleStatus ?? RuleLifecycleStatus.ACTIVE;
      if (st !== RuleLifecycleStatus.ACTIVE && st !== RuleLifecycleStatus.APPROVED) {
        validationErrors.push(
          `INACTIVE_FX_STATE: FX rate ${fC} -> ${tC} (${entry.ratePurpose ?? 'BOTH'}) is in status ${st}.`
        );
      }

      if (isValidIsoDate(calculationDate) && isValidIsoDate(entry.provenance.sourceDate)) {
        const diffDays = daysBetweenIsoDates(entry.provenance.sourceDate, calculationDate);
        const maxStale = entry.maxStalenessDays ?? 90;
        if (diffDays < 0) {
          validationErrors.push(
            `FUTURE_DATED_FX_RATE: FX rate ${fC} -> ${tC} sourceDate ${entry.provenance.sourceDate} is after calculationDate ${calculationDate}.`
          );
        } else if (diffDays > maxStale) {
          validationErrors.push(
            `STALE_FX_RATE: FX rate ${fC} -> ${tC} from ${entry.provenance.sourceDate} is ${diffDays} days old on ${calculationDate} (max allowed ${maxStale} days).`
          );
        }
      }
    }

    let rateDec: Decimal;
    try {
      rateDec = toDec(entry.rate);
    } catch {
      const errMsg = `INVALID_FX_RATE: FX rate ${fC} -> ${tC} is malformed.`;
      if (!validationErrors.includes(errMsg)) {
        validationErrors.push(errMsg);
      }
      return new Decimal(0);
    }
    if (entry.provenance.classification === InputClassification.MISSING || rateDec.lte(0)) {
      const errMsg = `INVALID_FX_RATE: FX rate ${fC} -> ${tC} is missing or non-positive.`;
      if (!validationErrors.includes(errMsg)) {
        validationErrors.push(errMsg);
      }
      return new Decimal(0);
    }
    return amount.mul(rateDec);
  }

  private allocateChargePennyExact(
    totalChargeBase: Decimal,
    baseCurrency: string,
    method: AllocationMethod,
    skuLines: SKULineInput[],
    merchTotalsBase: Map<string, Decimal>,
    targetSkuLineId?: string
  ): Map<string, Decimal> {
    const roundedTotal = roundCurr(totalChargeBase, baseCurrency);
    const result = new Map<string, Decimal>();

    if (roundedTotal.eq(0) || skuLines.length === 0) {
      for (const line of skuLines) {
        result.set(line.lineId, new Decimal(0));
      }
      return result;
    }

    if (method === AllocationMethod.DIRECT_SKU) {
      if (!targetSkuLineId) {
        throw new Error('Direct SKU allocation requires targetSkuLineId.');
      }
      const matched = skuLines.find((l) => l.lineId === targetSkuLineId);
      if (!matched) {
        throw new Error(`Direct SKU targetSkuLineId '${targetSkuLineId}' not found in SKU lines.`);
      }
      for (const line of skuLines) {
        result.set(
          line.lineId,
          line.lineId === targetSkuLineId ? roundedTotal : new Decimal(0)
        );
      }
      return result;
    }

    const weights = new Map<string, Decimal>();
    let totalWeight = new Decimal(0);

    for (const line of skuLines) {
      let w: Decimal;
      const qty = toDec(line.quantity);
      if (method === AllocationMethod.VALUE) {
        w = merchTotalsBase.get(line.lineId) ?? new Decimal(0);
      } else if (method === AllocationMethod.QUANTITY) {
        w = qty;
      } else if (method === AllocationMethod.GROSS_WEIGHT) {
        w = qty.mul(toDec(line.unitGrossWeightKg));
      } else if (method === AllocationMethod.VOLUME) {
        w = qty.mul(toDec(line.unitVolumeCbm));
      } else if (method === AllocationMethod.EQUAL_PER_LINE) {
        w = new Decimal(1);
      } else {
        w = merchTotalsBase.get(line.lineId) ?? new Decimal(0);
      }
      weights.set(line.lineId, w);
      totalWeight = totalWeight.add(w);
    }

    if (totalWeight.lte(0)) {
      throw new Error(`Total allocation weight for method ${method} must be > 0.`);
    }

    let allocatedSum = new Decimal(0);
    for (const line of skuLines) {
      const w = weights.get(line.lineId) ?? new Decimal(0);
      const rawShare = roundedTotal.mul(w).div(totalWeight);
      const roundedShare = roundCurr(rawShare, baseCurrency);
      result.set(line.lineId, roundedShare);
      allocatedSum = allocatedSum.add(roundedShare);
    }

    const remainder = roundedTotal.sub(allocatedSum);
    if (!remainder.eq(0)) {
      let targetLine = skuLines[0];
      for (let i = 1; i < skuLines.length; i++) {
        const curr = skuLines[i];
        const currW = weights.get(curr.lineId) ?? new Decimal(0);
        const bestW = weights.get(targetLine.lineId) ?? new Decimal(0);
        if (currW.gt(bestW) || (currW.eq(bestW) && curr.lineId > targetLine.lineId)) {
          targetLine = curr;
        }
      }
      const existing = result.get(targetLine.lineId) ?? new Decimal(0);
      result.set(targetLine.lineId, roundCurr(existing.add(remainder), baseCurrency));
    }

    let finalSum = new Decimal(0);
    for (const v of result.values()) {
      finalSum = finalSum.add(v);
    }
    if (!finalSum.eq(roundedTotal)) {
      throw new Error(
        `Allocation reconciliation failure: ${finalSum.toString()} != ${roundedTotal.toString()}`
      );
    }
    return result;
  }

  evaluateScenario(scenario: ScenarioInput): ScenarioResult {
    const validationErrors: string[] = [];
    const warnings: string[] = [];
    const auditLog: AuditLogEntry[] = [];
    const provenanceCounts: Record<InputClassification, number> = {
      [InputClassification.VERIFIED]: 0,
      [InputClassification.SOURCED_ESTIMATE]: 0,
      [InputClassification.USER_ASSUMPTION]: 0,
      [InputClassification.MISSING]: 0,
    };

    if (!isValidIsoDate(scenario.calculationDate)) {
      validationErrors.push(
        `INVALID_CALCULATION_DATE: calculationDate '${scenario.calculationDate}' is not a valid YYYY-MM-DD date.`
      );
    }

    const recordProvenance = (itemLabel: string, prov: ProvenanceMeta) => {
      provenanceCounts[prov.classification] = (provenanceCounts[prov.classification] ?? 0) + 1;
      if (prov.classification === InputClassification.USER_ASSUMPTION) {
        warnings.push(
          `ASSUMPTION_USED: ${itemLabel} relies on user assumption (${prov.notes || prov.sourceName}).`
        );
      } else if (prov.classification === InputClassification.SOURCED_ESTIMATE) {
        warnings.push(
          `ESTIMATE_USED: ${itemLabel} uses sourced estimate from ${prov.sourceName}.`
        );
      } else if (prov.classification === InputClassification.MISSING) {
        validationErrors.push(`MISSING_INPUT: ${itemLabel} is marked as MISSING.`);
      }
    };

    // Resolve UAE Importer VAT treatment
    const vatTreatment: ImporterVatTreatment =
      scenario.importerVatTreatment ??
      (scenario.recoverableVat
        ? ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE
        : ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE);

    if (
      (vatTreatment === ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE ||
        vatTreatment === ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE) &&
      scenario.importerTrn !== undefined &&
      scenario.importerTrn.trim() === ''
    ) {
      validationErrors.push(
        'MISSING_IMPORTER_TRN: UAE VAT-registered treatment selected but importerTrn is empty.'
      );
    }

    // 1. Index FX rates by purpose (BOTH, COMMERCIAL, CUSTOMS)
    const fxMap = new Map<string, FXRateEntry>();
    const checkedFxKeys = new Set<string>();
    for (const fx of scenario.fxRates) {
      const purpose: FXRatePurpose = fx.ratePurpose ?? 'BOTH';
      const key = `${fx.fromCurrency.toUpperCase().trim()}->${fx.toCurrency.toUpperCase().trim()}:${purpose}`;
      fxMap.set(key, fx);
      recordProvenance(`FX:${fx.fromCurrency}->${fx.toCurrency}(${purpose})`, fx.provenance);
    }

    // 2. Validate SKU lines and compute base-currency merchandise totals (Commercial vs Customs FX)
    if (scenario.skuLines.length === 0) {
      validationErrors.push('EMPTY_SHIPMENT: Scenario must contain at least one SKU line.');
    }

    const seenLineIds = new Set<string>();
    const merchTotalsCommercialBase = new Map<string, Decimal>();
    const merchTotalsCustomsBase = new Map<string, Decimal>();

    for (const line of scenario.skuLines) {
      if (seenLineIds.has(line.lineId)) {
        validationErrors.push(`DUPLICATE_SKU_LINE_ID: Duplicate SKU lineId '${line.lineId}'.`);
      }
      seenLineIds.add(line.lineId);

      recordProvenance(`SKU_PRICE:${line.skuCode}`, line.priceProvenance);
      if (!line.hsCodeVerified) {
        validationErrors.push(
          `UNVERIFIED_HS_CODE: SKU ${line.skuCode} has unverified HS code '${line.hsCode}'.`
        );
      }
      if (
        line.restrictedOrPermitRequired &&
        (!line.permitReference || line.permitReference.trim() === '')
      ) {
        validationErrors.push(
          `MISSING_IMPORT_PERMIT: SKU ${line.skuCode} requires an import permit/NOC but permitReference is missing.`
        );
      }

      let qty = new Decimal(0);
      try {
        qty = toDec(line.quantity);
      } catch {
        validationErrors.push(`INVALID_QUANTITY: SKU ${line.skuCode} quantity is malformed.`);
      }
      if (qty.lte(0)) {
        validationErrors.push(`INVALID_QUANTITY: SKU ${line.skuCode} quantity must be > 0.`);
      }

      let unitPrice = new Decimal(0);
      try {
        unitPrice = toDec(line.unitSupplierPrice);
      } catch {
        validationErrors.push(`INVALID_UNIT_PRICE: SKU ${line.skuCode} unit price is malformed.`);
      }
      if (unitPrice.lte(0)) {
        validationErrors.push(`INVALID_UNIT_PRICE: SKU ${line.skuCode} unit price must be > 0.`);
      }

      const lineMerchOrig = qty.mul(unitPrice);
      const lineMerchCommercial = this.convertCurrency(
        lineMerchOrig,
        line.supplierCurrency,
        scenario.baseCurrency,
        'COMMERCIAL',
        fxMap,
        scenario.calculationDate,
        validationErrors,
        checkedFxKeys
      );
      const lineMerchCustoms = this.convertCurrency(
        lineMerchOrig,
        line.supplierCurrency,
        scenario.baseCurrency,
        'CUSTOMS',
        fxMap,
        scenario.calculationDate,
        validationErrors,
        checkedFxKeys
      );

      merchTotalsCommercialBase.set(
        line.lineId,
        roundCurr(lineMerchCommercial, scenario.baseCurrency)
      );
      merchTotalsCustomsBase.set(
        line.lineId,
        roundCurr(lineMerchCustoms, scenario.baseCurrency)
      );
    }

    // 3. Evaluate Incoterms 2020 & prevent double-counting on charge lines
    const incotermSpec = INCOTERM_2020_MATRIX[scenario.incoterm];
    const perLineCategoryAlloc = new Map<string, Map<ChargeCategory, Decimal>>();
    const perLinePreImport = new Map<string, Decimal>();
    const perLinePostImport = new Map<string, Decimal>();
    const perLineCustomsAddableCif = new Map<string, Decimal>();
    const perLineCustomsAddableFob = new Map<string, Decimal>();

    for (const line of scenario.skuLines) {
      perLineCategoryAlloc.set(line.lineId, new Map());
      perLinePreImport.set(line.lineId, new Decimal(0));
      perLinePostImport.set(line.lineId, new Decimal(0));
      perLineCustomsAddableCif.set(line.lineId, new Decimal(0));
      perLineCustomsAddableFob.set(line.lineId, new Decimal(0));
    }

    const seenChargeIds = new Set<string>();
    for (const charge of scenario.chargeLines) {
      if (seenChargeIds.has(charge.chargeId)) {
        validationErrors.push(`DUPLICATE_CHARGE_ID: Duplicate chargeId '${charge.chargeId}'.`);
      }
      seenChargeIds.add(charge.chargeId);

      recordProvenance(`CHARGE:${charge.name}`, charge.provenance);

      if (charge.treatment === ChargeTreatment.INCLUDED_IN_UNIT_PRICE) {
        auditLog.push({
          event: 'CHARGE_SKIPPED_ALREADY_IN_PRICE',
          chargeId: charge.chargeId,
          name: charge.name,
          reason: 'Marked as INCLUDED_IN_UNIT_PRICE; prevented double counting.',
        });
        continue;
      }

      if (charge.treatment === ChargeTreatment.SELLER_ACCOUNT_NOT_BILLED) {
        auditLog.push({
          event: 'CHARGE_SKIPPED_SELLER_ACCOUNT',
          chargeId: charge.chargeId,
          name: charge.name,
          reason: 'Seller pays under contract without rebilling buyer.',
        });
        continue;
      }

      if (incotermSpec.sellerIncludedCategories.includes(charge.category)) {
        if (
          charge.contractualOverrideApproved &&
          charge.provenance.overrideReason &&
          charge.provenance.overrideReason.trim().length > 0
        ) {
          auditLog.push({
            event: 'INCOTERM_CONTRACTUAL_OVERRIDE_APPROVED',
            chargeId: charge.chargeId,
            name: charge.name,
            reason: `Contractual exception under ${scenario.incoterm}: ${charge.provenance.overrideReason}`,
          });
          warnings.push(
            `INCOTERM_OVERRIDE_USED: Charge '${charge.name}' (${charge.category}) overridden under ${scenario.incoterm} (${charge.provenance.overrideReason}).`
          );
        } else {
          validationErrors.push(
            `INCOTERM_DOUBLE_COUNT_RISK: Charge '${charge.name}' (${charge.category}) is marked BUYER_PAYS_SEPARATELY under ${scenario.incoterm}, where seller is contractually responsible. Verify contract or change treatment/Incoterm.`
          );
        }
      }

      let chargeAmount = new Decimal(0);
      try {
        chargeAmount = toDec(charge.amount);
      } catch {
        validationErrors.push(`INVALID_CHARGE_AMOUNT: Charge '${charge.name}' amount is malformed.`);
      }
      if (chargeAmount.lt(0)) {
        validationErrors.push(
          `INVALID_CHARGE_AMOUNT: Charge '${charge.name}' amount cannot be negative.`
        );
      }

      const chargeCommercialBase = this.convertCurrency(
        chargeAmount,
        charge.currency,
        scenario.baseCurrency,
        'COMMERCIAL',
        fxMap,
        scenario.calculationDate,
        validationErrors,
        checkedFxKeys
      );

      const chargeCustomsBase = this.convertCurrency(
        chargeAmount,
        charge.currency,
        scenario.baseCurrency,
        'CUSTOMS',
        fxMap,
        scenario.calculationDate,
        validationErrors,
        checkedFxKeys
      );

      let allocatedCommercialMap: Map<string, Decimal>;
      let allocatedCustomsMap: Map<string, Decimal>;
      try {
        allocatedCommercialMap = this.allocateChargePennyExact(
          chargeCommercialBase,
          scenario.baseCurrency,
          charge.allocationMethod,
          scenario.skuLines,
          merchTotalsCommercialBase,
          charge.targetSkuLineId
        );
        allocatedCustomsMap = this.allocateChargePennyExact(
          chargeCustomsBase,
          scenario.baseCurrency,
          charge.allocationMethod,
          scenario.skuLines,
          merchTotalsCustomsBase,
          charge.targetSkuLineId
        );
      } catch (err) {
        validationErrors.push(
          `ALLOCATION_ERROR: Charge '${charge.name}': ${err instanceof Error ? err.message : String(err)}`
        );
        allocatedCommercialMap = new Map(scenario.skuLines.map((l) => [l.lineId, new Decimal(0)]));
        allocatedCustomsMap = new Map(scenario.skuLines.map((l) => [l.lineId, new Decimal(0)]));
      }

      for (const line of scenario.skuLines) {
        const lid = line.lineId;
        const amtComm = allocatedCommercialMap.get(lid) ?? new Decimal(0);
        const amtCust = allocatedCustomsMap.get(lid) ?? new Decimal(0);
        const catMap = perLineCategoryAlloc.get(lid)!;
        const prevCat = catMap.get(charge.category) ?? new Decimal(0);
        catMap.set(charge.category, roundCurr(prevCat.add(amtComm), scenario.baseCurrency));

        if (CIF_CUSTOMS_ADDABLE_CATEGORIES.has(charge.category)) {
          perLinePreImport.set(
            lid,
            roundCurr(
              (perLinePreImport.get(lid) ?? new Decimal(0)).add(amtComm),
              scenario.baseCurrency
            )
          );
          perLineCustomsAddableCif.set(
            lid,
            roundCurr(
              (perLineCustomsAddableCif.get(lid) ?? new Decimal(0)).add(amtCust),
              scenario.baseCurrency
            )
          );
          if (FOB_CUSTOMS_ADDABLE_CATEGORIES.has(charge.category)) {
            perLineCustomsAddableFob.set(
              lid,
              roundCurr(
                (perLineCustomsAddableFob.get(lid) ?? new Decimal(0)).add(amtCust),
                scenario.baseCurrency
              )
            );
          }
        } else {
          perLinePostImport.set(
            lid,
            roundCurr(
              (perLinePostImport.get(lid) ?? new Decimal(0)).add(amtComm),
              scenario.baseCurrency
            )
          );
        }
      }
    }

    // 4. Evaluate Tariff Rules, Customs Valuation, Duties, and UAE Import VAT per SKU Line
    const skuResults: SKULineResult[] = [];
    const appliedRulesSnapshot: {
      lineId: string;
      ruleId: string;
      adValoremDutyRate: string;
      vatRate: string;
      effectiveFrom?: string;
      effectiveTo?: string;
      sourceDate: string;
    }[] = [];

    const totalFixedOverhead = toDec(scenario.fixedOverheadAllocationBase || '0');

    let totalMerch = new Decimal(0);
    let totalCharges = new Decimal(0);
    let totalCustomsVal = new Decimal(0);
    let totalDuty = new Decimal(0);
    let totalExcise = new Decimal(0);
    let totalMpf = new Decimal(0);
    let totalVat = new Decimal(0);
    let totalRecVat = new Decimal(0);
    let totalDefRevVat = new Decimal(0);
    let totalNonRecVat = new Decimal(0);
    let totalEconLanded = new Decimal(0);
    let totalCashOutlay = new Decimal(0);
    let totalRevenue = new Decimal(0);

    for (const line of scenario.skuLines) {
      const lid = line.lineId;
      let qty = new Decimal(0);
      try {
        qty = toDec(line.quantity);
      } catch {
        qty = new Decimal(0);
      }
      const merchCommBase = merchTotalsCommercialBase.get(lid) ?? new Decimal(0);
      const merchCustBase = merchTotalsCustomsBase.get(lid) ?? new Decimal(0);
      const preImportBase = perLinePreImport.get(lid) ?? new Decimal(0);
      const postImportBase = perLinePostImport.get(lid) ?? new Decimal(0);
      const effectiveOrigin = (line.skuOriginCountry || scenario.originCountry)
        .toUpperCase()
        .trim();

      const { rule, errors: ruleErrors } = this.ruleRegistry.findApplicableRule(
        scenario.destinationCountry,
        line.hsCode,
        effectiveOrigin,
        scenario.regime,
        scenario.calculationDate
      );
      if (ruleErrors.length > 0) {
        validationErrors.push(...ruleErrors);
      }

      let appliedRuleId = 'UNRESOLVED_RULE';
      let customsValueBase = new Decimal(0);
      let customsDutyBase = new Decimal(0);
      let exciseTaxBase = new Decimal(0);
      let mpfFeeBase = new Decimal(0);
      let importVatBase = new Decimal(0);

      if (rule !== null) {
        recordProvenance(`TARIFF_RULE:${rule.ruleId}`, rule.provenance);
        appliedRuleId = rule.ruleId;
        appliedRulesSnapshot.push({
          lineId: lid,
          ruleId: rule.ruleId,
          adValoremDutyRate: rule.adValoremDutyRate,
          vatRate: rule.vatRate,
          effectiveFrom: rule.provenance.effectiveFrom,
          effectiveTo: rule.provenance.effectiveTo,
          sourceDate: rule.provenance.sourceDate,
        });

        if (
          (rule.requiresCertificateOfOrigin ||
            rule.regime.toUpperCase() === 'FTA_PREFERENTIAL') &&
          line.certificateOfOriginVerified === false
        ) {
          validationErrors.push(
            `MISSING_CERTIFICATE_OF_ORIGIN: SKU ${line.skuCode} applies preferential rule ${rule.ruleId} (${rule.regime}) without a verified Certificate of Origin.`
          );
        }

        if (rule.customsValuationBasis === CustomsValuationBasis.CIF) {
          customsValueBase = roundCurr(
            merchCustBase.add(perLineCustomsAddableCif.get(lid) ?? new Decimal(0)),
            scenario.baseCurrency
          );
        } else {
          customsValueBase = roundCurr(
            merchCustBase.add(perLineCustomsAddableFob.get(lid) ?? new Decimal(0)),
            scenario.baseCurrency
          );
        }

        if (!incotermSpec.buyerPaysImportDutyAndTaxes) {
          customsDutyBase = new Decimal(0);
          exciseTaxBase = new Decimal(0);
          mpfFeeBase = new Decimal(0);
          importVatBase = new Decimal(0);
        } else {
          const adValoremRate = toDec(rule.adValoremDutyRate);
          const adValoremDuty = customsValueBase.mul(adValoremRate);
          const specificDutyOrig = qty.mul(toDec(rule.specificDutyPerUnit || '0'));
          const specificDutyBase = this.convertCurrency(
            specificDutyOrig,
            rule.specificDutyCurrency || scenario.baseCurrency,
            scenario.baseCurrency,
            'CUSTOMS',
            fxMap,
            scenario.calculationDate,
            validationErrors,
            checkedFxKeys
          );
          customsDutyBase = roundCurr(adValoremDuty.add(specificDutyBase), scenario.baseCurrency);

          const mpfRate = toDec(rule.merchandiseProcessingFeeRate || '0');
          if (mpfRate.gt(0)) {
            let rawMpf = customsValueBase.mul(mpfRate);
            const mpfMin = toDec(rule.mpfMinAmount || '0');
            const mpfMax = toDec(rule.mpfMaxAmount || '0');
            if (mpfMin.gt(0) && rawMpf.lt(mpfMin)) {
              rawMpf = mpfMin;
            }
            if (mpfMax.gt(0) && rawMpf.gt(mpfMax)) {
              rawMpf = mpfMax;
            }
            mpfFeeBase = roundCurr(rawMpf, scenario.baseCurrency);
          }

          const exciseBasis = customsValueBase.add(customsDutyBase);
          exciseTaxBase = roundCurr(
            exciseBasis.mul(toDec(rule.exciseRate || '0')),
            scenario.baseCurrency
          );

          const vatBasis = customsValueBase
            .add(customsDutyBase)
            .add(exciseTaxBase)
            .add(mpfFeeBase);
          importVatBase = roundCurr(
            vatBasis.mul(toDec(rule.vatRate || '0')),
            scenario.baseCurrency
          );
        }
      }

      let recoverableVatBase = new Decimal(0);
      let deferredReverseChargeVatBase = new Decimal(0);
      let nonRecoverableVatBase = new Decimal(0);

      if (vatTreatment === ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE) {
        deferredReverseChargeVatBase = importVatBase;
      } else if (vatTreatment === ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE) {
        recoverableVatBase = importVatBase;
      } else {
        nonRecoverableVatBase = importVatBase;
      }

      const economicLandedTotal = roundCurr(
        merchCommBase
          .add(preImportBase)
          .add(postImportBase)
          .add(customsDutyBase)
          .add(exciseTaxBase)
          .add(mpfFeeBase)
          .add(nonRecoverableVatBase),
        scenario.baseCurrency
      );

      // Under UAE Reverse Charge, import VAT is accounted on FTA return (not paid in cash at border)
      // Under Border Cash Recoverable, import VAT is paid in cash at border and recovered later
      // Under Non-Registered, import VAT is already inside economicLandedTotal
      const cashOutlayTotal = roundCurr(
        economicLandedTotal.add(recoverableVatBase),
        scenario.baseCurrency
      );

      const landedUnitCost = qty.gt(0)
        ? roundUnit(economicLandedTotal.div(qty))
        : new Decimal(0);

      const sellingPrice = toDec(line.targetSellingPriceBase || '0');
      const grossMarginPerUnit = roundUnit(sellingPrice.sub(landedUnitCost));
      const grossMarginPct = sellingPrice.gt(0)
        ? roundCurr(grossMarginPerUnit.div(sellingPrice).mul(100), scenario.baseCurrency)
        : new Decimal(0);
      const markupPct = landedUnitCost.gt(0)
        ? roundCurr(grossMarginPerUnit.div(landedUnitCost).mul(100), scenario.baseCurrency)
        : new Decimal(0);

      const lineRevenue = roundCurr(sellingPrice.mul(qty), scenario.baseCurrency);
      const contributionMarginTotal = roundCurr(
        lineRevenue.sub(economicLandedTotal),
        scenario.baseCurrency
      );

      const breakEvenUnits =
        grossMarginPerUnit.gt(0) && totalFixedOverhead.gt(0)
          ? totalFixedOverhead.div(grossMarginPerUnit).toFixed(2, Decimal.ROUND_HALF_UP)
          : null;

      const allocatedChargesByCat: Record<string, string> = {};
      const catMap = perLineCategoryAlloc.get(lid)!;
      for (const [k, v] of catMap.entries()) {
        if (!v.eq(0)) {
          allocatedChargesByCat[k] = fmtCurr(v, scenario.baseCurrency);
        }
      }

      skuResults.push({
        lineId: lid,
        skuCode: line.skuCode,
        description: line.description,
        hsCode: line.hsCode,
        uom: line.uom || 'EA',
        quantity: qty.toString(),
        supplierMerchandiseTotalBase: fmtCurr(merchCommBase, scenario.baseCurrency),
        allocatedChargesByCategoryBase: allocatedChargesByCat,
        allocatedPreImportChargesBase: fmtCurr(preImportBase, scenario.baseCurrency),
        allocatedPostImportChargesBase: fmtCurr(postImportBase, scenario.baseCurrency),
        customsValueBase: fmtCurr(customsValueBase, scenario.baseCurrency),
        customsDutyBase: fmtCurr(customsDutyBase, scenario.baseCurrency),
        exciseTaxBase: fmtCurr(exciseTaxBase, scenario.baseCurrency),
        mpfFeeBase: fmtCurr(mpfFeeBase, scenario.baseCurrency),
        importVatBase: fmtCurr(importVatBase, scenario.baseCurrency),
        recoverableVatBase: fmtCurr(recoverableVatBase, scenario.baseCurrency),
        deferredReverseChargeVatBase: fmtCurr(deferredReverseChargeVatBase, scenario.baseCurrency),
        nonRecoverableVatBase: fmtCurr(nonRecoverableVatBase, scenario.baseCurrency),
        economicLandedCostTotalBase: fmtCurr(economicLandedTotal, scenario.baseCurrency),
        cashOutlayTotalBase: fmtCurr(cashOutlayTotal, scenario.baseCurrency),
        landedUnitCostBase: fmtUnit(landedUnitCost),
        targetSellingPriceBase: fmtCurr(sellingPrice, scenario.baseCurrency),
        grossMarginPerUnitBase: fmtUnit(grossMarginPerUnit),
        grossMarginPct: fmtCurr(grossMarginPct, scenario.baseCurrency),
        markupPct: fmtCurr(markupPct, scenario.baseCurrency),
        contributionMarginTotalBase: fmtCurr(contributionMarginTotal, scenario.baseCurrency),
        breakEvenUnits,
        appliedRuleId,
      });

      totalMerch = totalMerch.add(merchCommBase);
      totalCharges = totalCharges.add(preImportBase).add(postImportBase);
      totalCustomsVal = totalCustomsVal.add(customsValueBase);
      totalDuty = totalDuty.add(customsDutyBase);
      totalExcise = totalExcise.add(exciseTaxBase);
      totalMpf = totalMpf.add(mpfFeeBase);
      totalVat = totalVat.add(importVatBase);
      totalRecVat = totalRecVat.add(recoverableVatBase);
      totalDefRevVat = totalDefRevVat.add(deferredReverseChargeVatBase);
      totalNonRecVat = totalNonRecVat.add(nonRecoverableVatBase);
      totalEconLanded = totalEconLanded.add(economicLandedTotal);
      totalCashOutlay = totalCashOutlay.add(cashOutlayTotal);
      totalRevenue = totalRevenue.add(lineRevenue);
    }

    const totalGrossMargin = roundCurr(totalRevenue.sub(totalEconLanded), scenario.baseCurrency);
    const portfolioGmPct = totalRevenue.gt(0)
      ? roundCurr(totalGrossMargin.div(totalRevenue).mul(100), scenario.baseCurrency)
      : new Decimal(0);

    // 6. Risk Evaluation
    const riskResult = this.evaluateRisk(scenario, totalEconLanded, recordProvenance);

    // 7. Final Status
    let status: CalculationStatus;
    if (validationErrors.length > 0) {
      status = CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES;
    } else if (
      warnings.length > 0 ||
      provenanceCounts[InputClassification.USER_ASSUMPTION] > 0
    ) {
      status = CalculationStatus.WARNING_ASSUMPTIONS_USED;
    } else {
      status = CalculationStatus.VALID;
    }

    // 8. Full-Input Tamper-Evident SHA-256 Calculation Fingerprint (Fixes DEF-01)
    const hashPayload = {
      engine_version: LandedCostEngine.ENGINE_VERSION,
      scenario_id: scenario.scenarioId,
      calculation_date: scenario.calculationDate,
      base_currency: scenario.baseCurrency,
      origin_country: scenario.originCountry,
      destination_country: scenario.destinationCountry,
      regime: scenario.regime,
      incoterm: scenario.incoterm,
      importer_vat_treatment: vatTreatment,
      importer_trn: scenario.importerTrn ?? '',
      fixed_overhead_allocation_base: scenario.fixedOverheadAllocationBase,
      sku_inputs: scenario.skuLines.map((s) => ({
        lineId: s.lineId,
        skuCode: s.skuCode,
        hsCode: s.hsCode,
        hsCodeVerified: s.hsCodeVerified,
        quantity: s.quantity,
        unitSupplierPrice: s.unitSupplierPrice,
        supplierCurrency: s.supplierCurrency,
        unitGrossWeightKg: s.unitGrossWeightKg,
        unitVolumeCbm: s.unitVolumeCbm,
        targetSellingPriceBase: s.targetSellingPriceBase,
        skuOriginCountry: s.skuOriginCountry ?? '',
        certificateOfOriginVerified: s.certificateOfOriginVerified ?? true,
      })),
      charge_inputs: scenario.chargeLines.map((c) => ({
        chargeId: c.chargeId,
        category: c.category,
        amount: c.amount,
        currency: c.currency,
        treatment: c.treatment,
        allocationMethod: c.allocationMethod,
        targetSkuLineId: c.targetSkuLineId ?? '',
      })),
      fx_snapshot: scenario.fxRates.map((f) => ({
        fromCurrency: f.fromCurrency,
        toCurrency: f.toCurrency,
        rate: f.rate,
        ratePurpose: f.ratePurpose ?? 'BOTH',
        sourceDate: f.provenance.sourceDate,
      })),
      applied_rules: appliedRulesSnapshot,
      status,
      total_economic_landed_cost_base: fmtCurr(totalEconLanded, scenario.baseCurrency),
      total_cash_outlay_base: fmtCurr(totalCashOutlay, scenario.baseCurrency),
      sku_unit_costs: skuResults.map((r) => r.landedUnitCostBase),
      validation_errors: validationErrors,
    };
    const deterministicHash = sha256Hex(canonicalJsonStringify(hashPayload));

    return {
      scenarioId: scenario.scenarioId,
      scenarioName: scenario.scenarioName,
      engineVersion: LandedCostEngine.ENGINE_VERSION,
      deterministicHash,
      status,
      baseCurrency: scenario.baseCurrency,
      incoterm: scenario.incoterm,
      importerVatTreatment: vatTreatment,
      supplierName: scenario.supplierName,
      originCountry: scenario.originCountry,
      destinationCountry: scenario.destinationCountry,
      totalMerchandiseBase: fmtCurr(totalMerch, scenario.baseCurrency),
      totalAllocatedChargesBase: fmtCurr(totalCharges, scenario.baseCurrency),
      totalCustomsValueBase: fmtCurr(totalCustomsVal, scenario.baseCurrency),
      totalDutyBase: fmtCurr(totalDuty, scenario.baseCurrency),
      totalExciseBase: fmtCurr(totalExcise, scenario.baseCurrency),
      totalMpfBase: fmtCurr(totalMpf, scenario.baseCurrency),
      totalImportVatBase: fmtCurr(totalVat, scenario.baseCurrency),
      totalRecoverableVatBase: fmtCurr(totalRecVat, scenario.baseCurrency),
      totalDeferredReverseChargeVatBase: fmtCurr(totalDefRevVat, scenario.baseCurrency),
      totalNonRecoverableVatBase: fmtCurr(totalNonRecVat, scenario.baseCurrency),
      totalEconomicLandedCostBase: fmtCurr(totalEconLanded, scenario.baseCurrency),
      totalCashOutlayBase: fmtCurr(totalCashOutlay, scenario.baseCurrency),
      totalExpectedRevenueBase: fmtCurr(totalRevenue, scenario.baseCurrency),
      totalGrossMarginBase: fmtCurr(totalGrossMargin, scenario.baseCurrency),
      portfolioGrossMarginPct: fmtCurr(portfolioGmPct, scenario.baseCurrency),
      skuResults,
      riskResult,
      validationErrors,
      warnings,
      provenanceSummary: provenanceCounts,
      auditLog,
    };
  }

  private evaluateRisk(
    scenario: ScenarioInput,
    totalEconLanded: Decimal,
    recordProvenance: (label: string, prov: ProvenanceMeta) => void
  ): RiskEvaluationResult {
    const rp = scenario.riskProfile;
    recordProvenance('RISK_PROFILE', rp.provenance);
    const riskWarnings: string[] = [];

    let compositeScore: Decimal;
    let riskBand: RiskEvaluationResult['riskBand'];

    if (rp.supplierOtifRate === null || rp.routeCongestionIndex === null) {
      riskWarnings.push(
        'UNKNOWN_RISK_METRICS: Supplier OTIF or Route Congestion Index is missing.'
      );
      compositeScore = new Decimal('50.00');
      riskBand = 'UNKNOWN';
    } else {
      const otif = toDec(rp.supplierOtifRate);
      const cong = toDec(rp.routeCongestionIndex);
      const otifDeficit = Decimal.max(new Decimal(0), new Decimal(1).sub(otif));
      const otifPoints = otifDeficit.mul(50);
      const congPoints = cong.mul(50);
      compositeScore = roundCurr(otifPoints.add(congPoints), scenario.baseCurrency);
      if (compositeScore.lt(20)) {
        riskBand = 'LOW';
      } else if (compositeScore.lt(45)) {
        riskBand = 'MEDIUM';
      } else {
        riskBand = 'HIGH';
      }
    }

    const expectedDelay = Math.max(0, rp.leadTimeDaysP95 - rp.leadTimeDaysExpected);
    const dailyCost = toDec(rp.dailyHoldingOrStockoutCostBase || '0');
    const delayPenalty = roundCurr(
      new Decimal(expectedDelay).mul(dailyCost),
      scenario.baseCurrency
    );
    const riskAdjustedLanded = roundCurr(
      totalEconLanded.add(delayPenalty),
      scenario.baseCurrency
    );

    return {
      compositeRiskScore: fmtCurr(compositeScore, scenario.baseCurrency),
      riskBand,
      expectedDelayDays: expectedDelay,
      expectedDelayPenaltyBase: fmtCurr(delayPenalty, scenario.baseCurrency),
      riskAdjustedTotalLandedCostBase: fmtCurr(riskAdjustedLanded, scenario.baseCurrency),
      warnings: riskWarnings,
      evidenceSummary: {
        source: rp.provenance.sourceName,
        sourceDate: rp.provenance.sourceDate,
        classification: rp.provenance.classification,
        supplierOtifRate: rp.supplierOtifRate ?? 'UNKNOWN',
        routeCongestionIndex: rp.routeCongestionIndex ?? 'UNKNOWN',
      },
    };
  }
}

export class ScenarioComparatorAndSensitivityEngine {
  private readonly engine: LandedCostEngine;

  constructor(engine: LandedCostEngine) {
    this.engine = engine;
  }

  compareScenarios(scenarios: ScenarioInput[]): ComparisonSummary {
    const results = scenarios.map((s) => this.engine.evaluateScenario(s));
    const validResults = results.filter(
      (r) => r.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
    );

    let bestEconomic: ScenarioResult | null = null;
    let bestRiskAdj: ScenarioResult | null = null;

    for (const r of validResults) {
      if (
        !bestEconomic ||
        toDec(r.totalEconomicLandedCostBase).lt(toDec(bestEconomic.totalEconomicLandedCostBase))
      ) {
        bestEconomic = r;
      }
      if (
        !bestRiskAdj ||
        toDec(r.riskResult.riskAdjustedTotalLandedCostBase).lt(
          toDec(bestRiskAdj.riskResult.riskAdjustedTotalLandedCostBase)
        )
      ) {
        bestRiskAdj = r;
      }
    }

    const comparisonRows: ComparisonRow[] = results.map((r) => {
      const dutyExciseMpf = toDec(r.totalDutyBase)
        .add(toDec(r.totalExciseBase))
        .add(toDec(r.totalMpfBase));

      const deltaVsBest =
        bestEconomic && r.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
          ? fmtCurr(
              toDec(r.totalEconomicLandedCostBase).sub(
                toDec(bestEconomic.totalEconomicLandedCostBase)
              ),
              r.baseCurrency
            )
          : null;

      return {
        scenarioId: r.scenarioId,
        scenarioName: r.scenarioName,
        status: r.status,
        supplier: r.supplierName,
        origin: r.originCountry,
        incoterm: r.incoterm,
        merchandiseBase: r.totalMerchandiseBase,
        allocatedChargesBase: r.totalAllocatedChargesBase,
        dutyAndExciseBase: fmtCurr(dutyExciseMpf, r.baseCurrency),
        recoverableVatBase: r.totalRecoverableVatBase,
        deferredReverseChargeVatBase: r.totalDeferredReverseChargeVatBase,
        nonRecoverableVatBase: r.totalNonRecoverableVatBase,
        economicLandedCostBase: r.totalEconomicLandedCostBase,
        cashOutlayBase: r.totalCashOutlayBase,
        grossMarginPct: r.portfolioGrossMarginPct,
        riskBand: r.riskResult.riskBand,
        delayPenaltyBase: r.riskResult.expectedDelayPenaltyBase,
        riskAdjustedLandedCostBase: r.riskResult.riskAdjustedTotalLandedCostBase,
        deltaVsLowestEconomicBase: deltaVsBest,
        assumptionCount:
          (r.provenanceSummary[InputClassification.USER_ASSUMPTION] ?? 0) +
          (r.provenanceSummary[InputClassification.SOURCED_ESTIMATE] ?? 0),
        deterministicHash: r.deterministicHash,
      };
    });

    const tradeOffNarrative: string[] = [];
    if (bestEconomic && bestRiskAdj) {
      const curr = bestEconomic.baseCurrency;
      if (bestEconomic.scenarioId === bestRiskAdj.scenarioId) {
        tradeOffNarrative.push(
          `${bestEconomic.supplierName} (${bestEconomic.incoterm}, ${bestEconomic.originCountry}) leads on both Economic Landed Cost (${formatDisplayMoney(bestEconomic.totalEconomicLandedCostBase, curr)} ${curr}) and Risk-Adjusted Cost (${formatDisplayMoney(bestEconomic.riskResult.riskAdjustedTotalLandedCostBase, curr)} ${curr}).`
        );
      } else {
        const econSpread = fmtCurr(
          toDec(bestRiskAdj.totalEconomicLandedCostBase).sub(
            toDec(bestEconomic.totalEconomicLandedCostBase)
          ),
          curr
        );
        const riskAdvantage = fmtCurr(
          toDec(bestEconomic.riskResult.riskAdjustedTotalLandedCostBase).sub(
            toDec(bestRiskAdj.riskResult.riskAdjustedTotalLandedCostBase)
          ),
          curr
        );
        tradeOffNarrative.push(
          `Trade-off split: ${bestEconomic.supplierName} (${bestEconomic.incoterm}) has the lowest pure Economic Landed Cost (${formatDisplayMoney(bestEconomic.totalEconomicLandedCostBase, curr)} ${curr}), but carries ${bestEconomic.riskResult.expectedDelayDays} P95 delay days (+${formatDisplayMoney(bestEconomic.riskResult.expectedDelayPenaltyBase, curr)} ${curr} delay penalty).`
        );
        tradeOffNarrative.push(
          `${bestRiskAdj.supplierName} (${bestRiskAdj.incoterm}) costs +${formatDisplayMoney(econSpread, curr)} ${curr} more in pure landed cost, yet saves ${formatDisplayMoney(riskAdvantage, curr)} ${curr} on a risk-adjusted basis due to shorter lead-time variance (${bestRiskAdj.riskResult.expectedDelayDays} P95 delay days) and duty regime advantages.`
        );
      }

      const blockedCount = results.length - validResults.length;
      if (blockedCount > 0) {
        tradeOffNarrative.push(
          `Compliance qualification: ${blockedCount} scenario(s) are currently BLOCKED due to missing/stale tariff rules, unverified HS codes, or Incoterm double-counting and are excluded from recommendation ranking.`
        );
      }
    } else {
      tradeOffNarrative.push(
        'All evaluated scenarios currently have compliance blocks. Resolve missing or expired tariff rules and verify HS codes to generate a recommendation.'
      );
    }

    return {
      recommendedLowestLandedCostScenario: bestEconomic ? bestEconomic.scenarioId : null,
      recommendedLowestRiskAdjustedScenario: bestRiskAdj ? bestRiskAdj.scenarioId : null,
      tradeOffNarrative,
      scenarios: comparisonRows,
      detailedResults: results,
    };
  }

  runSensitivityAnalysis(
    baseScenario: ScenarioInput,
    params: SensitivityParams = {
      fxShockPct: '0.10',
      freightShockPct: '0.25',
      quantityShockPct: '-0.20',
      delayExtraDays: 7,
      priceShockPct: '-0.05',
    },
    allScenarios?: ScenarioInput[]
  ): SensitivityRow[] {
    const baselineRes = this.engine.evaluateScenario(baseScenario);
    const curr = baseScenario.baseCurrency;

    // Gate 17: Block sensitivity runs if the baseline scenario is non-compliant
    if (baselineRes.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES) {
      return [
        {
          id: 'blocked_baseline',
          parameter: 'Sensitivity Blocked — Non-Compliant Baseline Scenario',
          blocked: true,
          blockReason:
            baselineRes.validationErrors[0] ||
            'Baseline scenario has compliance validation errors.',
          newEconomicLandedCost: fmtCurr(new Decimal(0), curr),
          landedCostImpact: fmtCurr(new Decimal(0), curr),
          newGrossMargin: fmtCurr(new Decimal(0), curr),
          marginImpact: fmtCurr(new Decimal(0), curr),
          marginNote: 'Resolve compliance blocks before running shock sensitivity.',
          skuUnitCostDeltas: [],
        },
      ];
    }

    const baseLanded = toDec(baselineRes.totalEconomicLandedCostBase);
    const baseMargin = toDec(baselineRes.totalGrossMarginBase);
    const baseRiskAdj = toDec(baselineRes.riskResult.riskAdjustedTotalLandedCostBase);

    const buildSkuDeltas = (shockedRes: ScenarioResult): SensitivitySkuUnitDelta[] => {
      return baselineRes.skuResults.map((baseSku) => {
        const shockedSku = shockedRes.skuResults.find((s) => s.lineId === baseSku.lineId);
        const bCost = toDec(baseSku.landedUnitCostBase);
        const sCost = shockedSku ? toDec(shockedSku.landedUnitCostBase) : bCost;
        return {
          skuCode: baseSku.skuCode,
          baselineUnitCost: fmtUnit(bCost),
          shockedUnitCost: fmtUnit(sCost),
          deltaUnitCost: fmtUnit(sCost.sub(bCost)),
        };
      });
    };

    const checkRankingFlip = (
      shockedScenario: ScenarioInput,
      useRiskAdjusted = false
    ): { flipsPreferredScenario: boolean; newPreferredScenarioId?: string } => {
      if (!allScenarios || allScenarios.length < 2) {
        return { flipsPreferredScenario: false };
      }
      const baselineComparison = this.compareScenarios(allScenarios);
      const substituted = allScenarios.map((s) =>
        s.scenarioId === baseScenario.scenarioId ? shockedScenario : s
      );
      const shockedComparison = this.compareScenarios(substituted);
      const beforeBest = useRiskAdjusted
        ? baselineComparison.recommendedLowestRiskAdjustedScenario
        : baselineComparison.recommendedLowestLandedCostScenario;
      const afterBest = useRiskAdjusted
        ? shockedComparison.recommendedLowestRiskAdjustedScenario
        : shockedComparison.recommendedLowestLandedCostScenario;
      if (beforeBest && afterBest && beforeBest !== afterBest) {
        return { flipsPreferredScenario: true, newPreferredScenarioId: afterBest };
      }
      return { flipsPreferredScenario: false, newPreferredScenarioId: afterBest ?? undefined };
    };

    const fxShock = toDec(params.fxShockPct);
    const freightShock = toDec(params.freightShockPct);
    const qtyShock = toDec(params.quantityShockPct);
    const priceShock = toDec(params.priceShockPct);

    const rows: SensitivityRow[] = [];

    // 1. FX Shock (single exposure: FX rates only)
    const shockedFx: FXRateEntry[] = baseScenario.fxRates.map((fx) => ({
      ...fx,
      rate: toDec(fx.rate).mul(new Decimal(1).add(fxShock)).toFixed(6, Decimal.ROUND_HALF_UP),
    }));
    const scenFx = { ...baseScenario, fxRates: shockedFx };
    const resFx = this.engine.evaluateScenario(scenFx);
    const flipFx = checkRankingFlip(scenFx, false);
    const fxPctLabel = fxShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'fx_shock',
      parameter: `FX Rate ${fxShock.gte(0) ? '+' : ''}${fxPctLabel}%`,
      blocked: false,
      newEconomicLandedCost: resFx.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resFx.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resFx.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resFx.totalGrossMarginBase).sub(baseMargin), curr),
      flipsPreferredScenario: flipFx.flipsPreferredScenario,
      newPreferredScenarioId: flipFx.newPreferredScenarioId,
      skuUnitCostDeltas: buildSkuDeltas(resFx),
    });

    // 2. Main Freight Shock (single exposure: MAIN_FREIGHT charge lines only)
    const shockedCharges = baseScenario.chargeLines.map((c) =>
      c.category === ChargeCategory.MAIN_FREIGHT
        ? {
            ...c,
            amount: fmtCurr(toDec(c.amount).mul(new Decimal(1).add(freightShock)), c.currency),
          }
        : c
    );
    const scenFr = { ...baseScenario, chargeLines: shockedCharges };
    const resFr = this.engine.evaluateScenario(scenFr);
    const flipFr = checkRankingFlip(scenFr, false);
    const frPctLabel = freightShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'freight_shock',
      parameter: `Main Freight ${freightShock.gte(0) ? '+' : ''}${frPctLabel}%`,
      blocked: false,
      newEconomicLandedCost: resFr.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resFr.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resFr.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resFr.totalGrossMarginBase).sub(baseMargin), curr),
      flipsPreferredScenario: flipFr.flipsPreferredScenario,
      newPreferredScenarioId: flipFr.newPreferredScenarioId,
      skuUnitCostDeltas: buildSkuDeltas(resFr),
    });

    // 3. Shipment Quantity Shock (single exposure: SKU quantities only)
    const shockedSkusQty = baseScenario.skuLines.map((sku) => {
      const nextQty = Decimal.max(
        new Decimal(1),
        toDec(sku.quantity)
          .mul(new Decimal(1).add(qtyShock))
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      );
      return { ...sku, quantity: nextQty.toString() };
    });
    const scenQty = { ...baseScenario, skuLines: shockedSkusQty };
    const resQty = this.engine.evaluateScenario(scenQty);
    const flipQty = checkRankingFlip(scenQty, false);
    const qtyPctLabel = qtyShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'quantity_shock',
      parameter: `Shipment Quantity ${qtyShock.gte(0) ? '+' : ''}${qtyPctLabel}%`,
      blocked: false,
      newEconomicLandedCost: resQty.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resQty.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resQty.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resQty.totalGrossMarginBase).sub(baseMargin), curr),
      flipsPreferredScenario: flipQty.flipsPreferredScenario,
      newPreferredScenarioId: flipQty.newPreferredScenarioId,
      skuUnitCostDeltas: buildSkuDeltas(resQty),
    });

    // 4. Selling Price Shock (single exposure: targetSellingPriceBase only)
    const shockedSkusPrice = baseScenario.skuLines.map((sku) => ({
      ...sku,
      targetSellingPriceBase: fmtCurr(
        toDec(sku.targetSellingPriceBase).mul(new Decimal(1).add(priceShock)),
        curr
      ),
    }));
    const scenPrc = { ...baseScenario, skuLines: shockedSkusPrice };
    const resPrc = this.engine.evaluateScenario(scenPrc);
    const prcPctLabel = priceShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'price_shock',
      parameter: `Selling Price ${priceShock.gte(0) ? '+' : ''}${prcPctLabel}%`,
      blocked: false,
      newEconomicLandedCost: resPrc.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resPrc.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resPrc.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resPrc.totalGrossMarginBase).sub(baseMargin), curr),
      flipsPreferredScenario: false,
      skuUnitCostDeltas: buildSkuDeltas(resPrc),
    });

    // 5. Route Delay Shock (single exposure: P95 lead time delay days only)
    const scenDly = {
      ...baseScenario,
      riskProfile: {
        ...baseScenario.riskProfile,
        leadTimeDaysP95: baseScenario.riskProfile.leadTimeDaysP95 + params.delayExtraDays,
      },
    };
    const resDly = this.engine.evaluateScenario(scenDly);
    const flipDly = checkRankingFlip(scenDly, true);
    rows.push({
      id: 'delay_shock',
      parameter: `Route Delay +${params.delayExtraDays} Days (Risk-Adjusted)`,
      blocked: false,
      newEconomicLandedCost: resDly.riskResult.riskAdjustedTotalLandedCostBase,
      landedCostImpact: fmtCurr(
        toDec(resDly.riskResult.riskAdjustedTotalLandedCostBase).sub(baseRiskAdj),
        curr
      ),
      newGrossMargin: resDly.totalGrossMarginBase,
      marginImpact: fmtCurr(new Decimal(0), curr),
      marginNote: 'Impacts risk-adjusted holding cost',
      flipsPreferredScenario: flipDly.flipsPreferredScenario,
      newPreferredScenarioId: flipDly.newPreferredScenarioId,
      skuUnitCostDeltas: buildSkuDeltas(resDly),
    });

    return rows;
  }

  reconcileEstimatedVsActual(
    scenario: ScenarioInput,
    estimatedResult: ScenarioResult,
    actual: ActualSettlementRecord
  ): VarianceReconciliationReport {
    const curr = scenario.baseCurrency;

    const estPreImport = estimatedResult.skuResults.reduce(
      (acc, r) => acc.add(toDec(r.allocatedPreImportChargesBase)),
      new Decimal(0)
    );
    const estPostImport = estimatedResult.skuResults.reduce(
      (acc, r) => acc.add(toDec(r.allocatedPostImportChargesBase)),
      new Decimal(0)
    );

    const buildLine = (
      categoryLabel: string,
      estDec: Decimal,
      actDec: Decimal
    ): VarianceLineComparison => {
      const variance = roundCurr(actDec.sub(estDec), curr);
      const pct = estDec.gt(0)
        ? variance.div(estDec).mul(100).toFixed(2, Decimal.ROUND_HALF_UP)
        : '0.00';
      return {
        categoryLabel,
        estimatedBase: fmtCurr(estDec, curr),
        actualBase: fmtCurr(actDec, curr),
        varianceBase: fmtCurr(variance, curr),
        variancePct: pct,
        favorable: variance.lte(0),
      };
    };

    const actMerch = toDec(actual.actualMerchandiseBase);
    const actPre = toDec(actual.actualPreImportFreightInsuranceBase);
    const actDuty = toDec(actual.actualCustomsDutyBase);
    const actPost = toDec(actual.actualPostImportPortHaulageBase);
    const actVat = toDec(actual.actualImportVatBase);

    const lines: VarianceLineComparison[] = [
      buildLine('Supplier Merchandise', toDec(estimatedResult.totalMerchandiseBase), actMerch),
      buildLine('Pre-Import Freight & Marine Insurance', estPreImport, actPre),
      buildLine('UAE Customs Duty Assessed (Bayan)', toDec(estimatedResult.totalDutyBase), actDuty),
      buildLine('Post-Import Port THC, DO & Inland Haulage', estPostImport, actPost),
      buildLine('UAE Import VAT Assessed (5%)', toDec(estimatedResult.totalImportVatBase), actVat),
    ];

    const vatTreatment = estimatedResult.importerVatTreatment;
    const actNonRecVat =
      vatTreatment === ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE
        ? actVat
        : new Decimal(0);

    const actualEconLanded = roundCurr(
      actMerch.add(actPre).add(actDuty).add(actPost).add(actNonRecVat),
      curr
    );
    const estEconLanded = toDec(estimatedResult.totalEconomicLandedCostBase);
    const totalEconVar = roundCurr(actualEconLanded.sub(estEconLanded), curr);
    const totalEconVarPct = estEconLanded.gt(0)
      ? totalEconVar.div(estEconLanded).mul(100).toFixed(2, Decimal.ROUND_HALF_UP)
      : '0.00';

    const estLeadTime = scenario.riskProfile.leadTimeDaysExpected;
    const actLeadTime = actual.actualLeadTimeDays;

    return {
      scenarioId: scenario.scenarioId,
      bayanDeclarationNumber: actual.bayanDeclarationNumber,
      clearanceDate: actual.clearanceDate,
      baseCurrency: curr,
      lines,
      estimatedEconomicLandedBase: fmtCurr(estEconLanded, curr),
      actualEconomicLandedBase: fmtCurr(actualEconLanded, curr),
      totalEconomicVarianceBase: fmtCurr(totalEconVar, curr),
      totalEconomicVariancePct: totalEconVarPct,
      estimatedLeadTimeDays: estLeadTime,
      actualLeadTimeDays: actLeadTime,
      leadTimeVarianceDays: actLeadTime - estLeadTime,
    };
  }
}

export class OfflineSafeTariffProvider implements CustomsTariffDataProvider {
  readonly providerId = 'UAE-ICP-MANUAL-PACK-PROVIDER';
  readonly providerName =
    'Controlled Local UAE Tariff Pack Provider (Offline-First Snapshot)';
  private readonly simulateOnlineFeed: boolean;

  constructor(simulateOnlineFeed = false) {
    this.simulateOnlineFeed = simulateOnlineFeed;
  }

  isOnlineFeedAvailable(): boolean {
    return this.simulateOnlineFeed;
  }

  fetchRulesWithOfflineFallback(localApprovedPack: TariffRule[]): {
    rules: TariffRule[];
    usedOfflineSnapshot: boolean;
    fallbackReason?: string;
  } {
    if (!this.isOnlineFeedAvailable()) {
      return {
        rules: localApprovedPack.filter(
          (r) =>
            (r.lifecycleStatus ?? RuleLifecycleStatus.ACTIVE) === RuleLifecycleStatus.ACTIVE ||
            r.lifecycleStatus === RuleLifecycleStatus.APPROVED
        ),
        usedOfflineSnapshot: true,
        fallbackReason:
          'External ICP / UAE API Marketplace feed is not connected in Stage 1; continuing safely with verified local tariff snapshot.',
      };
    }
    return {
      rules: localApprovedPack,
      usedOfflineSnapshot: false,
    };
  }
}

export class ReportExporter {
  static toCsvString(result: ScenarioResult): string {
    const escape = (val: string) => {
      if (val.includes(',') || val.includes('"') || val.includes('\n')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    const headers = [
      'Scenario ID',
      'Scenario Name',
      'Status',
      'Engine Version',
      'Audit Hash',
      'VAT Treatment',
      'Line ID',
      'SKU Code',
      'HS Code',
      'UOM',
      'Quantity',
      'Merchandise Total',
      'Pre-Import Charges',
      'Post-Import Charges',
      'Customs Value',
      'Customs Duty',
      'Import VAT',
      'Recoverable Border VAT',
      'Deferred Reverse-Charge VAT',
      'Non-Recoverable VAT',
      'Economic Landed Cost Total',
      'Cash Outlay Total',
      'Landed Unit Cost',
      'Target Selling Price',
      'Gross Margin / Unit',
      'Gross Margin %',
      'Markup %',
      'Applied Rule ID',
    ];

    const lines = [headers.map(escape).join(',')];
    for (const sku of result.skuResults) {
      lines.push(
        [
          result.scenarioId,
          result.scenarioName,
          result.status,
          result.engineVersion,
          result.deterministicHash,
          result.importerVatTreatment,
          sku.lineId,
          sku.skuCode,
          sku.hsCode,
          sku.uom,
          sku.quantity,
          sku.supplierMerchandiseTotalBase,
          sku.allocatedPreImportChargesBase,
          sku.allocatedPostImportChargesBase,
          sku.customsValueBase,
          sku.customsDutyBase,
          sku.importVatBase,
          sku.recoverableVatBase,
          sku.deferredReverseChargeVatBase,
          sku.nonRecoverableVatBase,
          sku.economicLandedCostTotalBase,
          sku.cashOutlayTotalBase,
          sku.landedUnitCostBase,
          sku.targetSellingPriceBase,
          sku.grossMarginPerUnitBase,
          sku.grossMarginPct,
          sku.markupPct,
          sku.appliedRuleId,
        ]
          .map(escape)
          .join(',')
      );
    }
    return lines.join('\n');
  }

  static toAuditJsonString(scenario: ScenarioInput, result: ScenarioResult): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        engineVersion: result.engineVersion,
        deterministicHash: result.deterministicHash,
        scenarioInput: scenario,
        evaluationResult: result,
      },
      null,
      2
    );
  }
}
