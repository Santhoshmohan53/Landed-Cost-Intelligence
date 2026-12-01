import Decimal from 'decimal.js';
import {
  AllocationMethod,
  AuditLogEntry,
  CalculationStatus,
  ChargeCategory,
  ChargeTreatment,
  CIF_CUSTOMS_ADDABLE_CATEGORIES,
  ComparisonRow,
  ComparisonSummary,
  CURRENCY_DECIMALS,
  CustomsValuationBasis,
  FOB_CUSTOMS_ADDABLE_CATEGORIES,
  FXRateEntry,
  INCOTERM_2020_MATRIX,
  InputClassification,
  ProvenanceMeta,
  RiskEvaluationResult,
  ScenarioInput,
  ScenarioResult,
  SensitivityParams,
  SensitivityRow,
  SKULineInput,
  SKULineResult,
  TariffRule,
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

    const candidates = this.rules.filter(
      (r) =>
        r.destinationCountry.toUpperCase() === destUpper &&
        r.hsCode.trim() === hsTrim &&
        r.regime.toUpperCase() === regimeUpper &&
        (r.originCountry.toUpperCase() === origUpper || r.originCountry === '*')
    );

    if (candidates.length === 0) {
      errors.push(
        `MISSING_RULE: No tariff rule found for dest=${destUpper}, hs_code=${hsTrim}, origin=${origUpper}, regime=${regimeUpper}.`
      );
      return { rule: null, errors };
    }

    const specific = candidates.filter((r) => r.originCountry.toUpperCase() === origUpper);
    const selected = specific.length > 0 ? specific[0] : candidates[0];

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

    return { rule: selected, errors };
  }
}

export class LandedCostEngine {
  static readonly ENGINE_VERSION = '1.0.0-STAGE1';
  private readonly ruleRegistry: TariffRuleRegistry;

  constructor(ruleRegistry: TariffRuleRegistry) {
    this.ruleRegistry = ruleRegistry;
  }

  private convertCurrency(
    amount: Decimal,
    fromCurr: string,
    toCurr: string,
    fxMap: Map<string, FXRateEntry>,
    validationErrors: string[]
  ): Decimal {
    const fC = fromCurr.toUpperCase().trim();
    const tC = toCurr.toUpperCase().trim();
    if (fC === tC) {
      return amount;
    }
    const key = `${fC}->${tC}`;
    const entry = fxMap.get(key);
    if (!entry) {
      validationErrors.push(`MISSING_FX_RATE: No FX rate provided for ${fC} -> ${tC}.`);
      return new Decimal(0);
    }
    let rateDec: Decimal;
    try {
      rateDec = toDec(entry.rate);
    } catch {
      validationErrors.push(`INVALID_FX_RATE: FX rate ${fC} -> ${tC} is malformed.`);
      return new Decimal(0);
    }
    if (entry.provenance.classification === InputClassification.MISSING || rateDec.lte(0)) {
      validationErrors.push(
        `INVALID_FX_RATE: FX rate ${fC} -> ${tC} is missing or non-positive.`
      );
      return new Decimal(0);
    }
    return amount.mul(rateDec);
  }

  private allocateChargePennyExact(
    totalChargeBase: Decimal,
    baseCurrency: string,
    method: AllocationMethod,
    skuLines: SKULineInput[],
    merchTotalsBase: Map<string, Decimal>
  ): Map<string, Decimal> {
    const roundedTotal = roundCurr(totalChargeBase, baseCurrency);
    const result = new Map<string, Decimal>();

    if (roundedTotal.eq(0) || skuLines.length === 0) {
      for (const line of skuLines) {
        result.set(line.lineId, new Decimal(0));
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
      // Deterministic assignment to largest weight line (tie-breaker: lexicographically largest lineId)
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

    // 1. Index FX rates
    const fxMap = new Map<string, FXRateEntry>();
    for (const fx of scenario.fxRates) {
      fxMap.set(`${fx.fromCurrency.toUpperCase()}->${fx.toCurrency.toUpperCase()}`, fx);
      recordProvenance(`FX:${fx.fromCurrency}->${fx.toCurrency}`, fx.provenance);
    }

    // 2. Validate SKU lines and compute base-currency merchandise totals
    if (scenario.skuLines.length === 0) {
      validationErrors.push('EMPTY_SHIPMENT: Scenario must contain at least one SKU line.');
    }

    const merchTotalsBase = new Map<string, Decimal>();
    for (const line of scenario.skuLines) {
      recordProvenance(`SKU_PRICE:${line.skuCode}`, line.priceProvenance);
      if (!line.hsCodeVerified) {
        validationErrors.push(
          `UNVERIFIED_HS_CODE: SKU ${line.skuCode} has unverified HS code '${line.hsCode}'.`
        );
      }
      const qty = toDec(line.quantity);
      if (qty.lte(0)) {
        validationErrors.push(`INVALID_QUANTITY: SKU ${line.skuCode} quantity must be > 0.`);
      }
      const unitPrice = toDec(line.unitSupplierPrice);
      const lineMerchOrig = qty.mul(unitPrice);
      const lineMerchBase = this.convertCurrency(
        lineMerchOrig,
        line.supplierCurrency,
        scenario.baseCurrency,
        fxMap,
        validationErrors
      );
      merchTotalsBase.set(line.lineId, roundCurr(lineMerchBase, scenario.baseCurrency));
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

    for (const charge of scenario.chargeLines) {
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
        validationErrors.push(
          `INCOTERM_DOUBLE_COUNT_RISK: Charge '${charge.name}' (${charge.category}) is marked BUYER_PAYS_SEPARATELY under ${scenario.incoterm}, where seller is contractually responsible. Verify contract or change treatment/Incoterm.`
        );
      }

      const chargeAmount = toDec(charge.amount);
      const chargeBase = this.convertCurrency(
        chargeAmount,
        charge.currency,
        scenario.baseCurrency,
        fxMap,
        validationErrors
      );

      let allocatedMap: Map<string, Decimal>;
      try {
        allocatedMap = this.allocateChargePennyExact(
          chargeBase,
          scenario.baseCurrency,
          charge.allocationMethod,
          scenario.skuLines,
          merchTotalsBase
        );
      } catch (err) {
        validationErrors.push(
          `ALLOCATION_ERROR: Charge '${charge.name}': ${err instanceof Error ? err.message : String(err)}`
        );
        allocatedMap = new Map(scenario.skuLines.map((l) => [l.lineId, new Decimal(0)]));
      }

      for (const line of scenario.skuLines) {
        const lid = line.lineId;
        const amt = allocatedMap.get(lid) ?? new Decimal(0);
        const catMap = perLineCategoryAlloc.get(lid)!;
        const prevCat = catMap.get(charge.category) ?? new Decimal(0);
        catMap.set(charge.category, roundCurr(prevCat.add(amt), scenario.baseCurrency));

        if (CIF_CUSTOMS_ADDABLE_CATEGORIES.has(charge.category)) {
          perLinePreImport.set(
            lid,
            roundCurr((perLinePreImport.get(lid) ?? new Decimal(0)).add(amt), scenario.baseCurrency)
          );
          perLineCustomsAddableCif.set(
            lid,
            roundCurr(
              (perLineCustomsAddableCif.get(lid) ?? new Decimal(0)).add(amt),
              scenario.baseCurrency
            )
          );
          if (FOB_CUSTOMS_ADDABLE_CATEGORIES.has(charge.category)) {
            perLineCustomsAddableFob.set(
              lid,
              roundCurr(
                (perLineCustomsAddableFob.get(lid) ?? new Decimal(0)).add(amt),
                scenario.baseCurrency
              )
            );
          }
        } else {
          perLinePostImport.set(
            lid,
            roundCurr(
              (perLinePostImport.get(lid) ?? new Decimal(0)).add(amt),
              scenario.baseCurrency
            )
          );
        }
      }
    }

    // 4. Evaluate Tariff Rules, Customs Valuation, Duties, Excise, MPF, and VAT per SKU Line
    const skuResults: SKULineResult[] = [];
    const totalFixedOverhead = toDec(scenario.fixedOverheadAllocationBase || '0');

    let totalMerch = new Decimal(0);
    let totalCharges = new Decimal(0);
    let totalCustomsVal = new Decimal(0);
    let totalDuty = new Decimal(0);
    let totalExcise = new Decimal(0);
    let totalMpf = new Decimal(0);
    let totalVat = new Decimal(0);
    let totalRecVat = new Decimal(0);
    let totalNonRecVat = new Decimal(0);
    let totalEconLanded = new Decimal(0);
    let totalCashOutlay = new Decimal(0);
    let totalRevenue = new Decimal(0);

    for (const line of scenario.skuLines) {
      const lid = line.lineId;
      const qty = toDec(line.quantity);
      const merchBase = merchTotalsBase.get(lid) ?? new Decimal(0);
      const preImportBase = perLinePreImport.get(lid) ?? new Decimal(0);
      const postImportBase = perLinePostImport.get(lid) ?? new Decimal(0);

      const { rule, errors: ruleErrors } = this.ruleRegistry.findApplicableRule(
        scenario.destinationCountry,
        line.hsCode,
        scenario.originCountry,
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

        if (rule.customsValuationBasis === CustomsValuationBasis.CIF) {
          customsValueBase = roundCurr(
            merchBase.add(perLineCustomsAddableCif.get(lid) ?? new Decimal(0)),
            scenario.baseCurrency
          );
        } else {
          customsValueBase = roundCurr(
            merchBase.add(perLineCustomsAddableFob.get(lid) ?? new Decimal(0)),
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
          const specificDutyOrig = qty.mul(toDec(rule.specificDutyPerUnit));
          const specificDutyBase = this.convertCurrency(
            specificDutyOrig,
            rule.specificDutyCurrency,
            scenario.baseCurrency,
            fxMap,
            validationErrors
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

      const recoverableVatBase = scenario.recoverableVat ? importVatBase : new Decimal(0);
      const nonRecoverableVatBase = scenario.recoverableVat ? new Decimal(0) : importVatBase;

      const economicLandedTotal = roundCurr(
        merchBase
          .add(preImportBase)
          .add(postImportBase)
          .add(customsDutyBase)
          .add(exciseTaxBase)
          .add(mpfFeeBase)
          .add(nonRecoverableVatBase),
        scenario.baseCurrency
      );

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
        quantity: qty.toString(),
        supplierMerchandiseTotalBase: fmtCurr(merchBase, scenario.baseCurrency),
        allocatedChargesByCategoryBase: allocatedChargesByCat,
        allocatedPreImportChargesBase: fmtCurr(preImportBase, scenario.baseCurrency),
        allocatedPostImportChargesBase: fmtCurr(postImportBase, scenario.baseCurrency),
        customsValueBase: fmtCurr(customsValueBase, scenario.baseCurrency),
        customsDutyBase: fmtCurr(customsDutyBase, scenario.baseCurrency),
        exciseTaxBase: fmtCurr(exciseTaxBase, scenario.baseCurrency),
        mpfFeeBase: fmtCurr(mpfFeeBase, scenario.baseCurrency),
        importVatBase: fmtCurr(importVatBase, scenario.baseCurrency),
        recoverableVatBase: fmtCurr(recoverableVatBase, scenario.baseCurrency),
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

      totalMerch = totalMerch.add(merchBase);
      totalCharges = totalCharges.add(preImportBase).add(postImportBase);
      totalCustomsVal = totalCustomsVal.add(customsValueBase);
      totalDuty = totalDuty.add(customsDutyBase);
      totalExcise = totalExcise.add(exciseTaxBase);
      totalMpf = totalMpf.add(mpfFeeBase);
      totalVat = totalVat.add(importVatBase);
      totalRecVat = totalRecVat.add(recoverableVatBase);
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

    // 8. Deterministic SHA-256 Audit Hash
    const hashPayload = {
      engine_version: LandedCostEngine.ENGINE_VERSION,
      scenario_id: scenario.scenarioId,
      calculation_date: scenario.calculationDate,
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
    const delayPenalty = roundCurr(new Decimal(expectedDelay).mul(dailyCost), scenario.baseCurrency);
    const riskAdjustedLanded = roundCurr(totalEconLanded.add(delayPenalty), scenario.baseCurrency);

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
        nonRecoverableVatBase: r.totalNonRecoverableVatBase,
        economicLandedCostBase: r.totalEconomicLandedCostBase,
        cashOutlayBase: r.totalCashOutlayBase,
        grossMarginPct: r.portfolioGrossMarginPct,
        riskBand: r.riskResult.riskBand,
        delayPenaltyBase: r.riskResult.expectedDelayPenaltyBase,
        riskAdjustedLandedCostBase: r.riskResult.riskAdjustedTotalLandedCostBase,
        deltaVsLowestEconomicBase: deltaVsBest,
        deterministicHash: r.deterministicHash,
      };
    });

    return {
      recommendedLowestLandedCostScenario: bestEconomic ? bestEconomic.scenarioId : null,
      recommendedLowestRiskAdjustedScenario: bestRiskAdj ? bestRiskAdj.scenarioId : null,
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
    }
  ): SensitivityRow[] {
    const baselineRes = this.engine.evaluateScenario(baseScenario);
    const baseLanded = toDec(baselineRes.totalEconomicLandedCostBase);
    const baseMargin = toDec(baselineRes.totalGrossMarginBase);
    const baseRiskAdj = toDec(baselineRes.riskResult.riskAdjustedTotalLandedCostBase);
    const curr = baseScenario.baseCurrency;

    const fxShock = toDec(params.fxShockPct);
    const freightShock = toDec(params.freightShockPct);
    const qtyShock = toDec(params.quantityShockPct);
    const priceShock = toDec(params.priceShockPct);

    const rows: SensitivityRow[] = [];

    // 1. FX Shock
    const shockedFx: FXRateEntry[] = baseScenario.fxRates.map((fx) => ({
      ...fx,
      rate: toDec(fx.rate).mul(new Decimal(1).add(fxShock)).toFixed(6, Decimal.ROUND_HALF_UP),
    }));
    const resFx = this.engine.evaluateScenario({ ...baseScenario, fxRates: shockedFx });
    const fxPctLabel = fxShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'fx_shock',
      parameter: `FX Rate ${fxShock.gte(0) ? '+' : ''}${fxPctLabel}%`,
      newEconomicLandedCost: resFx.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resFx.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resFx.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resFx.totalGrossMarginBase).sub(baseMargin), curr),
    });

    // 2. Main Freight Shock
    const shockedCharges = baseScenario.chargeLines.map((c) =>
      c.category === ChargeCategory.MAIN_FREIGHT
        ? {
            ...c,
            amount: fmtCurr(toDec(c.amount).mul(new Decimal(1).add(freightShock)), c.currency),
          }
        : c
    );
    const resFr = this.engine.evaluateScenario({ ...baseScenario, chargeLines: shockedCharges });
    const frPctLabel = freightShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'freight_shock',
      parameter: `Main Freight ${freightShock.gte(0) ? '+' : ''}${frPctLabel}%`,
      newEconomicLandedCost: resFr.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resFr.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resFr.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resFr.totalGrossMarginBase).sub(baseMargin), curr),
    });

    // 3. Shipment Quantity Shock
    const shockedSkusQty = baseScenario.skuLines.map((sku) => {
      const nextQty = Decimal.max(
        new Decimal(1),
        toDec(sku.quantity).mul(new Decimal(1).add(qtyShock)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      );
      return { ...sku, quantity: nextQty.toString() };
    });
    const resQty = this.engine.evaluateScenario({ ...baseScenario, skuLines: shockedSkusQty });
    const qtyPctLabel = qtyShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'quantity_shock',
      parameter: `Shipment Quantity ${qtyShock.gte(0) ? '+' : ''}${qtyPctLabel}%`,
      newEconomicLandedCost: resQty.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resQty.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resQty.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resQty.totalGrossMarginBase).sub(baseMargin), curr),
    });

    // 4. Selling Price Shock
    const shockedSkusPrice = baseScenario.skuLines.map((sku) => ({
      ...sku,
      targetSellingPriceBase: fmtCurr(
        toDec(sku.targetSellingPriceBase).mul(new Decimal(1).add(priceShock)),
        curr
      ),
    }));
    const resPrc = this.engine.evaluateScenario({ ...baseScenario, skuLines: shockedSkusPrice });
    const prcPctLabel = priceShock.mul(100).toDecimalPlaces(1).toString();
    rows.push({
      id: 'price_shock',
      parameter: `Selling Price ${priceShock.gte(0) ? '+' : ''}${prcPctLabel}%`,
      newEconomicLandedCost: resPrc.totalEconomicLandedCostBase,
      landedCostImpact: fmtCurr(toDec(resPrc.totalEconomicLandedCostBase).sub(baseLanded), curr),
      newGrossMargin: resPrc.totalGrossMarginBase,
      marginImpact: fmtCurr(toDec(resPrc.totalGrossMarginBase).sub(baseMargin), curr),
    });

    // 5. Route Delay Shock
    const resDly = this.engine.evaluateScenario({
      ...baseScenario,
      riskProfile: {
        ...baseScenario.riskProfile,
        leadTimeDaysP95: baseScenario.riskProfile.leadTimeDaysP95 + params.delayExtraDays,
      },
    });
    rows.push({
      id: 'delay_shock',
      parameter: `Route Delay +${params.delayExtraDays} Days (Risk-Adjusted)`,
      newEconomicLandedCost: resDly.riskResult.riskAdjustedTotalLandedCostBase,
      landedCostImpact: fmtCurr(
        toDec(resDly.riskResult.riskAdjustedTotalLandedCostBase).sub(baseRiskAdj),
        curr
      ),
      newGrossMargin: resDly.totalGrossMarginBase,
      marginImpact: fmtCurr(new Decimal(0), curr),
      marginNote: 'Impacts risk-adjusted holding cost',
    });

    return rows;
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
      'Line ID',
      'SKU Code',
      'HS Code',
      'Quantity',
      'Merchandise Total',
      'Pre-Import Charges',
      'Post-Import Charges',
      'Customs Value',
      'Customs Duty',
      'Excise Tax',
      'MPF Fee',
      'Import VAT',
      'Recoverable VAT',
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
          sku.lineId,
          sku.skuCode,
          sku.hsCode,
          sku.quantity,
          sku.supplierMerchandiseTotalBase,
          sku.allocatedPreImportChargesBase,
          sku.allocatedPostImportChargesBase,
          sku.customsValueBase,
          sku.customsDutyBase,
          sku.exciseTaxBase,
          sku.mpfFeeBase,
          sku.importVatBase,
          sku.recoverableVatBase,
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
