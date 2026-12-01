export interface ErpEvaluationRow {
  dimension: string;
  odoo: string;
  erpnext: string;
  d365bc: string;
  sapNetSuite: string;
}

export const ERP_SELECTION_MATRIX: ErpEvaluationRow[] = [
  {
    dimension: 'Native Landed-Cost Capability & Gap',
    odoo: 'stock_landed_costs posts post-receipt vouchers only; lacks pre-PO multi-scenario comparison, Incoterm double-count checks, and HS staleness blocking.',
    erpnext: 'Landed Cost Voucher allocates charges post-Purchase Receipt; lacks pre-order sourcing comparison, Incoterm matrix, and recoverable VAT split.',
    d365bc: 'Item Charge Assignment posts actuals to invoices; lacks pre-commitment landed-cost simulation, HS rule staleness blocking, and sensitivity modeling.',
    sapNetSuite: 'SAP GTS has heavy overlap and licensing cost; NetSuite requires proprietary SuiteScript 2.x sandbox.',
  },
  {
    dimension: 'Language & Runtime Alignment',
    odoo: 'Native Python — imports calculation core in-process with zero network serialization overhead.',
    erpnext: 'Native Python — Frappe custom app imports calculation core directly in-process.',
    d365bc: 'AL Extension calling containerized FastAPI REST wrapper around calculation core.',
    sapNetSuite: 'ABAP/BTP side-by-side or SuiteScript 2.1 RESTlet (Deferred to Stage 3).',
  },
  {
    dimension: 'ERP Workflow Safety',
    odoo: 'Reads purchase.order (RFQ) and writes audit fields or draft stock.landed.cost without altering posted GL or valuation layers.',
    erpnext: 'Reads Supplier Quotation / PO and generates unsubmitted Draft Landed Cost Voucher without mutating submitted Stock Ledger Entries.',
    d365bc: 'Reads Purchase Quote and writes to dedicated extension audit table without modifying Value Entry or G/L Entry routines.',
    sapNetSuite: 'Requires strict BAPI/OData governance or custom SuiteTax hooks.',
  },
  {
    dimension: 'Packaging & Licensing',
    odoo: 'LGPLv3 modular addon (supply_chain_landed_cost_intel).',
    erpnext: 'MIT/GPLv3 Frappe custom app (landed_cost_intelligence).',
    d365bc: 'AppSource / Per-Tenant Extension (.app) + Docker Core API.',
    sapNetSuite: 'Commercial BTP entitlement / SDN partner tier required.',
  },
];

export interface RbacRoleRow {
  role: string;
  permittedActions: string;
  prohibitedActions: string;
}

export const RBAC_GOVERNANCE_MATRIX: RbacRoleRow[] = [
  {
    role: 'Procurement Analyst / Buyer',
    permittedActions: 'Create/import scenarios, run multi-supplier comparisons and sensitivity analyses, export CSV/JSON reports.',
    prohibitedActions: 'Cannot mark an unverified HS code as VERIFIED; cannot edit or approve Tariff Rule Packs.',
  },
  {
    role: 'Trade Compliance Officer',
    permittedActions: 'Verify HS codes, author/update effective-dated Tariff Rule Packs, approve user overrides with mandatory override_reason and expiration date.',
    prohibitedActions: 'Cannot alter historical scenario audit logs or bypass deterministic SHA-256 hash generation.',
  },
  {
    role: 'Finance / Margin Controller',
    permittedActions: 'Configure base reporting currency, recoverable VAT entity status, fixed overhead allocation, and target selling prices.',
    prohibitedActions: 'Cannot override jurisdiction customs valuation basis (CIF vs. FOB).',
  },
  {
    role: 'System Auditor (Read-Only)',
    permittedActions: 'Inspect all scenario snapshots, provenance classifications, effective-dated rule packs, and deterministic hashes.',
    prohibitedActions: 'Read-only access across all calculation, rule, and scenario modules.',
  },
];

export const ODOO_ADAPTER_SNIPPET = `# odoo_addon/supply_chain_landed_cost_intel/models/purchase_order_landed_adapter.py
from decimal import Decimal
from odoo import models, fields, exceptions
from landed_cost_system import (
    LandedCostEngine, ScenarioInput, SKULineInput, FXRateEntry,
    RiskInputProfile, ProvenanceMeta, InputClassification,
    Incoterm2020, TransportMode, CalculationStatus,
    build_default_tariff_registry,
)

class PurchaseOrderLandedAdapter(models.Model):
    _inherit = "purchase.order"

    x_landed_scenario_hash = fields.Char(string="Landed Cost Audit Hash", readonly=True, copy=False)
    x_landed_status = fields.Selection([
        ("VALID", "Valid"),
        ("WARNING_ASSUMPTIONS_USED", "Warning (Assumptions Used)"),
        ("BLOCKED_MISSING_OR_STALE_RULES", "Blocked (Missing/Stale Rules)"),
    ], string="Landed Cost Status", readonly=True)
    x_economic_landed_total = fields.Monetary(currency_field="company_currency_id", readonly=True)
    x_cash_outlay_total = fields.Monetary(currency_field="company_currency_id", readonly=True)
    x_portfolio_gross_margin_pct = fields.Float(readonly=True)

    def action_compute_landed_cost_intelligence(self):
        engine = LandedCostEngine(build_default_tariff_registry())
        for order in self:
            # Maps purchase.order.line & res.currency.rate into canonical ScenarioInput
            # Writes decision audit without mutating posted stock.valuation.layer
            result = engine.evaluate_scenario(self._build_canonical_input(order))
            order.write({
                "x_landed_scenario_hash": result.deterministic_hash,
                "x_landed_status": result.status.value,
                "x_economic_landed_total": float(result.total_economic_landed_cost_base),
                "x_cash_outlay_total": float(result.total_cash_outlay_base),
                "x_portfolio_gross_margin_pct": float(result.portfolio_gross_margin_pct),
            })
            if result.status == CalculationStatus.BLOCKED_MISSING_OR_STALE_RULES:
                raise exceptions.UserError("\\n- ".join(result.validation_errors))`;

export const ERPNEXT_ADAPTER_SNIPPET = `# erpnext_app/landed_cost_intelligence/api.py
from decimal import Decimal
import frappe
from landed_cost_system import (
    LandedCostEngine, ScenarioInput, SKULineInput, FXRateEntry,
    build_default_tariff_registry,
)

@frappe.whitelist()
def evaluate_supplier_quotation_landed_cost(quotation_name: str) -> dict:
    doc = frappe.get_doc("Supplier Quotation", quotation_name)
    scenario = build_scenario_from_supplier_quotation(doc)
    engine = LandedCostEngine(build_default_tariff_registry())
    result = engine.evaluate_scenario(scenario)

    # Persist non-destructive audit metadata on Supplier Quotation
    doc.db_set("custom_landed_cost_hash", result.deterministic_hash, update_modified=False)
    doc.db_set("custom_economic_landed_cost", str(result.total_economic_landed_cost_base), update_modified=False)
    doc.db_set("custom_landed_cost_status", result.status.value, update_modified=False)

    return {
        "scenario_id": result.scenario_id,
        "status": result.status.value,
        "deterministic_hash": result.deterministic_hash,
        "total_economic_landed_cost_base": str(result.total_economic_landed_cost_base),
        "total_cash_outlay_base": str(result.total_cash_outlay_base),
        "portfolio_gross_margin_pct": str(result.portfolio_gross_margin_pct),
    }`;

export const D365BC_ADAPTER_SNIPPET = `// d365bc_extension/LandedCostIntelCodeunit.al
codeunit 50140 "Landed Cost Intel Adapter"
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

        if not HttpClient.Post(
            'https://landed-cost-core.internal/api/v1/scenarios/evaluate',
            HttpContent,
            HttpResponse
        ) then
            Error('Unable to reach Landed Cost Calculation Core service.');

        HttpResponse.Content.ReadAs(ResponseText);
        StoreLandedCostDecisionAudit(PurchaseHeader."No.", ResponseText);
    end;
}`;
