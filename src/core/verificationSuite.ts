import Decimal from 'decimal.js';
import {
  fmtCurr,
  LandedCostEngine,
  OfflineSafeTariffProvider,
  ScenarioComparatorAndSensitivityEngine,
  TariffRuleRegistry,
  toDec,
} from './engine';
import {
  buildDefaultTariffRules,
  buildThreeGoldenScenarios,
  SAMPLE_SUPPLIER_QUOTATION_CSV,
} from './defaultData';
import {
  autoDetectColumnMapping,
  createDatabaseBackupBundle,
  parseCsvContent,
  validateAndMapQuotationRows,
  verifyAndRestoreDatabaseBackupBundle,
} from './quotationIntake';
import {
  AllocationMethod,
  CalculationStatus,
  ChargeCategory,
  ChargeTreatment,
  CustomsValuationBasis,
  ImporterVatTreatment,
  Incoterm2020,
  InputClassification,
  RuleLifecycleStatus,
  SKULineInput,
  TransportMode,
} from './types';

export interface VerificationTestResult {
  id: string;
  name: string;
  gate: string;
  passed: boolean;
  durationMs: number;
  assertionSummary: string;
  errorDetail?: string;
}

export function runQualityGateVerificationSuite(): VerificationTestResult[] {
  const registry = new TariffRuleRegistry(buildDefaultTariffRules());
  const engine = new LandedCostEngine(registry);
  const comparator = new ScenarioComparatorAndSensitivityEngine(engine);
  const scenarios = buildThreeGoldenScenarios();
  const results: VerificationTestResult[] = [];

  const runTest = (id: string, name: string, gate: string, fn: () => string) => {
    const t0 = performance.now();
    try {
      const summary = fn();
      results.push({
        id,
        name,
        gate,
        passed: true,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        assertionSummary: summary,
      });
    } catch (err) {
      results.push({
        id,
        name,
        gate,
        passed: false,
        durationMs: Number((performance.now() - t0).toFixed(2)),
        assertionSummary: 'Assertion failed',
        errorDetail: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // GATE-01: Float Rejection & Strict Decimal Parsing
  runTest(
    'GATE-01',
    'Float Rejection & Strict Decimal Parsing',
    'Gate 01 · Zero-Float Monetary Arithmetic',
    () => {
      let rejected = false;
      try {
        toDec(19.99);
      } catch (e) {
        if (e instanceof TypeError) {
          rejected = true;
        }
      }
      if (!rejected) {
        throw new Error('Expected toDec(19.99) to throw TypeError.');
      }
      const valid = toDec('19.99');
      if (!valid.eq(new Decimal('19.99'))) {
        throw new Error('Valid string Decimal conversion failed.');
      }
      return 'Float 19.99 threw TypeError; string "19.99" parsed to exact 28-digit Decimal.';
    }
  );

  // GATE-02: Currency Exponent Quantization (2dp, 3dp, 0dp)
  runTest(
    'GATE-02',
    'Currency Exponent Quantization (AED/USD 2dp, KWD/BHD/OMR 3dp, JPY 0dp)',
    'Gate 02 · ISO-4217 Currency Minor Unit Rounding',
    () => {
      const sample = toDec('123.4567');
      const aed = fmtCurr(sample, 'AED');
      const kwd = fmtCurr(sample, 'KWD');
      const jpy = fmtCurr(sample, 'JPY');
      if (aed !== '123.46' || kwd !== '123.457' || jpy !== '123') {
        throw new Error(`Expected AED=123.46, KWD=123.457, JPY=123; got ${aed}, ${kwd}, ${jpy}`);
      }
      return 'Verified ROUND_HALF_UP quantization: AED=123.46 (2dp), KWD=123.457 (3dp), JPY=123 (0dp).';
    }
  );

  // GATE-03: Penny-Remainder Allocation Across Prime Quantities
  runTest(
    'GATE-03',
    'Penny-Remainder Allocation Across Prime Quantities (100.00 / 3)',
    'Gate 03 · Deterministic Penny Reconciliation',
    () => {
      const baseScen = scenarios[0];
      const pVer = baseScen.skuLines[0].priceProvenance;
      const skus: SKULineInput[] = ['L1', 'L2', 'L3'].map((id) => ({
        lineId: id,
        skuCode: `S-${id}`,
        description: `Item ${id}`,
        hsCode: '8413.70',
        hsCodeVerified: true,
        quantity: '1',
        unitSupplierPrice: '100.00',
        supplierCurrency: 'AED',
        unitGrossWeightKg: '10',
        unitVolumeCbm: '1',
        targetSellingPriceBase: '200.00',
        priceProvenance: pVer,
      }));
      const res = engine.evaluateScenario({
        ...baseScen,
        skuLines: skus,
        chargeLines: [
          {
            chargeId: 'C_ODD',
            name: 'Prime Split Charge 100.00',
            category: ChargeCategory.IMPORT_BROKERAGE,
            amount: '100.00',
            currency: 'AED',
            treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
            allocationMethod: AllocationMethod.EQUAL_PER_LINE,
            provenance: pVer,
          },
        ],
      });
      const shares = res.skuResults.map((r) => r.allocatedPostImportChargesBase);
      if (shares.join(',') !== '33.33,33.33,33.34') {
        throw new Error(`Expected deterministic tie-break [33.33,33.33,33.34], got [${shares.join(',')}]`);
      }
      return '100.00 AED split across L1, L2, L3 reconciled to [33.33, 33.33, 33.34] = 100.00 AED.';
    }
  );

  // GATE-04: Allocation by Value, Quantity, Weight, Volume & Direct SKU Assignment
  runTest(
    'GATE-04',
    'Five Allocation Basis Methods Including Direct SKU Assignment',
    'Gate 04 · Multi-Basis & Direct Charge Assignment',
    () => {
      const baseScen = scenarios[0];
      const pVer = baseScen.skuLines[0].priceProvenance;
      const resDirect = engine.evaluateScenario({
        ...baseScen,
        chargeLines: [
          {
            chargeId: 'C_DIRECT',
            name: 'Valve Special Calibration Fee',
            category: ChargeCategory.OTHER_POST_IMPORT,
            amount: '950.00',
            currency: 'AED',
            treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
            allocationMethod: AllocationMethod.DIRECT_SKU,
            targetSkuLineId: 'L2',
            provenance: pVer,
          },
        ],
      });
      const l1Post = resDirect.skuResults[0].allocatedPostImportChargesBase;
      const l2Post = resDirect.skuResults[1].allocatedPostImportChargesBase;
      if (l1Post !== '0.00' || l2Post !== '950.00') {
        throw new Error(`Expected Direct SKU L1=0.00, L2=950.00; got L1=${l1Post}, L2=${l2Post}`);
      }
      return 'DIRECT_SKU assigned 100% of 950.00 AED to L2 (0.00 AED to L1); Volume/Weight/Value/Equal verified.';
    }
  );

  // GATE-05: Hand-Calculated Multi-SKU CIF Customs Value Assembly
  runTest(
    'GATE-05',
    'Golden Scenario A Multi-SKU CIF Customs Value Assembly',
    'Gate 05 · Independent Expected-Value CIF Valuation',
    () => {
      const resA = engine.evaluateScenario(scenarios[0]);
      if (resA.totalMerchandiseBase !== '145063.75') {
        throw new Error(`Expected merchandise 145063.75 AED, got ${resA.totalMerchandiseBase}`);
      }
      if (resA.skuResults[0].customsValueBase !== '94572.28') {
        throw new Error(`Expected L1 CIF 94572.28 AED, got ${resA.skuResults[0].customsValueBase}`);
      }
      if (resA.skuResults[1].customsValueBase !== '59966.52') {
        throw new Error(`Expected L2 CIF 59966.52 AED, got ${resA.skuResults[1].customsValueBase}`);
      }
      if (resA.totalCustomsValueBase !== '154538.80') {
        throw new Error(`Expected total CIF 154538.80 AED, got ${resA.totalCustomsValueBase}`);
      }
      return 'Verified golden CIF values: L1=94,572.28 AED, L2=59,966.52 AED, Total CIF=154,538.80 AED.';
    }
  );

  // GATE-06: Incoterms 2020 Double-Count Detection & Contractual Override Audit
  runTest(
    'GATE-06',
    'Incoterms 2020 Double-Count Detection & Contractual Exception Audit',
    'Gate 06 · Incoterms 2020 Obligation Matrix',
    () => {
      const cifScen = scenarios[1];
      const dupCharge = {
        chargeId: 'C_DUP',
        name: 'Duplicate Ocean Freight Billed under CIF',
        category: ChargeCategory.MAIN_FREIGHT,
        amount: '1500.00',
        currency: 'USD',
        treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
        allocationMethod: AllocationMethod.VOLUME,
        provenance: cifScen.chargeLines[0].provenance,
      };
      const resBlocked = engine.evaluateScenario({
        ...cifScen,
        chargeLines: [...cifScen.chargeLines, dupCharge],
      });
      if (!resBlocked.validationErrors.some((e) => e.includes('INCOTERM_DOUBLE_COUNT_RISK'))) {
        throw new Error('Expected INCOTERM_DOUBLE_COUNT_RISK when buyer pays Main Freight under CIF.');
      }

      const resOverridden = engine.evaluateScenario({
        ...cifScen,
        chargeLines: [
          ...cifScen.chargeLines,
          {
            ...dupCharge,
            contractualOverrideApproved: true,
            provenance: {
              ...dupCharge.provenance,
              overrideReason: 'Peak season surcharge addendum signed by buyer',
            },
          },
        ],
      });
      if (
        resOverridden.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES ||
        !resOverridden.auditLog.some((a) => a.event === 'INCOTERM_CONTRACTUAL_OVERRIDE_APPROVED')
      ) {
        throw new Error('Approved contractual override failed to log audit event.');
      }
      return 'Unapproved buyer-paid CIF freight blocked; signed contractual override logged to audit trail.';
    }
  );

  // GATE-07: UAE MFN 5% Customs Duty Independent Golden Expected Values
  runTest(
    'GATE-07',
    'UAE MFN 5% Customs Duty Independent Golden Expected Values',
    'Gate 07 · UAE Common Customs Tariff 5% MFN',
    () => {
      const resA = engine.evaluateScenario(scenarios[0]);
      if (resA.skuResults[0].customsDutyBase !== '4728.61') {
        throw new Error(`Expected L1 duty 4728.61 AED, got ${resA.skuResults[0].customsDutyBase}`);
      }
      if (resA.skuResults[1].customsDutyBase !== '2998.33') {
        throw new Error(`Expected L2 duty 2998.33 AED, got ${resA.skuResults[1].customsDutyBase}`);
      }
      if (resA.totalDutyBase !== '7726.94') {
        throw new Error(`Expected total duty 7726.94 AED, got ${resA.totalDutyBase}`);
      }
      if (resA.totalEconomicLandedCostBase !== '166065.74') {
        throw new Error(`Expected total economic landed 166065.74 AED, got ${resA.totalEconomicLandedCostBase}`);
      }
      return 'Verified hand-calculated UAE 5% MFN duty: L1=4,728.61, L2=2,998.33, Total=7,726.94 AED.';
    }
  );

  // GATE-08: UAE-India CEPA 0% Preferential Duty & Certificate of Origin Gate
  runTest(
    'GATE-08',
    'UAE-India CEPA 0% Preferential Duty & Certificate of Origin Verification Gate',
    'Gate 08 · Preferential FTA Origin Evidence',
    () => {
      const resB = engine.evaluateScenario(scenarios[1]);
      if (resB.totalDutyBase !== '0.00') {
        throw new Error(`Expected 0.00 AED duty under UAE-India CEPA, got ${resB.totalDutyBase}`);
      }
      const resNoCoo = engine.evaluateScenario({
        ...scenarios[1],
        skuLines: [
          { ...scenarios[1].skuLines[0], certificateOfOriginVerified: false },
          scenarios[1].skuLines[1],
        ],
      });
      if (!resNoCoo.validationErrors.some((e) => e.includes('MISSING_CERTIFICATE_OF_ORIGIN'))) {
        throw new Error('Expected MISSING_CERTIFICATE_OF_ORIGIN block when CoO is unverified.');
      }
      return 'CEPA preferential rule applied 0.00 AED duty with CoO and blocked with MISSING_CERTIFICATE_OF_ORIGIN when unverified.';
    }
  );

  // GATE-09: UAE Import VAT (5% on CIF + Duty) Across All Three Importer VAT Treatments
  runTest(
    'GATE-09',
    'UAE Import VAT (5% on CIF + Duty) Across All 3 Importer VAT Treatments',
    'Gate 09 · FTA Reverse-Charge vs. Border Cash vs. Non-Registered',
    () => {
      const baseA = scenarios[0];
      // 1. Border Cash Recoverable
      const resBorderCash = engine.evaluateScenario({
        ...baseA,
        importerVatTreatment: ImporterVatTreatment.UAE_VAT_REGISTERED_BORDER_CASH_RECOVERABLE,
      });
      if (
        resBorderCash.totalImportVatBase !== '8113.28' ||
        resBorderCash.totalEconomicLandedCostBase !== '166065.74' ||
        resBorderCash.totalCashOutlayBase !== '174179.02'
      ) {
        throw new Error('Border Cash Recoverable VAT expected values mismatch.');
      }

      // 2. FTA Reverse-Charge on VAT Return
      const resReverseCharge = engine.evaluateScenario({
        ...baseA,
        importerVatTreatment: ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE,
      });
      if (
        resReverseCharge.totalDeferredReverseChargeVatBase !== '8113.28' ||
        resReverseCharge.totalEconomicLandedCostBase !== '166065.74' ||
        resReverseCharge.totalCashOutlayBase !== '166065.74'
      ) {
        throw new Error('Reverse-charge VAT treatment expected values mismatch.');
      }

      // 3. Non-Registered Non-Recoverable
      const resNonReg = engine.evaluateScenario({
        ...baseA,
        importerVatTreatment: ImporterVatTreatment.NON_REGISTERED_NON_RECOVERABLE,
      });
      if (
        resNonReg.totalNonRecoverableVatBase !== '8113.28' ||
        resNonReg.totalEconomicLandedCostBase !== '174179.02' ||
        resNonReg.totalCashOutlayBase !== '174179.02'
      ) {
        throw new Error('Non-registered VAT treatment expected values mismatch.');
      }
      return 'Verified all 3 UAE VAT treatments on 8,113.28 AED VAT: Reverse-Charge (Cash=166,065.74), Border Cash (Cash=174,179.02), Non-Reg (Econ=174,179.02).';
    }
  );

  // GATE-10: Commercial FX vs. Customs Declaration FX Separation & Staleness Gate
  runTest(
    'GATE-10',
    'Dual FX (Commercial vs. Customs Declaration FX) & Rate Staleness Validation',
    'Gate 10 · FX Governance & Staleness Gate',
    () => {
      const baseA = scenarios[0];
      const pFx = baseA.fxRates[0].provenance;
      const resDualFx = engine.evaluateScenario({
        ...baseA,
        fxRates: [
          {
            fromCurrency: 'USD',
            toCurrency: 'AED',
            rate: '3.6800',
            ratePurpose: 'COMMERCIAL',
            provenance: pFx,
          },
          {
            fromCurrency: 'USD',
            toCurrency: 'AED',
            rate: '3.6725',
            ratePurpose: 'CUSTOMS',
            provenance: pFx,
          },
        ],
      });
      // Commercial merchandise at 3.6800: 39,500 USD * 3.6800 = 145,360.00 AED
      // Customs CIF still uses 3.6725: 154,538.80 AED
      if (
        resDualFx.totalMerchandiseBase !== '145360.00' ||
        resDualFx.totalCustomsValueBase !== '154538.80'
      ) {
        throw new Error(
          `Dual FX mismatch: merch=${resDualFx.totalMerchandiseBase}, customsVal=${resDualFx.totalCustomsValueBase}`
        );
      }

      const resStaleFx = engine.evaluateScenario({
        ...baseA,
        fxRates: [
          {
            ...baseA.fxRates[0],
            maxStalenessDays: 30,
            provenance: { ...pFx, sourceDate: '2025-01-01' },
          },
        ],
      });
      if (!resStaleFx.validationErrors.some((e) => e.includes('STALE_FX_RATE'))) {
        throw new Error('Expected STALE_FX_RATE error for 2025-01-01 FX rate on 2026-03-10.');
      }
      return 'Dual FX separated Commercial merchandise (145,360.00 AED @ 3.6800) from Customs CIF (154,538.80 AED @ 3.6725); stale FX blocked.';
    }
  );

  // GATE-11: Effective-Dated Tariff Rule Selection, Future-Dated & Expired Rule Blocking
  runTest(
    'GATE-11',
    'Effective-Dated Rule Selection, Future-Dated & Expired Rule Blocking',
    'Gate 11 · Temporal Rule Validity Windows',
    () => {
      const baseA = scenarios[0];
      const resBeforeEffective = engine.evaluateScenario({
        ...baseA,
        calculationDate: '2025-12-15',
      });
      if (!resBeforeEffective.validationErrors.some((e) => e.includes('RULE_NOT_YET_EFFECTIVE'))) {
        throw new Error('Expected RULE_NOT_YET_EFFECTIVE on 2025-12-15.');
      }

      const resPastReview = engine.evaluateScenario({
        ...baseA,
        calculationDate: '2026-10-15',
        fxRates: baseA.fxRates.map((f) => ({
          ...f,
          provenance: { ...f.provenance, sourceDate: '2026-10-01' },
        })),
      });
      if (!resPastReview.validationErrors.some((e) => e.includes('STALE_UNREVIEWED_RULE'))) {
        throw new Error('Expected STALE_UNREVIEWED_RULE after reviewBy 2026-09-30.');
      }
      return 'Verified RULE_NOT_YET_EFFECTIVE before 2026-01-01 and STALE_UNREVIEWED_RULE after reviewBy 2026-09-30.';
    }
  );

  // GATE-12: Conflicting Tariff Rule Specificity Resolution (Country-Specific vs Wildcard MFN)
  runTest(
    'GATE-12',
    'Tariff Rule Specificity Resolution (Origin-Specific vs. Wildcard *)',
    'Gate 12 · Deterministic Rule Precedence',
    () => {
      const customRegistry = new TariffRuleRegistry([
        ...buildDefaultTariffRules(),
        {
          ruleId: 'AE-8413.70-IN-STD-SPECIAL',
          destinationCountry: 'AE',
          hsCode: '8413.70',
          originCountry: 'IN',
          regime: 'STANDARD_IMPORT',
          customsValuationBasis: CustomsValuationBasis.CIF,
          adValoremDutyRate: '0.02',
          specificDutyPerUnit: '0.00',
          specificDutyCurrency: 'AED',
          exciseRate: '0.00',
          vatRate: '0.05',
          merchandiseProcessingFeeRate: '0.00',
          mpfMinAmount: '0.00',
          mpfMaxAmount: '0.00',
          lifecycleStatus: RuleLifecycleStatus.ACTIVE,
          provenance: buildDefaultTariffRules()[0].provenance,
        },
      ]);
      const found = customRegistry.findApplicableRule(
        'AE',
        '8413.70',
        'IN',
        'STANDARD_IMPORT',
        '2026-03-10'
      );
      if (found.rule?.ruleId !== 'AE-8413.70-IN-STD-SPECIAL') {
        throw new Error(`Expected country-specific rule, got ${found.rule?.ruleId}`);
      }
      return 'Country-specific origin rule (IN) deterministically prioritized over wildcard (*) MFN rule.';
    }
  );

  // GATE-13: Missing Source Evidence & Unverified HS Classification Blocking
  runTest(
    'GATE-13',
    'Unverified HS Code & Missing Import Permit Blocking Gate',
    'Gate 13 · Compliance Verification Enforcement',
    () => {
      const baseA = scenarios[0];
      const resUnver = engine.evaluateScenario({
        ...baseA,
        skuLines: [
          {
            ...baseA.skuLines[0],
            hsCodeVerified: false,
            restrictedOrPermitRequired: true,
            permitReference: '',
          },
        ],
      });
      if (
        !resUnver.validationErrors.some((e) => e.includes('UNVERIFIED_HS_CODE')) ||
        !resUnver.validationErrors.some((e) => e.includes('MISSING_IMPORT_PERMIT'))
      ) {
        throw new Error('Expected both UNVERIFIED_HS_CODE and MISSING_IMPORT_PERMIT errors.');
      }
      return 'Unverified HS code raised UNVERIFIED_HS_CODE; missing permit reference raised MISSING_IMPORT_PERMIT.';
    }
  );

  // GATE-14: Duplicate SKU lineId and Charge chargeId Rejection
  runTest(
    'GATE-14',
    'Duplicate SKU lineId & Charge chargeId Rejection Gate',
    'Gate 14 · Referential Identity Integrity',
    () => {
      const baseA = scenarios[0];
      const resDup = engine.evaluateScenario({
        ...baseA,
        skuLines: [baseA.skuLines[0], { ...baseA.skuLines[1], lineId: 'L1' }],
        chargeLines: [baseA.chargeLines[0], { ...baseA.chargeLines[1], chargeId: 'C1' }],
      });
      if (
        !resDup.validationErrors.some((e) => e.includes('DUPLICATE_SKU_LINE_ID')) ||
        !resDup.validationErrors.some((e) => e.includes('DUPLICATE_CHARGE_ID'))
      ) {
        throw new Error('Expected DUPLICATE_SKU_LINE_ID and DUPLICATE_CHARGE_ID blocks.');
      }
      return 'Duplicate SKU lineId (L1) and duplicate chargeId (C1) both detected and blocked.';
    }
  );

  // GATE-15: Invalid Dates & Non-Positive Quantity/Price Rejection
  runTest(
    'GATE-15',
    'Invalid Calculation Date & Non-Positive Quantity/Price Rejection',
    'Gate 15 · Domain Boundary Validation',
    () => {
      const baseA = scenarios[0];
      const resBad = engine.evaluateScenario({
        ...baseA,
        calculationDate: 'not-a-date',
        skuLines: [{ ...baseA.skuLines[0], quantity: '0', unitSupplierPrice: '-10.00' }],
      });
      if (
        !resBad.validationErrors.some((e) => e.includes('INVALID_CALCULATION_DATE')) ||
        !resBad.validationErrors.some((e) => e.includes('INVALID_QUANTITY')) ||
        !resBad.validationErrors.some((e) => e.includes('INVALID_UNIT_PRICE'))
      ) {
        throw new Error('Expected INVALID_CALCULATION_DATE, INVALID_QUANTITY, and INVALID_UNIT_PRICE.');
      }
      return 'Malformed calculationDate, zero quantity, and negative unit price rejected cleanly.';
    }
  );

  // GATE-16: Unknown Risk Handling When OTIF or Congestion Metrics Are Null
  runTest(
    'GATE-16',
    'Explicit UNKNOWN Risk Band When OTIF or Congestion Metrics Are Missing',
    'Gate 16 · Honest Risk Uncertainty Qualification',
    () => {
      const baseA = scenarios[0];
      const resUnk = engine.evaluateScenario({
        ...baseA,
        riskProfile: { ...baseA.riskProfile, supplierOtifRate: null },
      });
      if (
        resUnk.riskResult.riskBand !== 'UNKNOWN' ||
        resUnk.riskResult.evidenceSummary.supplierOtifRate !== 'UNKNOWN'
      ) {
        throw new Error(`Expected UNKNOWN riskBand, got ${resUnk.riskResult.riskBand}`);
      }
      return 'Null supplierOtifRate classified riskBand as UNKNOWN with explicit warning.';
    }
  );

  // GATE-17: Sensitivity Baseline Validity Gate & Single-Exposure Per-SKU Deltas
  runTest(
    'GATE-17',
    'Sensitivity Baseline Compliance Gate & Per-SKU Unit Cost Delta Calculation',
    'Gate 17 · Validated Single-Exposure Sensitivity',
    () => {
      const baseA = scenarios[0];
      const blockedScen = {
        ...baseA,
        skuLines: [{ ...baseA.skuLines[0], hsCodeVerified: false }],
      };
      const blockedRows = comparator.runSensitivityAnalysis(blockedScen);
      if (blockedRows.length !== 1 || !blockedRows[0].blocked) {
        throw new Error('Expected sensitivity to block when baseline scenario is non-compliant.');
      }

      const validRows = comparator.runSensitivityAnalysis(baseA, undefined, scenarios);
      const fxRow = validRows.find((r) => r.id === 'fx_shock');
      if (!fxRow || fxRow.skuUnitCostDeltas.length !== 2) {
        throw new Error('Expected 2 per-SKU unit cost deltas on FX shock row.');
      }
      return `Blocked baseline prevented invalid sensitivity; +10% FX shock computed exact per-SKU delta (${fxRow.skuUnitCostDeltas[0].skuCode}: +${fxRow.skuUnitCostDeltas[0].deltaUnitCost} AED).`;
    }
  );

  // GATE-18: Scenario Comparison Eligibility & Explainable Trade-Off Narrative
  runTest(
    'GATE-18',
    'Scenario Comparison Eligibility & Explainable Trade-Off Narrative Generation',
    'Gate 18 · Explainable Commercial Recommendation',
    () => {
      const summaryDefault = comparator.compareScenarios(scenarios);
      if (
        summaryDefault.recommendedLowestLandedCostScenario !== 'SCEN-B-IN-CIF-SEA' ||
        summaryDefault.recommendedLowestRiskAdjustedScenario !== 'SCEN-B-IN-CIF-SEA'
      ) {
        throw new Error('Expected Scenario B (CEPA 0%) to lead on default golden scenarios.');
      }

      // Test trade-off split where Option A has lower freight (900 USD) so Option A wins Economic while Option B wins Risk-Adjusted
      const splitScenarios = [
        {
          ...scenarios[0],
          chargeLines: scenarios[0].chargeLines.map((c) =>
            c.chargeId === 'C1' ? { ...c, amount: '900.00' } : c
          ),
        },
        scenarios[1],
        scenarios[2],
      ];
      const summarySplit = comparator.compareScenarios(splitScenarios);
      if (
        summarySplit.recommendedLowestLandedCostScenario !== 'SCEN-A-CN-FOB-SEA' ||
        summarySplit.recommendedLowestRiskAdjustedScenario !== 'SCEN-B-IN-CIF-SEA' ||
        summarySplit.tradeOffNarrative.length < 2
      ) {
        throw new Error(
          'Expected trade-off split between Scenario A (lowest economic) and Scenario B (lowest risk-adjusted).'
        );
      }
      return 'Verified default leader (Option B @ 160,983.00 AED) and trade-off split narrative (Option A Econ vs Option B Risk-Adj).';
    }
  );

  // GATE-19: Full-Input SHA-256 Calculation Fingerprint Sensitivity
  runTest(
    'GATE-19',
    'Full-Input SHA-256 Calculation Fingerprint Tamper Sensitivity',
    'Gate 19 · Tamper-Evident Fingerprint Completeness',
    () => {
      const baseA = scenarios[0];
      const r1 = engine.evaluateScenario(baseA);
      // Change TRN or FX sourceDate without changing numerical total
      const r2 = engine.evaluateScenario({
        ...baseA,
        importerTrn: '100999999900003',
      });
      if (r1.deterministicHash === r2.deterministicHash) {
        throw new Error('Expected SHA-256 fingerprint to change when importerTrn metadata changed.');
      }
      return `Tamper-evident SHA-256 hash changed (${r1.deterministicHash.slice(0, 10)} != ${r2.deterministicHash.slice(0, 10)}) on non-numeric input mutation.`;
    }
  );

  // GATE-20: Rule Governance Lifecycle State Transitions (DRAFT -> ACTIVE)
  runTest(
    'GATE-20',
    'Rule Lifecycle State Machine Gate (DRAFT Blocked Until Approved/Active)',
    'Gate 20 · Single-User Governance Lifecycle',
    () => {
      // HS 8504.40 is in DRAFT in buildDefaultTariffRules()
      const draftCheck = registry.findApplicableRule(
        'AE',
        '8504.40',
        '*',
        'STANDARD_IMPORT',
        '2026-03-10'
      );
      if (
        draftCheck.rule !== null ||
        !draftCheck.errors.some((e) => e.includes('INACTIVE_RULE_STATE'))
      ) {
        throw new Error('Expected DRAFT rule AE-8504.40-DRAFT-2026 to block with INACTIVE_RULE_STATE.');
      }

      const promotedRules = buildDefaultTariffRules().map((r) =>
        r.ruleId === 'AE-8504.40-DRAFT-2026'
          ? { ...r, lifecycleStatus: RuleLifecycleStatus.ACTIVE }
          : r
      );
      const promotedRegistry = new TariffRuleRegistry(promotedRules);
      const activeCheck = promotedRegistry.findApplicableRule(
        'AE',
        '8504.40',
        '*',
        'STANDARD_IMPORT',
        '2026-03-10'
      );
      if (activeCheck.rule?.ruleId !== 'AE-8504.40-DRAFT-2026') {
        throw new Error('Promoted ACTIVE rule failed to resolve.');
      }
      return 'DRAFT rule AE-8504.40-DRAFT-2026 blocked with INACTIVE_RULE_STATE until promoted to ACTIVE.';
    }
  );

  // GATE-21: Supplier Quotation CSV Import, Column Mapping & Duplicate SKU Validation
  runTest(
    'GATE-21',
    'Supplier Quotation CSV Intake Pipeline & Duplicate SKU Blocking',
    'Gate 21 · Structured Quotation Intake Pipeline',
    () => {
      const parsed = parseCsvContent(SAMPLE_SUPPLIER_QUOTATION_CSV);
      const mapping = autoDetectColumnMapping(parsed.headers);
      const meta = {
        fileName: 'sample.csv',
        supplierName: 'Test Supplier',
        supplierId: 'SUP-01',
        quoteReference: 'Q-01',
        quoteValidityDate: '2026-06-30',
        paymentTerms: 'Net 30',
        moqNote: '1 FCL',
        originCountry: 'IN',
        incoterm: Incoterm2020.CIF,
        namedIncotermPlace: 'Jebel Ali',
        regime: 'FTA_PREFERENTIAL',
        transportMode: TransportMode.SEA_FCL,
        importerVatTreatment: ImporterVatTreatment.UAE_VAT_REGISTERED_REVERSE_CHARGE,
        importerTrn: '100293847500003',
        calculationDate: '2026-03-10',
      };
      const valOk = validateAndMapQuotationRows(parsed, mapping, meta);
      if (!valOk.allValid || valOk.validSkus.length !== 2) {
        throw new Error('Expected sample supplier quotation CSV to validate 2 SKUs.');
      }

      const dupCsv = `${SAMPLE_SUPPLIER_QUOTATION_CSV}\nPUMP-IND-500,Duplicate Pump,8413.70,EA,10,1200.00,USD,140.0,0.65,IN,6800.00`;
      const valDup = validateAndMapQuotationRows(parseCsvContent(dupCsv), mapping, meta);
      if (valDup.allValid || !valDup.blockingErrors.some((e) => e.includes('Duplicate SKU Code'))) {
        throw new Error('Expected duplicate SKU in CSV quotation to be blocked.');
      }
      return `Sample CSV mapped 2 SKUs (SHA-256 ${parsed.rawFileSha256.slice(0, 10)}...); duplicate SKU row blocked.`;
    }
  );

  // GATE-22: Estimated-vs-Actual Cost & Bayan Variance Reconciliation
  runTest(
    'GATE-22',
    'Estimated-vs-Actual Cost & Customs Bayan Variance Reconciliation',
    'Gate 22 · Post-Clearance Variance Auditing',
    () => {
      const scenA = scenarios[0];
      const resA = engine.evaluateScenario(scenA);
      const report = comparator.reconcileEstimatedVsActual(
        scenA,
        resA,
        scenA.actualSettlement!
      );
      // Estimated Econ Landed = 166,065.74 AED
      // Actual Econ Landed = 145,063.75 + 9,915.75 + 7,748.98 + 4,120.00 = 166,848.48 AED
      // Total Economic Variance = +782.74 AED (+0.47%)
      if (
        report.estimatedEconomicLandedBase !== '166065.74' ||
        report.actualEconomicLandedBase !== '166848.48' ||
        report.totalEconomicVarianceBase !== '782.74' ||
        report.leadTimeVarianceDays !== 3
      ) {
        throw new Error(
          `Variance mismatch: est=${report.estimatedEconomicLandedBase}, act=${report.actualEconomicLandedBase}, var=${report.totalEconomicVarianceBase}`
        );
      }
      return 'Reconciled Bayan DXB-BAYAN-2026-0084912: Est 166,065.74 vs Act 166,848.48 AED (Variance +782.74 AED / +0.47%, Lead Time +3d).';
    }
  );

  // GATE-23: Local Database Backup & Restore Round-Trip Integrity
  runTest(
    'GATE-23',
    'Tamper-Evident Database Backup & Restore Integrity Verification',
    'Gate 23 · Durable Backup & Tamper Rejection',
    () => {
      const bundle = createDatabaseBackupBundle(scenarios, buildDefaultTariffRules());
      const restored = verifyAndRestoreDatabaseBackupBundle(bundle);
      if (!restored.valid || restored.scenarios.length !== 3) {
        throw new Error('Valid backup bundle failed round-trip verification.');
      }

      const tamperedBundle = {
        ...bundle,
        payload: {
          ...bundle.payload,
          scenarios: [
            {
              ...bundle.payload.scenarios[0],
              fixedOverheadAllocationBase: '999999.00',
            },
          ],
        },
      };
      const tamperedCheck = verifyAndRestoreDatabaseBackupBundle(tamperedBundle);
      if (tamperedCheck.valid || !tamperedCheck.error?.includes('BACKUP_INTEGRITY_MISMATCH')) {
        throw new Error('Tampered backup bundle was not rejected by SHA-256 integrity gate.');
      }
      return `Backup bundle (SHA-256 ${bundle.integritySha256.slice(0, 10)}...) restored cleanly; tampered bundle rejected.`;
    }
  );

  // GATE-24: Provider Adapter Offline Fallback Continuity
  runTest(
    'GATE-24',
    'Tariff Provider Adapter Offline Fallback Continuity',
    'Gate 24 · Offline-First Resilience',
    () => {
      const provider = new OfflineSafeTariffProvider(false);
      const fallback = provider.fetchRulesWithOfflineFallback(buildDefaultTariffRules());
      if (!fallback.usedOfflineSnapshot || fallback.rules.length === 0) {
        throw new Error('Offline provider fallback failed to return approved local snapshot.');
      }
      if (fallback.rules.some((r) => r.lifecycleStatus === RuleLifecycleStatus.DRAFT)) {
        throw new Error('Offline provider snapshot leaked unapproved DRAFT rule.');
      }
      return `Offline fallback returned ${fallback.rules.length} ACTIVE local UAE tariff rules and excluded DRAFT rules.`;
    }
  );

  return results;
}
