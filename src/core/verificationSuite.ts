import Decimal from 'decimal.js';
import {
  LandedCostEngine,
  ScenarioComparatorAndSensitivityEngine,
  TariffRuleRegistry,
  toDec,
} from './engine';
import { buildDefaultTariffRules, buildThreeGoldenScenarios } from './defaultData';
import {
  AllocationMethod,
  CalculationStatus,
  ChargeCategory,
  ChargeTreatment,
  SKULineInput,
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

  // Gate 01: Float Rejection Gate
  runTest(
    'GATE-01',
    'Float Rejection Gate',
    'Invariant 1 · Strict Decimal Arithmetic',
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
      return 'Float 19.99 threw TypeError; string "19.99" parsed to exact Decimal.';
    }
  );

  // Gate 02: Penny-Exact Allocation Reconciliation
  runTest(
    'GATE-02',
    'Penny-Exact Allocation Reconciliation',
    'Invariant 4 · Exact Remainder Assignment',
    () => {
      const baseScen = scenarios[0];
      const pVer = baseScen.skuLines[0].priceProvenance;
      const skus: SKULineInput[] = [
        {
          lineId: 'L1',
          skuCode: 'S1',
          description: 'Item 1',
          hsCode: '8413.70',
          hsCodeVerified: true,
          quantity: '1',
          unitSupplierPrice: '100',
          supplierCurrency: 'AED',
          unitGrossWeightKg: '10',
          unitVolumeCbm: '1',
          targetSellingPriceBase: '200',
          priceProvenance: pVer,
        },
        {
          lineId: 'L2',
          skuCode: 'S2',
          description: 'Item 2',
          hsCode: '8413.70',
          hsCodeVerified: true,
          quantity: '1',
          unitSupplierPrice: '100',
          supplierCurrency: 'AED',
          unitGrossWeightKg: '10',
          unitVolumeCbm: '1',
          targetSellingPriceBase: '200',
          priceProvenance: pVer,
        },
        {
          lineId: 'L3',
          skuCode: 'S3',
          description: 'Item 3',
          hsCode: '8413.70',
          hsCodeVerified: true,
          quantity: '1',
          unitSupplierPrice: '100',
          supplierCurrency: 'AED',
          unitGrossWeightKg: '10',
          unitVolumeCbm: '1',
          targetSellingPriceBase: '200',
          priceProvenance: pVer,
        },
      ];
      const res = engine.evaluateScenario({
        ...baseScen,
        skuLines: skus,
        chargeLines: [
          {
            chargeId: 'C_ODD',
            name: 'Odd Charge 100.00',
            category: ChargeCategory.IMPORT_BROKERAGE,
            amount: '100.00',
            currency: 'AED',
            treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
            allocationMethod: AllocationMethod.EQUAL_PER_LINE,
            provenance: pVer,
          },
        ],
      });
      const shares = res.skuResults.map((r) => r.allocatedPostImportChargesBase).sort();
      const total = res.skuResults.reduce(
        (acc, r) => acc.add(toDec(r.allocatedPostImportChargesBase)),
        new Decimal(0)
      );
      if (!total.eq(new Decimal('100.00'))) {
        throw new Error(`Expected sum 100.00, got ${total.toFixed(2)}`);
      }
      if (shares.join(',') !== '33.33,33.33,33.34') {
        throw new Error(`Expected [33.33, 33.33, 33.34], got [${shares.join(', ')}]`);
      }
      return '100.00 AED split equally across 3 lines reconciled to [33.33, 33.33, 33.34] = 100.00.';
    }
  );

  // Gate 03: Fail-Visibly on Missing or Stale Tariff Rule
  runTest(
    'GATE-03',
    'Missing & Expired Tariff Rule Compliance Gate',
    'Invariant 3 · Fail-Visibly Governance',
    () => {
      const baseScen = scenarios[0];
      const pVer = baseScen.skuLines[0].priceProvenance;

      const resMissing = engine.evaluateScenario({
        ...baseScen,
        skuLines: [
          {
            lineId: 'L1',
            skuCode: 'S_UNK',
            description: 'Unknown Item',
            hsCode: '1234.56',
            hsCodeVerified: true,
            quantity: '10',
            unitSupplierPrice: '100',
            supplierCurrency: 'USD',
            unitGrossWeightKg: '5',
            unitVolumeCbm: '0.1',
            targetSellingPriceBase: '500',
            priceProvenance: pVer,
          },
        ],
      });
      if (
        resMissing.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES ||
        !resMissing.validationErrors.some((e) => e.includes('MISSING_RULE'))
      ) {
        throw new Error('Missing HS code failed to block with MISSING_RULE.');
      }

      const resStale = engine.evaluateScenario({
        ...baseScen,
        skuLines: [
          {
            lineId: 'L1',
            skuCode: 'S_STALE',
            description: 'Stale Item',
            hsCode: '9999.99',
            hsCodeVerified: true,
            quantity: '10',
            unitSupplierPrice: '100',
            supplierCurrency: 'USD',
            unitGrossWeightKg: '5',
            unitVolumeCbm: '0.1',
            targetSellingPriceBase: '500',
            priceProvenance: pVer,
          },
        ],
      });
      if (
        resStale.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES ||
        !resStale.validationErrors.some((e) => e.includes('STALE_EXPIRED_RULE'))
      ) {
        throw new Error('Expired HS 9999.99 failed to block with STALE_EXPIRED_RULE.');
      }
      return 'Unknown HS 1234.56 raised MISSING_RULE; expired HS 9999.99 raised STALE_EXPIRED_RULE.';
    }
  );

  // Gate 04: Unverified HS Code Blocked
  runTest(
    'GATE-04',
    'Unverified HS Code Blocking Gate',
    'Invariant 3 · Trade Compliance Verification',
    () => {
      const baseScen = scenarios[0];
      const res = engine.evaluateScenario({
        ...baseScen,
        skuLines: [{ ...baseScen.skuLines[0], hsCodeVerified: false }],
      });
      if (
        res.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES ||
        !res.validationErrors.some((e) => e.includes('UNVERIFIED_HS_CODE'))
      ) {
        throw new Error('Unverified HS code did not trigger UNVERIFIED_HS_CODE block.');
      }
      return 'SKU with hsCodeVerified=false blocked with UNVERIFIED_HS_CODE.';
    }
  );

  // Gate 05: Incoterm Double-Counting Prevention
  runTest(
    'GATE-05',
    'Incoterms 2020 Double-Counting Prevention',
    'Invariant 6 · Zero Double-Counting',
    () => {
      const cifScen = scenarios[1];
      const res = engine.evaluateScenario({
        ...cifScen,
        chargeLines: [
          ...cifScen.chargeLines,
          {
            chargeId: 'C_DUP',
            name: 'Duplicate Ocean Freight Billed to Buyer under CIF',
            category: ChargeCategory.MAIN_FREIGHT,
            amount: '1500.00',
            currency: 'USD',
            treatment: ChargeTreatment.BUYER_PAYS_SEPARATELY,
            allocationMethod: AllocationMethod.VOLUME,
            provenance: cifScen.chargeLines[0].provenance,
          },
        ],
      });
      if (
        res.status !== CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES ||
        !res.validationErrors.some((e) => e.includes('INCOTERM_DOUBLE_COUNT_RISK'))
      ) {
        throw new Error('Buyer-paid Main Freight under CIF did not trigger INCOTERM_DOUBLE_COUNT_RISK.');
      }
      return 'Buyer-paid Main Freight under CIF blocked with INCOTERM_DOUBLE_COUNT_RISK.';
    }
  );

  // Gate 06: Recoverable vs Non-Recoverable VAT Separation
  runTest(
    'GATE-06',
    'Recoverable vs. Non-Recoverable VAT Separation',
    'Invariant 5 · Economic Cost vs. Cash Outlay',
    () => {
      const scenRec = scenarios[0];
      const resRec = engine.evaluateScenario(scenRec);
      const vatDec = toDec(resRec.totalImportVatBase);
      const diffRec = toDec(resRec.totalCashOutlayBase).sub(
        toDec(resRec.totalEconomicLandedCostBase)
      );
      if (!vatDec.gt(0) || !diffRec.eq(toDec(resRec.totalRecoverableVatBase))) {
        throw new Error('Recoverable VAT delta does not equal Cash Outlay - Economic Landed Cost.');
      }

      const resNonRec = engine.evaluateScenario({ ...scenRec, recoverableVat: false });
      if (resNonRec.totalEconomicLandedCostBase !== resNonRec.totalCashOutlayBase) {
        throw new Error('Non-recoverable VAT scenario should have equal Economic and Cash Outlay.');
      }
      const econDelta = toDec(resNonRec.totalEconomicLandedCostBase).sub(
        toDec(resRec.totalEconomicLandedCostBase)
      );
      if (!econDelta.eq(vatDec)) {
        throw new Error('Economic landed cost increase when flipping VAT recoverability != Import VAT.');
      }
      return `Import VAT (${resRec.totalImportVatBase} AED) strictly separated from Economic Cost when recoverable and capitalized when non-recoverable.`;
    }
  );

  // Gate 07: Multi-Scenario Determinism & SHA-256 Hash Stability
  runTest(
    'GATE-07',
    'Multi-Scenario Determinism & SHA-256 Parity',
    'Stage 3 · Reproducible Audit Hash',
    () => {
      const comp = comparator.compareScenarios(scenarios);
      if (comp.scenarios.length !== 3) {
        throw new Error(`Expected 3 compared scenarios, got ${comp.scenarios.length}`);
      }
      const r1 = engine.evaluateScenario(scenarios[0]);
      const r2 = engine.evaluateScenario(scenarios[0]);
      if (r1.deterministicHash !== r2.deterministicHash) {
        throw new Error('Identical scenario inputs produced divergent SHA-256 audit hashes.');
      }
      return `3 golden scenarios evaluated; deterministic hash ${r1.deterministicHash.slice(0, 16)}... verified across repeated executions.`;
    }
  );

  return results;
}
