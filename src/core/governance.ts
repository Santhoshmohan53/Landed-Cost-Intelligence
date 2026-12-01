import { LandedCostEngine, TariffRuleRegistry, toDec } from './engine';
import { buildThreeGoldenScenarios } from './goldenData';
import {
  CalculationStatus,
  InputClassification,
  ScenarioInput,
  ScenarioResult,
  TariffRule,
} from './types';

export type GovernanceRole =
  | 'PROCUREMENT_ANALYST'
  | 'TRADE_COMPLIANCE_OFFICER'
  | 'FINANCE_CONTROLLER'
  | 'SYSTEM_AUDITOR';

export interface RoleDefinition {
  id: GovernanceRole;
  label: string;
  shortLabel: string;
  permittedSummary: string;
  prohibitedSummary: string;
  permissions: {
    canEditScenarios: boolean;
    canVerifyHsCodes: boolean;
    canEditTariffRules: boolean;
    canEditFinanceParams: boolean; // base currency, recoverable VAT, fixed overhead, target selling price
    canExportReports: boolean;
    canCommitAuditSnapshot: boolean;
  };
}

export const GOVERNANCE_ROLES: Record<GovernanceRole, RoleDefinition> = {
  PROCUREMENT_ANALYST: {
    id: 'PROCUREMENT_ANALYST',
    label: 'Procurement Analyst / Buyer',
    shortLabel: 'Procurement Analyst',
    permittedSummary:
      'Create and edit sourcing scenarios, manage charges & supplier quotes, run comparisons and sensitivity shocks, export CSV/JSON.',
    prohibitedSummary:
      'Cannot mark an unverified HS code as VERIFIED; cannot author or edit Tariff Rule Packs; cannot alter Finance entity VAT/overhead settings.',
    permissions: {
      canEditScenarios: true,
      canVerifyHsCodes: false,
      canEditTariffRules: false,
      canEditFinanceParams: false,
      canExportReports: true,
      canCommitAuditSnapshot: true,
    },
  },
  TRADE_COMPLIANCE_OFFICER: {
    id: 'TRADE_COMPLIANCE_OFFICER',
    label: 'Trade Compliance Officer',
    shortLabel: 'Trade Compliance',
    permittedSummary:
      'Verify HS codes, author and update effective-dated Tariff Rule Packs, run rule-pack CI/CD contract gates, approve overrides.',
    prohibitedSummary:
      'Cannot alter historical immutable audit snapshots or bypass deterministic SHA-256 hash generation.',
    permissions: {
      canEditScenarios: true,
      canVerifyHsCodes: true,
      canEditTariffRules: true,
      canEditFinanceParams: false,
      canExportReports: true,
      canCommitAuditSnapshot: true,
    },
  },
  FINANCE_CONTROLLER: {
    id: 'FINANCE_CONTROLLER',
    label: 'Finance / Margin Controller',
    shortLabel: 'Finance Controller',
    permittedSummary:
      'Configure base reporting currency, recoverable VAT entity status, fixed overhead allocation, target selling prices, and export reports.',
    prohibitedSummary:
      'Cannot override customs valuation basis (CIF vs FOB) per jurisdiction or modify Tariff Rule Packs.',
    permissions: {
      canEditScenarios: true,
      canVerifyHsCodes: false,
      canEditTariffRules: false,
      canEditFinanceParams: true,
      canExportReports: true,
      canCommitAuditSnapshot: true,
    },
  },
  SYSTEM_AUDITOR: {
    id: 'SYSTEM_AUDITOR',
    label: 'System Auditor (Read-Only)',
    shortLabel: 'System Auditor',
    permittedSummary:
      'Inspect all scenario versions, provenance classifications, tariff rule packs, verification gates, and deterministic SHA-256 audit hashes.',
    prohibitedSummary:
      'Strict read-only access across all calculation, compliance, and finance modules.',
    permissions: {
      canEditScenarios: false,
      canVerifyHsCodes: false,
      canEditTariffRules: false,
      canEditFinanceParams: false,
      canExportReports: true,
      canCommitAuditSnapshot: false,
    },
  },
};

export interface RulePackGateCheck {
  check_id: string;
  title: string;
  passed: boolean;
  details: string;
}

export interface RulePackValidationReport {
  pack_version: string;
  validated_at: string;
  rule_count: number;
  all_passed: boolean;
  checks: RulePackGateCheck[];
}

/**
 * Runs Stage 3 CI/CD Contract Gates against the active Tariff Rule Pack before activation:
 * 1. Schema & Decimal Bounds Validation (rejects negative rates, missing provenance)
 * 2. Effective-Date & Review-By Integrity (rejects inverted date ranges)
 * 3. Historical Golden Scenario Regression Check (verifies 2026-03-10 golden scenarios pass)
 * 4. Forward Effective-Date Activation Check (confirms expired rule 9999.99 remains blocked)
 */
export function runRulePackContractGate(rules: TariffRule[]): RulePackValidationReport {
  const checks: RulePackGateCheck[] = [];

  // Gate 1: Schema & Decimal bounds
  const badDecimalRules: string[] = [];
  for (const r of rules) {
    try {
      const duty = toDec(r.ad_valorem_duty_rate);
      const spec = toDec(r.specific_duty_per_unit);
      const excise = toDec(r.excise_rate);
      const vat = toDec(r.vat_rate);
      const mpf = toDec(r.merchandise_processing_fee_rate || '0');
      if (duty.lt(0) || spec.lt(0) || excise.lt(0) || vat.lt(0) || mpf.lt(0)) {
        badDecimalRules.push(`${r.rule_id} (negative rate)`);
      }
      if (!r.provenance?.source_name || r.provenance.classification === InputClassification.MISSING) {
        badDecimalRules.push(`${r.rule_id} (missing provenance)`);
      }
    } catch {
      badDecimalRules.push(`${r.rule_id} (invalid decimal syntax)`);
    }
  }
  checks.push({
    check_id: 'CI-01',
    title: 'Schema, Decimal & Provenance Validation',
    passed: badDecimalRules.length === 0,
    details:
      badDecimalRules.length === 0
        ? `All ${rules.length} tariff rules contain valid non-negative Decimal rates and verified provenance metadata.`
        : `Violations found: ${badDecimalRules.join(', ')}`,
  });

  // Gate 2: Effective-date range inversion check
  const invertedDates: string[] = [];
  for (const r of rules) {
    const ef = r.provenance.effective_from;
    const et = r.provenance.effective_to;
    if (ef && et && ef > et) {
      invertedDates.push(`${r.rule_id} (${ef} > ${et})`);
    }
  }
  checks.push({
    check_id: 'CI-02',
    title: 'Effective-Date Range Integrity',
    passed: invertedDates.length === 0,
    details:
      invertedDates.length === 0
        ? 'Zero inverted effective_from / effective_to windows detected across rule pack.'
        : `Inverted windows: ${invertedDates.join(', ')}`,
  });

  // Gate 3: Historical Golden Scenario Regression Check
  const registry = new TariffRuleRegistry(rules);
  const engine = new LandedCostEngine(registry);
  const golden = buildThreeGoldenScenarios();
  const goldenResults = golden.map((s) => engine.evaluateScenario(s));
  const blockedGolden = goldenResults.filter(
    (r) => r.status === CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES
  );
  checks.push({
    check_id: 'CI-03',
    title: 'Golden Scenario Regression Verification (2026-03-10)',
    passed: blockedGolden.length === 0,
    details:
      blockedGolden.length === 0
        ? `All 3 golden scenarios (CN-FOB, IN-CIF-CEPA, DE-DAP) resolved deterministically with zero compliance blocks.`
        : `Regression failure in: ${blockedGolden.map((b) => b.scenario_id).join(', ')}`,
  });

  // Gate 4: Staleness Enforcement Verification
  const staleCheck = registry.findApplicableRule('AE', '9999.99', 'CN', 'STANDARD_IMPORT', '2026-03-10');
  const staleBlocked =
    staleCheck.rule === null &&
    staleCheck.errors.some((e) => e.includes('STALE_EXPIRED_RULE') || e.includes('MISSING_RULE'));
  checks.push({
    check_id: 'CI-04',
    title: 'Expired Rule Fail-Visibly Enforcement',
    passed: staleBlocked,
    details: staleBlocked
      ? 'Rule AE-9999.99-STALE-2024 correctly rejected on 2026-03-10 calculation date.'
      : 'Stale rule was unexpectedly accepted.',
  });

  return {
    pack_version: 'GCC-US-EU-2026.1',
    validated_at: new Date().toISOString(),
    rule_count: rules.length,
    all_passed: checks.every((c) => c.passed),
    checks,
  };
}

export interface AuditSnapshotRecord {
  snapshot_id: string;
  recorded_at: string;
  recorded_by_role: GovernanceRole;
  scenario_id: string;
  scenario_name: string;
  calculation_date: string;
  engine_version: string;
  status: CalculationStatus;
  base_currency: string;
  economic_landed_cost_base: string;
  cash_outlay_base: string;
  deterministic_hash: string;
  input_snapshot: ScenarioInput;
  result_snapshot: ScenarioResult;
}
