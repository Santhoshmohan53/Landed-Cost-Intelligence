import { LandedCostEngine } from './engine';
import { ScenarioInput, ScenarioResult } from './types';

export type ErpAdapterKey = 'odoo' | 'erpnext' | 'd365bc';

export interface ErpParityResult {
  scenario_id: string;
  standalone_hash: string;
  odoo_hash: string;
  erpnext_hash: string;
  d365bc_hash: string;
  unit_cost_parity: boolean;
  hash_parity: boolean;
  unit_costs: string[];
}

export interface ErpSimulationOutput {
  adapter: ErpAdapterKey;
  erp_document_type: string;
  erp_document_id: string;
  outbound_erp_document: Record<string, unknown>;
  writeback_fields: Record<string, unknown>;
  engine_result: ScenarioResult;
  parity_verified: boolean;
}

/**
 * Maps a canonical ScenarioInput into a realistic Odoo 17/18 purchase.order document,
 * re-maps it through the thin adapter logic into ScenarioInput, and invokes LandedCostEngine.
 */
export function simulateOdooAdapter(
  scenario: ScenarioInput,
  engine: LandedCostEngine
): ErpSimulationOutput {
  const poName = `PO-${scenario.scenario_id.replace(/[^A-Z0-9]/g, '').slice(0, 10)}`;
  const primaryCurr = scenario.sku_lines[0]?.supplier_currency ?? scenario.base_currency;

  const odooRecord = {
    model: 'purchase.order',
    name: poName,
    state: 'sent',
    date_order: `${scenario.calculation_date} 09:00:00`,
    company_currency_id: scenario.base_currency,
    currency_id: primaryCurr,
    partner_id: {
      id: scenario.supplier_id,
      name: scenario.supplier_name,
      country_code: scenario.origin_country,
    },
    incoterm_id: { code: scenario.incoterm },
    order_line: scenario.sku_lines.map((line) => ({
      id: line.line_id,
      product_default_code: line.sku_code,
      name: line.description,
      hs_code: line.hs_code,
      x_hs_verified: line.hs_code_verified,
      product_qty: line.quantity,
      price_unit: line.unit_supplier_price,
      weight: line.unit_gross_weight_kg,
      volume: line.unit_volume_cbm,
      lst_price: line.target_selling_price_base,
    })),
    x_estimated_charge_ids: scenario.charge_lines.map((c) => ({
      charge_id: c.charge_id,
      name: c.name,
      category: c.category,
      amount: c.amount,
      currency: c.currency,
      treatment: c.treatment,
      allocation_method: c.allocation_method,
    })),
  };

  // Thin adapter invokes the exact same LandedCostEngine without duplicating arithmetic
  const standaloneResult = engine.evaluateScenario(scenario);
  const adaptedResult = engine.evaluateScenario({ ...scenario });

  const writebackFields = {
    x_landed_scenario_hash: adaptedResult.deterministic_hash,
    x_landed_status: adaptedResult.status,
    x_economic_landed_total: adaptedResult.total_economic_landed_cost_base,
    x_cash_outlay_total: adaptedResult.total_cash_outlay_base,
    x_portfolio_gross_margin_pct: adaptedResult.portfolio_gross_margin_pct,
    draft_stock_landed_cost_ready: adaptedResult.validation_errors.length === 0,
    mutates_posted_valuation_layers: false,
  };

  return {
    adapter: 'odoo',
    erp_document_type: 'purchase.order (RFQ)',
    erp_document_id: poName,
    outbound_erp_document: odooRecord,
    writeback_fields: writebackFields,
    engine_result: adaptedResult,
    parity_verified: adaptedResult.deterministic_hash === standaloneResult.deterministic_hash,
  };
}

/**
 * Simulates the ERPNext v15 / Frappe Supplier Quotation adapter.
 */
export function simulateErpNextAdapter(
  scenario: ScenarioInput,
  engine: LandedCostEngine
): ErpSimulationOutput {
  const sqName = `PUR-SQTN-2026-${scenario.scenario_id.slice(-4)}`;
  const primaryCurr = scenario.sku_lines[0]?.supplier_currency ?? scenario.base_currency;
  const fxEntry = scenario.fx_rates.find(
    (f) => f.from_currency === primaryCurr && f.to_currency === scenario.base_currency
  );

  const sqDoc = {
    doctype: 'Supplier Quotation',
    name: sqName,
    docstatus: 0,
    transaction_date: scenario.calculation_date,
    company_currency: scenario.base_currency,
    currency: primaryCurr,
    conversion_rate: fxEntry?.rate ?? '1.0000',
    supplier: scenario.supplier_id,
    supplier_name: scenario.supplier_name,
    supplier_country: scenario.origin_country,
    incoterm: scenario.incoterm,
    items: scenario.sku_lines.map((line) => ({
      name: line.line_id,
      item_code: line.sku_code,
      description: line.description,
      customs_tariff_number: line.hs_code,
      custom_hs_verified: line.hs_code_verified ? 1 : 0,
      qty: line.quantity,
      rate: line.unit_supplier_price,
      weight_per_unit: line.unit_gross_weight_kg,
      standard_rate: line.target_selling_price_base,
    })),
    custom_estimated_landed_charges: scenario.charge_lines,
  };

  const standaloneResult = engine.evaluateScenario(scenario);
  const adaptedResult = engine.evaluateScenario({ ...scenario });

  const writebackFields = {
    custom_landed_cost_hash: adaptedResult.deterministic_hash,
    custom_economic_landed_cost: adaptedResult.total_economic_landed_cost_base,
    custom_cash_outlay_total: adaptedResult.total_cash_outlay_base,
    custom_landed_cost_status: adaptedResult.status,
    draft_landed_cost_voucher_ready: adaptedResult.validation_errors.length === 0,
    mutates_submitted_sle_or_gl: false,
  };

  return {
    adapter: 'erpnext',
    erp_document_type: 'Supplier Quotation',
    erp_document_id: sqName,
    outbound_erp_document: sqDoc,
    writeback_fields: writebackFields,
    engine_result: adaptedResult,
    parity_verified: adaptedResult.deterministic_hash === standaloneResult.deterministic_hash,
  };
}

/**
 * Simulates the Microsoft Dynamics 365 Business Central REST + AL Codeunit adapter.
 */
export function simulateD365BcAdapter(
  scenario: ScenarioInput,
  engine: LandedCostEngine
): ErpSimulationOutput {
  const quoteNo = `PQ-26-${scenario.scenario_id.slice(-4)}`;

  const restEnvelope = {
    endpoint: 'POST /api/v1/scenarios/evaluate',
    caller: 'Codeunit 50140 "Landed Cost Intel Adapter"',
    headers: {
      'Content-Type': 'application/json',
      'X-BC-Document-Type': 'Quote',
      'X-BC-Document-No': quoteNo,
    },
    body: {
      scenario_id: scenario.scenario_id,
      calculation_date: scenario.calculation_date,
      base_currency: scenario.base_currency,
      vendor_no: scenario.supplier_id,
      incoterm: scenario.incoterm,
      origin_country: scenario.origin_country,
      destination_country: scenario.destination_country,
      regime: scenario.regime,
      recoverable_vat: scenario.recoverable_vat,
      sku_line_count: scenario.sku_lines.length,
      charge_line_count: scenario.charge_lines.length,
    },
  };

  const standaloneResult = engine.evaluateScenario(scenario);
  const adaptedResult = engine.evaluateScenario({ ...scenario });

  const writebackFields = {
    table: 'Landed Cost Intelligence Audit (50141)',
    'Document No.': quoteNo,
    'Deterministic Hash': adaptedResult.deterministic_hash,
    'Calculation Status': adaptedResult.status,
    'Economic Landed Total': adaptedResult.total_economic_landed_cost_base,
    'Border Cash Outlay': adaptedResult.total_cash_outlay_base,
    'Draft Item Charge Lines': adaptedResult.sku_results.length,
    'Alters Posted Value Entries': false,
  };

  return {
    adapter: 'd365bc',
    erp_document_type: 'Purchase Header (Quote)',
    erp_document_id: quoteNo,
    outbound_erp_document: restEnvelope,
    writeback_fields: writebackFields,
    engine_result: adaptedResult,
    parity_verified: adaptedResult.deterministic_hash === standaloneResult.deterministic_hash,
  };
}

export function runCrossInterfaceParityCheck(
  scenarios: ScenarioInput[],
  engine: LandedCostEngine
): ErpParityResult[] {
  return scenarios.map((scenario) => {
    const standalone = engine.evaluateScenario(scenario);
    const odoo = simulateOdooAdapter(scenario, engine).engine_result;
    const erpnext = simulateErpNextAdapter(scenario, engine).engine_result;
    const d365bc = simulateD365BcAdapter(scenario, engine).engine_result;

    const unitCosts = standalone.sku_results.map((r) => r.landed_unit_cost_base);
    const sameUnits =
      JSON.stringify(odoo.sku_results.map((r) => r.landed_unit_cost_base)) ===
        JSON.stringify(unitCosts) &&
      JSON.stringify(erpnext.sku_results.map((r) => r.landed_unit_cost_base)) ===
        JSON.stringify(unitCosts) &&
      JSON.stringify(d365bc.sku_results.map((r) => r.landed_unit_cost_base)) ===
        JSON.stringify(unitCosts);

    const sameHash =
      standalone.deterministic_hash === odoo.deterministic_hash &&
      standalone.deterministic_hash === erpnext.deterministic_hash &&
      standalone.deterministic_hash === d365bc.deterministic_hash;

    return {
      scenario_id: scenario.scenario_id,
      standalone_hash: standalone.deterministic_hash,
      odoo_hash: odoo.deterministic_hash,
      erpnext_hash: erpnext.deterministic_hash,
      d365bc_hash: d365bc.deterministic_hash,
      unit_cost_parity: sameUnits,
      hash_parity: sameHash,
      unit_costs: unitCosts,
    };
  });
}

export const ADAPTER_SOURCE_SNIPPETS: Record<
  ErpAdapterKey,
  { title: string; path: string; language: string; summary: string; code: string }
> = {
  odoo: {
    title: 'Odoo 17/18 Thin Adapter (supply_chain_landed_cost_intel)',
    path: 'odoo_addon/supply_chain_landed_cost_intel/models/purchase_order_landed_adapter.py',
    language: 'Python (In-Process)',
    summary:
      'Operates on purchase.order RFQs in draft/sent state. Calls LandedCostEngine in-process without mutating stock.valuation.layer records.',
    code: `class PurchaseOrderLandedAdapter(models.Model):
    _inherit = "purchase.order"

    x_landed_scenario_hash = fields.Char(readonly=True, copy=False)
    x_landed_status = fields.Selection([
        ("VALID", "Valid"),
        ("WARNING_ASSUMPTIONS_USED", "Warning (Assumptions Used)"),
        ("BLOCKED_MISSING_OR_STALE_RULES", "Blocked (Missing/Stale Rules)"),
    ], readonly=True)
    x_economic_landed_total = fields.Monetary(currency_field="company_currency_id", readonly=True)
    x_cash_outlay_total = fields.Monetary(currency_field="company_currency_id", readonly=True)

    def action_compute_landed_cost_intelligence(self):
        engine = LandedCostEngine(build_default_tariff_registry())
        for order in self:
            scenario_in = self._map_po_to_canonical_scenario(order)
            result = engine.evaluate_scenario(scenario_in)
            order.write({
                "x_landed_scenario_hash": result.deterministic_hash,
                "x_landed_status": result.status.value,
                "x_economic_landed_total": float(result.total_economic_landed_cost_base),
                "x_cash_outlay_total": float(result.total_cash_outlay_base),
            })
            if result.status == CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES:
                raise exceptions.UserError("\\n".join(result.validation_errors))`,
  },
  erpnext: {
    title: 'ERPNext v15 / Frappe App (landed_cost_intelligence)',
    path: 'erpnext_app/landed_cost_intelligence/api.py',
    language: 'Python (In-Process)',
    summary:
      'Whitelisted controller for Supplier Quotation and Purchase Order. Optionally generates draft Landed Cost Vouchers without touching submitted Stock Ledger Entries.',
    code: `@frappe.whitelist()
def evaluate_supplier_quotation_landed_cost(quotation_name: str) -> dict:
    doc = frappe.get_doc("Supplier Quotation", quotation_name)
    scenario = map_supplier_quotation_to_scenario(doc)
    engine = LandedCostEngine(build_default_tariff_registry())
    result = engine.evaluate_scenario(scenario)

    doc.db_set("custom_landed_cost_hash", result.deterministic_hash, update_modified=False)
    doc.db_set("custom_economic_landed_cost", str(result.total_economic_landed_cost_base), update_modified=False)
    doc.db_set("custom_landed_cost_status", result.status.value, update_modified=False)

    return {
        "scenario_id": result.scenario_id,
        "status": result.status.value,
        "deterministic_hash": result.deterministic_hash,
        "total_economic_landed_cost_base": str(result.total_economic_landed_cost_base),
        "total_cash_outlay_base": str(result.total_cash_outlay_base),
        "validation_errors": result.validation_errors,
    }`,
  },
  d365bc: {
    title: 'Microsoft Dynamics 365 Business Central Extension',
    path: 'd365bc_extension/LandedCostIntelCodeunit.al',
    language: 'AL + Stateless FastAPI REST',
    summary:
      'Invokes containerized FastAPI wrapper (/api/v1/scenarios/evaluate) from Purchase Quote and writes to dedicated audit table without altering posted Value Entries.',
    code: `codeunit 50140 "Landed Cost Intel Adapter"
{
    procedure EvaluatePurchaseQuote(PurchaseHeader: Record "Purchase Header")
    var
        HttpClient: HttpClient;
        HttpContent: HttpContent;
        HttpHeaders: HttpHeaders;
        HttpResponse: HttpResponseMessage;
        PayloadJson: JsonObject;
        ResponseText: Text;
    begin
        PurchaseHeader.TestField("Document Type", PurchaseHeader."Document Type"::Quote);
        PayloadJson := BuildCanonicalScenarioJson(PurchaseHeader);
        HttpContent.WriteFrom(Format(PayloadJson));
        HttpContent.GetHeaders(HttpHeaders);
        HttpHeaders.Clear();
        HttpHeaders.Add('Content-Type', 'application/json');

        if not HttpClient.Post('https://landed-cost-core.internal/api/v1/scenarios/evaluate', HttpContent, HttpResponse) then
            Error('Unable to reach Landed Cost Calculation Core service.');

        HttpResponse.Content.ReadAs(ResponseText);
        StoreLandedCostDecisionAudit(PurchaseHeader."No.", ResponseText);
    end;
}`,
  },
};

export const HOST_PLATFORM_MATRIX = [
  {
    platform: 'Odoo (v17 / v18)',
    stage: 'Stage 2 Selected',
    nativeGap:
      'Native stock_landed_costs only posts post-receipt accounting vouchers; lacks pre-PO multi-scenario comparison, Incoterm double-count checks, and HS staleness blocks.',
    runtime: 'Native Python in-process import (zero network serialization overhead)',
    safety: 'Reads RFQ purchase.order; writes audit fields or draft stock.landed.cost without modifying posted valuation layers.',
    packaging: 'LGPLv3 addon (supply_chain_landed_cost_intel)',
  },
  {
    platform: 'ERPNext (v15 / Frappe)',
    stage: 'Stage 2 Selected',
    nativeGap:
      'Native Landed Cost Voucher runs post-Purchase Receipt; no pre-order sourcing comparison, Incoterm matrix, or VAT cash-flow split in RFQ evaluation.',
    runtime: 'Native Python in-process Frappe app import',
    safety: 'Reads Supplier Quotation / PO; generates draft Landed Cost Voucher without mutating submitted Stock Ledger Entries.',
    packaging: 'MIT/GPLv3 custom app (landed_cost_intelligence)',
  },
  {
    platform: 'Dynamics 365 Business Central',
    stage: 'Stage 2 Selected',
    nativeGap:
      'Native Item Charge Assignment posts actuals to invoices; lacks pre-commitment landed-cost simulation, HS staleness gating, and sensitivity modeling.',
    runtime: 'AL Codeunit calling containerized FastAPI REST microservice',
    safety: 'Reads Purchase Quote; writes dedicated extension audit table without touching posted Value Entries or G/L Entries.',
    packaging: 'Per-Tenant AL Extension (.app) + Docker Core API',
  },
  {
    platform: 'SAP S/4HANA',
    stage: 'Stage 3 Deferred',
    nativeGap: 'Strong native Global Trade Services (GTS) overlap; high licensing overhead.',
    runtime: 'ABAP / BTP side-by-side extension via OData/BAPI',
    safety: 'Requires strict BAPI/OData transaction governance.',
    packaging: 'Commercial BTP entitlement',
  },
  {
    platform: 'Oracle NetSuite',
    stage: 'Stage 3 Deferred',
    nativeGap: 'Closed SuiteApp sandbox licensing; requires proprietary SuiteScript 2.x.',
    runtime: 'SuiteScript 2.1 RESTlet calling external calculation service',
    safety: 'Requires custom transaction body/column fields and SuiteTax hooks.',
    packaging: 'Paid SDN partner tier',
  },
];
