# Supply Chain Cost & Landed-Cost Intelligence
## Revised Requirements, Architecture and AI Studio Review Instructions
**Status: REVIEW / DESIGN VALIDATION ONLY — BUILD NOT APPROVED**

Prepared: 6 December 2026  
Project: `Santhoshmohan53/Landed-Cost-Intelligence`  
Existing workspace target: `C:\Users\user\Documents\My Workspace\SupplyChainCostIntelligence`

---

# PART A — DECISIONS AND BOUNDARIES

## 1. Approval status

This document is a revised review and design guideline. It is **not authorisation to build, modify, refactor, deploy or publish the application**.

The uploaded `implementation_plan.md` is a proposal to be critically assessed. Its statements that architectural decisions are “confirmed” must not be treated as user approval unless independently confirmed by the user.

AI Studio must initially perform a read-only investigation and return an evidence-based revised specification. It must stop before implementation.

No code changes, file changes, dependency installation, branch creation, commits, database migrations, API calls to government services, or deployment are authorised in this review phase.

## 2. Business purpose

The application is a local-first, deterministic and auditable landed-cost and supply-chain commercial decision-support system.

It should help a procurement/commercial user:

- Compare supplier quotations on a consistent commercial basis.
- Calculate landed cost per SKU and per shipment.
- Distinguish economic cost from border cash outlay.
- Understand freight, insurance, customs duty, VAT, FX and other charges.
- Identify missing evidence, assumptions and regulatory uncertainty.
- Compare supplier, shipment and route alternatives.
- Understand delivery and financial risk.
- Analyse selling price, gross margin, mark-up and break-even.
- Explain why one option is preferable to another.
- Later compare estimated costs with actual customs, freight and other invoices.

It is an intelligence layer alongside existing ERP and customs processes. It must not recreate a complete ERP, accounting ledger, inventory system, procurement suite, sourcing/tendering platform or purchase-order system.

## 3. Non-negotiable constraints

- Target is local Windows execution.
- No cloud runtime dependency.
- No Firebase.
- No mandatory Google/Gemini API dependency at runtime.
- No Docker.
- Core calculations must operate offline.
- Government-service synchronisation may require an internet connection, but it must be optional and must not prevent offline calculations.
- GitHub is the canonical source-code repository.
- Preserve existing useful code; no wholesale rewrite without evidence.
- Do not overstate simulated capabilities as live integrations.
- Do not fabricate UAE regulatory values, API access, data, HS classifications or source evidence.
- No direct portal scraping, session-cookie reuse, unauthorised bots or browser automation against government services.
- Any system-to-system integration must follow the provider's current technical and security conditions and receive required written approval.

---

# PART B — UAE GOVERNMENT AND DUBAI TRADE INTEGRATION RESEARCH

## 4. Findings from official public sources

### 4.1 Dubai Customs Mirsal 2 — B2G

Dubai Customs has documented a Business-to-Government (B2G) channel connecting an eligible company's internal system directly with Mirsal 2.

Official Dubai Customs material describes:
- System-to-system customs declaration submission.
- Responses from Dubai Customs to the partner's system.
- Declaration validation and status processing.
- Historical references to duty payment and release processing.
- A web-service integration model.
- Historical XML/SOAP technical communication, credentials and digital certificates.

A Dubai Customs announcement from 2010 described B2G as intended for eligible business partners, including high-volume customs users. A 2015 Dubai Customs announcement again described B2G as an integrated channel for eligible business partners. A 2026 Dubai Customs Notice explicitly recognises B2G users.

**Important limitation:** Publicly accessible technical descriptions located during this review are historical. They do not establish the current API contract, current eligibility threshold, current onboarding procedure, current authentication protocol, sandbox availability, supported operations or current commercial conditions.

Therefore:
- B2G is a genuine integration route worth pursuing.
- Do not assume the old SOAP/XML specification is still current.
- Do not hard-code an API endpoint or protocol based on historical material.
- Do not claim that any ordinary Dubai Trade account automatically receives B2G access.
- Obtain current written confirmation and technical documentation from Dubai Customs/Dubai Trade before implementation.

Official sources:
- https://www.dubaicustoms.gov.ae/en/mobile/Pages/newsdetails.aspx?itemid=254
- https://www.dubaicustoms.gov.ae/en/mobile/pages/newsdetails.aspx?itemid=229
- https://www.dubaicustoms.gov.ae/en/mobile/pages/newsdetails.aspx?itemid=748
- https://www.dubaicustoms.gov.ae/ar/PoliciesAndNotices/Notices/CN10_2026.pdf

### 4.2 Dubai Trade TradePay Open API

Dubai Trade advertises an “API for Seamless Integration” under TradePay.

TradePay is described as a payment platform for Dubai Trade customers, including payment channels and transaction/settlement reports.

This must be treated as a **payment integration lead**, not evidence of a general-purpose customs declaration, tariff, HS-code or shipment-data API.

Do not make TradePay a Stage 1 dependency. Investigate it separately only if a defined payment workflow justifies it.

Official sources:
- https://www.dubaitrade.ae/en/products/tradepay
- https://www.dubaitrade.ae/en/component/content/article/api-for-seamless-integration?catid=276

### 4.3 UAE PASS

Dubai Customs Notice 10/2026 establishes UAE PASS as a digital identity/signature option for authorised persons accessing and signing specified customs declarations, transactions and claims through the Dubai Trade portal. It requires the authorised person's identity to be verified and linked with the relevant Dubai Trade account. The notice expressly excludes B2G users from that particular UAE PASS signing mechanism.

This is not evidence that UAE PASS is a general-purpose API for an application to retrieve customs records or submit declarations. Authentication, delegated authority, digital signing and B2G system-to-system integration are distinct capabilities.

Do not build UAE PASS integration unless a concrete user workflow and current official technical documentation justify it.

Official source:
- https://www.dubaicustoms.gov.ae/ar/PoliciesAndNotices/Notices/CN10_2026.pdf

### 4.4 ICP Central Customs Tariff System

The Federal Authority for Identity, Citizenship, Customs and Port Security (ICP) publishes information about a Central Customs Tariff System with services for:
- Estimated customs duty calculation.
- Commodity search by description or HS code.
- Duty rates and trade-agreement information.
- Restricted and prohibited commodity lists and permit information.
- UAE customs tariff information.

This is directly relevant to the landed-cost engine and regulatory evidence process.

However, the public page reviewed does not provide a public API specification. Do not assume that a web calculator or commodity search page is available for programmatic integration.

Investigate whether ICP offers:
- An approved API.
- An official downloadable data file or data feed.
- An API Marketplace listing.
- A partner or data-sharing onboarding process.

If no authorised machine interface is available, use a controlled manual rule/data update process with source references, review and approval. Do not scrape the public portal.

Official source:
- https://icp.gov.ae/en/central-customs-tariff-system/

### 4.5 UAE API Marketplace

The UAE Government describes a UAE API Marketplace intended to let private-sector organisations discover and use government APIs.

Check its catalogue for relevant ICP, customs, FTA and other government services. The public overview alone does not prove that a suitable customs API exists or that this project is eligible to use one.

Official source:
- https://u.ae/en/about-the-uae/digital-uae/digital-transformation/platforms-and-apps/uae-api-marketplace

### 4.6 Federal Tax Authority (FTA)

The FTA publishes import VAT guidance and online processes. The research in this review did not establish a public FTA API for this application's import VAT calculation or import declaration retrieval.

Do not assume:
- EmaraTax is an open API.
- FTA import data can be queried directly by this application.
- A VAT registration or recoverability checkbox is sufficient evidence of tax treatment.

Investigate current FTA API or data-sharing availability separately. Until an approved interface is established, use user-provided documents and controlled regulatory rules.

Official sources:
- https://tax.gov.ae/en/faq.aspx?keyword=Will+VAT+be+paid+on+imports
- https://tax.gov.ae/-/media/Files/EN/PDF/Summary/VATImportersUserGuideRegisteredNonregisteredEnglishOnePage2.pdf
- https://tax.gov.ae/en/taxes/Vat/uae.einvoicing.aspx

### 4.7 UAE e-Invoicing

Do not confuse the UAE e-Invoicing framework with customs declaration integration. FTA guidance describes the Accredited Service Provider model for in-scope e-invoices. It also states that incoming overseas invoices into the UAE do not require Peppol connectivity in the same way as the domestic e-invoicing exchange.

This is not a substitute for supplier quotation intake or customs transaction integration.

Official source:
- https://tax.gov.ae/en/taxes/Vat/uae.einvoicing.aspx

---

# PART C — REVISED INTEGRATION STRATEGY

## 5. Separate the integration use cases

The application must distinguish at least four integration categories.

### A. Regulatory and tariff data

Purpose:
- Commodity lookup.
- HS-code reference.
- Duty rates.
- Trade agreement and origin-related information.
- Restrictions, prohibitions and permits.
- Effective dates and source versions.

Priority:
1. ICP Central Customs Tariff System.
2. UAE API Marketplace catalogue.
3. Official Dubai Customs tariff/classification material.
4. Official downloadable data feeds, if provided.
5. Controlled manual updates if no approved API/feed exists.

This is a regulatory-data integration, not a customs declaration integration.

### B. Customs transaction integration

Purpose:
- Submit or exchange customs declaration data.
- Retrieve declaration acknowledgements/status.
- Retrieve assessed customs amounts and transaction outcomes where supported.
- Obtain clearance/release status where supported.
- Support actual-versus-estimated cost reconciliation.

Priority:
- Investigate Dubai Customs Mirsal 2 B2G.
- Confirm whether the user's company profile and transaction volume are eligible.
- Obtain current technical onboarding material.
- Confirm whether the company needs to be a registered importer, exporter, customs broker or other authorised participant.
- Determine whether the customs broker can provide authorised transaction data if direct B2G is unavailable.

This is not required for the first standalone release. It is a future optional integration.

### C. TradePay/payment integration

Purpose:
- Only if there is a defined need to initiate or reconcile payments through TradePay.

Do not include this in Stage 1 by default. A landed-cost decision engine does not need to make customs payments.

### D. Identity and digital signing

Purpose:
- Authenticate authorised individuals.
- Sign official declarations or claims where required.

UAE PASS and B2G must not be conflated. No identity integration is authorised until the exact workflow, provider documentation, company authorisation and security requirements are known.

## 6. Integration priority

| Integration | Product value | Proposed stage | Current evidence |
|---|---|---|---|
| ICP tariff/commodity data | High | Stage 1 research; connect only if authorised API/feed exists | Official public service confirmed; API not confirmed |
| Dubai Customs Mirsal 2 B2G | High for actual customs transactions | Stage 2 / optional | Direct B2G route documented; current onboarding/API details unknown |
| Dubai Trade TradePay | Low for core landed-cost calculation | Defer unless payment use case emerges | TradePay Open API advertised; customs data API not established |
| UAE PASS | Conditional | Defer | Portal identity/signature mechanism documented; not a general customs data API |
| FTA data/API | Potentially useful | Research only; later if available | Public guides and services confirmed; suitable public API not confirmed |
| UAE API Marketplace | Discovery channel | Stage 1 research | Marketplace confirmed; relevant API availability unknown |
| Customs broker data exchange | Potentially high | Stage 2 / optional | Requires broker-specific approval and interface confirmation |

## 7. Required government-provider questions

Before any direct connection is designed, prepare a provider enquiry covering:

1. Is Mirsal 2 B2G currently open to this type of UAE general trading company?
2. What eligibility criteria apply? Are transaction volumes, customs registration, business category or broker status relevant?
3. Can an importer connect directly, or must the connection be through an approved customs broker/service provider?
4. What is the current technical protocol: SOAP/XML, REST/JSON, another format, or a managed gateway?
5. Is current API documentation available?
6. Is a sandbox/UAT environment available?
7. What authentication, certificates, digital signatures, IP allowlisting, VPN or mTLS controls are required?
8. What operations are supported: submit declaration, validate, amend, cancel, query status, retrieve assessed charges, retrieve release status, payment status?
9. Are attachments and supporting documents supported?
10. Are callbacks/webhooks available, or must the client poll for status?
11. What are rate limits, service windows, SLAs, fees and support arrangements?
12. What company registration and authorised signatory requirements apply?
13. What data may be stored locally, for how long, and under what confidentiality/privacy conditions?
14. What are the onboarding, certification and production go-live steps?
15. Does ICP provide a supported tariff/commodity API or official data feed?
16. Does the UAE API Marketplace list an API for ICP/customs/FTA that is suitable for this use case?
17. Does TradePay's Open API cover only payments, or any other transaction data relevant to the project?
18. Is there a supported method to retrieve the company's own historical customs declaration records and supporting data?

Do not send these enquiries automatically. Prepare them for the user to review and send.

---

# PART D — REVISED APPLICATION ARCHITECTURE

## 8. One authoritative calculation engine

The uploaded plan proposes two production calculation engines, one Python and one TypeScript, with exact cross-runtime hash parity.

Revised recommendation:
- Do not maintain two independent production calculation engines by default.
- Maintain one authoritative calculation implementation.
- Use a canonical domain model.
- Keep UI code separate from financial/regulatory calculations.
- Use independent golden expected-value test cases.
- Optionally maintain a second-language verifier only if a demonstrated integration or assurance requirement justifies the extra maintenance.

The current repository is a React/TypeScript application. Do not automatically rewrite the existing engine in Python.

The architecture decision must compare:

**Option 1: Retain TypeScript as the authoritative engine**
- Reuse existing code.
- Consider a local Node service boundary if required.
- Assess future Python ERP adapter integration through a documented API.
- Assess offline packaging and local persistence.

**Option 2: Use Python as the authoritative engine**
- React/TypeScript remains the UI.
- Python provides a local calculation service/library.
- SQLite and audit evidence are managed locally.
- Odoo/ERPNext reuse may be easier at the Python package level.
- Assess the additional local service lifecycle and packaging complexity.

**Option 3: Other architecture**
- Only consider if there is a clear technical advantage.
- Do not introduce Rust, WASM, microservices or distributed architecture merely for sophistication.

Select only after inspecting the current code and evaluating:
- Existing implementation quality.
- Decimal arithmetic reliability.
- Windows local installation.
- Offline operation.
- Local persistence.
- ERP integration boundaries.
- Testability.
- Maintenance burden.
- Performance at the intended workload.

## 9. Local-first with optional online synchronisation

The calculation engine must remain usable offline.

External integration must be an optional adapter:
- When online and authorised, retrieve approved data or transaction information.
- Validate the source and response.
- Store the original response and retrieval metadata locally.
- Store effective date, retrieval timestamp, provider, version and evidence reference.
- Require review/approval before a regulatory data change becomes active where appropriate.
- Show freshness and source status.
- If the service is unavailable, continue using the last approved local snapshot with a visible staleness warning.
- If a mandatory rule is missing or expired, block or qualify the calculation rather than silently defaulting to zero.

No external API outage may corrupt local scenarios or block unrelated offline calculations.

## 10. Integration adapter design

If and when approved, create a provider-neutral boundary. Do not couple the calculation engine directly to Dubai Trade or ICP.

Potential conceptual adapters:
- `CustomsTariffDataProvider`
- `CustomsTransactionProvider`
- `TradePaymentProvider` (deferred)
- `IdentityAndSigningProvider` (deferred)
- `ErpDocumentAdapter`

Each adapter must:
- Have a documented provider contract.
- Validate inbound and outbound schemas.
- Record correlation IDs and source references.
- Handle retries and idempotency safely.
- Distinguish test/sandbox from production.
- Protect credentials and certificates.
- Avoid logging secrets or sensitive personal data.
- Preserve raw response evidence subject to provider terms.
- Expose connection status and last successful sync.
- Fail safely without changing the core calculation result silently.

No fake adapter may be labelled as a live government connection.

---

# PART E — REVISED FUNCTIONAL REQUIREMENTS

## 11. Supplier quotation intake

Required workflow:

Import → Map → Validate → Review → Confirm → Calculate.

Support:
- CSV and Excel where technically suitable.
- Different supplier spreadsheet formats.
- Multiple suppliers and multiple SKUs.
- Currency, unit, packaging and quantity normalisation.
- Freight/insurance inclusion and exclusion.
- Incoterm and delivery location.
- Validity date and payment terms.
- Minimum order quantity and lead time where available.
- Missing-field and duplicate detection.
- Original-file retention and import provenance.

Do not treat manual scenario entry as equivalent to quotation import.

## 12. SKU and product master

Support structured product data:
- SKU and description.
- Unit of measure.
- Quantity.
- Product price and currency.
- Country of origin.
- HS code and classification evidence.
- Net/gross weight.
- Dimensions/volume.
- Packaging.
- Permit/restriction attributes where relevant.

Do not infer or automatically approve HS classification solely from product description or AI suggestions.

## 13. Landed-cost engine

Support:
- Supplier product value.
- Freight.
- Insurance.
- Origin and destination logistics.
- Brokerage and clearance charges.
- Customs duty.
- Import VAT.
- Recoverable and non-recoverable tax treatment.
- Other supported charges.
- Allocation across SKUs.
- Per-unit landed cost.
- Total shipment cost.
- Cash outlay.
- Economic cost.

Support sea and air freight, with FCL/LCL where appropriate to the existing model.

Allocation methods should include only justified methods such as:
- Quantity.
- Value.
- Weight.
- Volume.
- Direct assignment.
- Other explicit method where the cost nature requires it.

Every allocation must reconcile exactly to the source charge at the currency precision. Tie-breaking must be deterministic and documented.

## 14. Incoterms

The uploaded document includes FOB, CIF and DAP sample scenarios. These are not proof that the user has approved those three as the initial Stage 1 Incoterms.

Do not treat the three as approved until the user confirms them.

The implementation must model the responsibilities and included costs for the selected Incoterms 2020 rules, including:
- Seller-paid versus buyer-paid cost components.
- Named place/port.
- Freight and insurance inclusions.
- Loading/unloading where relevant.
- Export and import clearance responsibilities.
- Import duties and taxes.
- Duplicate charge prevention.

Do not use a simplistic Incoterm-to-cost lookup without testing real cost responsibility and contractual exceptions.

## 15. UAE customs and VAT

UAE-first, with no excise in the initial vertical slice unless separately approved.

Model and evidence:
- Customs jurisdiction and customs procedure.
- HS code and national tariff extension.
- Customs valuation basis and adjustments.
- Country of origin.
- Preferential origin eligibility and supporting evidence.
- Effective-dated duty rules.
- Restrictions, prohibitions and permit requirements.
- Customs FX basis/date, distinguished from procurement reporting FX.
- Import VAT tax base and applicable treatment.
- VAT-registered versus non-registered importer scenarios.
- Recoverability eligibility and evidence.
- Cash paid at border versus tax accounted for through VAT reporting.
- Rule source, version, effective date, review date and approval.

Do not assume a generic CIF/FOB switch fully implements UAE customs valuation.
Do not assume import VAT is always paid as cash at customs.
Do not assume VAT is recoverable solely because a checkbox is selected.
Do not invent tariff rates or classification decisions.

Use official Dubai Customs, ICP and FTA materials and require expert/authority review where needed.

## 16. FX

Each rate must record:
- Base currency.
- Quote currency.
- Rate and direction.
- Source.
- Rate date.
- Effective period if applicable.
- Retrieval/entry timestamp.
- Manual or provider-sourced status.
- Approval status where required.

Validate staleness, scenario date and customs declaration date. Do not silently use stale or reversed rates.

## 17. Supplier and shipment comparison

Compare:
- Normalised supplier quotation.
- Economic landed cost.
- Border cash outlay.
- Per-SKU landed cost.
- Freight and other charges.
- Delivery lead time.
- Reliability data and source.
- Risk and unknowns.
- Margin impact.
- Assumptions and confidence limitations.

Do not recommend solely on lowest supplier price or lowest nominal landed cost.

## 18. Risk and sensitivity

Risk must distinguish:
- Measured historical data.
- User-entered assumptions.
- Estimated values.
- Missing data.
- Unknown risk.

Do not invent probabilities or claim statistical confidence without data.

Sensitivity must:
- Require a valid baseline.
- Change only the intended exposure.
- Show input and output deltas.
- Show per-SKU and total impact.
- Explain margin and ranking effects.
- Block or qualify invalid scenarios.

## 19. Estimated-versus-actual reconciliation

Add as a planned capability, with Stage 1 intake support and fuller integration later.

The system should eventually compare:
- Estimated freight versus freight invoice.
- Estimated insurance versus actual premium.
- Estimated customs duty versus assessed duty.
- Estimated brokerage/port/handling versus actual invoices.
- Estimated import VAT versus actual tax treatment.
- Estimated delivery versus actual delivery.

Show variance by cost category, SKU and shipment, with source documents and reasons.

Do not require direct Dubai Trade API access for the initial version. Support controlled manual import of actual declaration/clearance documents and invoices as a fallback.

## 20. Audit and persistence

Browser localStorage alone is not adequate as the durable audit store.

Evaluate a local database such as SQLite or another justified local persistence approach.

Retain:
- Original quotation files.
- Canonical scenario inputs.
- SKU data.
- FX snapshots.
- Regulatory rule versions and evidence.
- Calculation engine version.
- Allocation method.
- Calculation outputs.
- Validation errors and warnings.
- Imported official/customs responses where permitted.
- User actions and approval history.
- Backup/restore records.

Use a tamper-evident audit design. Do not call data immutable unless the storage and access controls genuinely support that claim.

A calculation fingerprint must include all material calculation inputs, applicable rule versions, FX snapshots, engine version and canonical serialization rules.

Hash equality is not proof of calculation correctness. Golden expected-value tests are mandatory.

## 21. Roles and governance

The uploaded plan's four selectable roles are a demonstration, not genuine security.

For a single-user local Stage 1:
- Keep permissions and approval states explicit.
- Record who performed an action where identity is available.
- Do not claim multi-user RBAC without authentication.
- Do not let the author of a tariff rule self-certify it as independently verified.
- Separate draft, submitted, reviewed, approved, active, expired and rejected states.

Genuine multi-user RBAC can be designed later if required.

## 22. ERP integrations

Stage 2, not Stage 1 implementation.

Potential targets:
- Odoo.
- ERPNext.
- Dynamics 365 Business Central.

A genuine adapter must:
- Map ERP-shaped payloads to the canonical model.
- Validate the mapping.
- Preserve external identifiers.
- Avoid modifying posted GL/inventory layers unless explicitly in scope and authorised.
- Support idempotency and error handling.
- Demonstrate round-trip and reconciliation tests.

Static payload examples and generated JSON are simulations, not integrations.

---

# PART F — TESTING AND QUALITY

## 23. Required independent tests

At minimum:
- Decimal arithmetic and rounding.
- Currency exponent handling.
- Penny-remainder allocation.
- Quantity/value/weight/volume allocation.
- Multiple SKUs.
- Freight and insurance.
- Incoterm included-cost/double-count checks.
- Customs valuation and duty.
- VAT base and importer treatment.
- Recoverable/non-recoverable tax.
- FX direction, staleness and dates.
- Effective-dated rule selection.
- Conflicting tariff rules.
- Missing source evidence.
- HS classification not verified.
- Duplicate line identifiers.
- Invalid dates and numeric values.
- Unknown risk.
- Sensitivity validity and exposure targeting.
- Comparison eligibility.
- Calculation fingerprint changes.
- Backup and restore.
- CSV/Excel import validation.
- Official API adapter contract tests if an approved API is eventually available.

Golden tests must use independently calculated expected values. Do not compare a function to itself.

## 24. UI and capability honesty

Keep useful existing UI. Do not redesign the application wholesale.

Remove or relabel claims such as:
- Live integration.
- Automated customs verification.
- Immutable ledger.
- Real ERP connection.
- Official tariff lookup.

unless the capability is genuinely implemented and verified.

Clearly label:
- Synthetic demonstration data.
- Imported user data.
- Official-source data.
- Manually entered assumptions.
- Simulated ERP payloads.
- Sandbox API results.
- Production API results.

---

# PART G — STAGES AND APPROVAL GATES

## 25. Stage 0 — Read-only audit and design validation (current authorised task)

This is the only task currently authorised.

AI Studio must:
1. Inspect the complete imported repository and current commit.
2. Read the uploaded `implementation_plan.md`.
3. Compare it with this revised guideline.
4. Trace every feature to actual files and code.
5. Identify confirmed, partial, missing, defective and unverified functionality.
6. Review existing calculation architecture and decide whether TypeScript or Python should be the one authoritative engine.
7. Research the official government integration routes listed above.
8. Identify what is confirmed, what is not publicly documented and what requires direct provider confirmation.
9. Prepare a revised architecture decision record.
10. Prepare a revised requirements traceability matrix.
11. Prepare a Stage 1 scope and acceptance criteria.
12. Prepare a list of decisions that require the user's approval.
13. Stop. Do not modify the repository.

Deliver:
- Current-state code audit.
- Feature traceability matrix.
- Defect/root-cause register.
- Government integration feasibility matrix.
- Proposed architecture and trade-offs.
- Revised Stage 1 functional specification.
- Stage 2 integration plan.
- Open decisions and questions.
- Risks and dependencies.
- Proposed build sequence and test strategy.

## 26. Stage 1 — Standalone product (not yet approved)

Proposed:
- Local Windows application.
- One authoritative calculation engine.
- Durable local persistence.
- UAE-first rules and evidence.
- Quote and SKU intake.
- Sea and air.
- Three Incoterms only after confirmation.
- Customs duty and VAT controls.
- Supplier/shipment comparison.
- Margin, risk and sensitivity.
- Explainable recommendations.
- Audit history, reports, backup and restore.
- Optional approved tariff-data synchronisation only if a supported API/feed exists.

## 27. Stage 2 — Integrations (not yet approved)

Proposed independent workstreams:
- Odoo adapter.
- ERPNext adapter.
- Dynamics 365 Business Central adapter.
- Dubai Customs Mirsal 2 B2G investigation and possible integration, subject to eligibility, technical documentation and written approval.
- ICP tariff/commodity data API/feed, subject to availability and permission.
- FTA integration only if an appropriate supported interface is confirmed.
- Customs broker data integration if direct B2G is unavailable or commercially unsuitable.

Do not assume government integration and ERP integration are the same workstream.

## 28. Stage 3 — Broader release (future)

Potential:
- Integrated modular release.
- Additional ERP systems where justified.
- Additional GCC regulatory packs with independent validation.
- More official data providers.
- Estimated-versus-actual cost intelligence.
- Additional workflow automation.

---

# PART H — AI STUDIO MASTER PROMPT FOR THE CURRENT REVIEW

Paste the following into Google AI Studio Build mode after importing the repository and making the uploaded plan and this guideline available to the model.

---

## ROLE

Act as an independent senior software, procurement, international trade, customs and financial systems review team.

You are reviewing an existing Supply Chain Cost & Landed-Cost Intelligence application and its proposed implementation plan.

You are NOT authorised to build the application.

## AUTHORISATION LIMIT

This is a READ-ONLY INVESTIGATION AND DESIGN REVIEW.

Do not:
- Edit source files.
- Create or delete files.
- Install packages.
- Change dependencies.
- Create migrations.
- Change configuration.
- Create branches or commits.
- Push to GitHub.
- Deploy or publish.
- Call any live government API.
- Submit any customs declaration.
- Use credentials or attempt portal automation.
- Modify the uploaded implementation plan.

If the environment automatically proposes code changes, do not accept them.

## REQUIRED INVESTIGATION

### 1. Repository baseline
- Identify repository, branch and exact commit.
- Inspect all relevant files and project instructions.
- Identify actual application framework and runtime.
- Map existing modules, calculations, persistence, exports, tests and workflows.
- Do not assume prior audit findings remain true.

### 2. Uploaded proposal assessment
Review `implementation_plan.md` critically.

Identify:
- Good decisions to retain.
- Decisions that are not industry-practical.
- Features that are demonstrations rather than production functionality.
- Missing procurement/import workflows.
- Missing controls and test evidence.
- Contradictions with the local-first requirement.
- Statements presented as confirmed that have not actually been approved by the user.

### 3. Calculation engine architecture
Assess whether the existing TypeScript engine should remain authoritative or whether a Python engine is justified.

Do not propose two independent production calculation engines by default.

Compare options against:
- Existing code reuse.
- Decimal arithmetic.
- Windows deployment.
- Offline execution.
- Local persistence.
- Odoo/ERPNext/Dynamics integration.
- Maintenance and testability.

Recommend one authoritative engine and explain the trade-offs.

Treat cross-language parity as an optional conformance-testing technique, not an automatic production requirement.

### 4. Dubai Trade and UAE government integration
Research and distinguish:
- Dubai Customs Mirsal 2 B2G.
- Dubai Trade TradePay Open API.
- UAE PASS identity and signing.
- ICP Central Customs Tariff System.
- UAE API Marketplace.
- FTA/EmaraTax services and any available supported API.
- Customs broker data exchange.

For each, report:
- Exact provider and service.
- Intended function.
- Whether an official API or data feed is publicly documented.
- Whether technical specifications are public.
- Authentication requirements known from official material.
- Eligibility and onboarding known from official material.
- Whether written approval is required.
- Sandbox/UAT availability, if confirmed.
- Data fields and operations actually documented.
- Unknowns requiring direct provider confirmation.
- Relevance to Stage 1, Stage 2 or defer.

Use official provider documentation first. Cite URLs and publication/update dates.

Do not confuse a payment API with a customs API.
Do not confuse UAE PASS portal login/signing with a machine-to-machine API.
Do not claim that a historical B2G protocol is the current protocol.
Do not scrape portals or reverse engineer private endpoints.
Do not invent API endpoints, credentials, schemas or access rights.

### 5. Revised requirements matrix
For every requirement in this guideline, classify:
- Implemented.
- Partial.
- Missing.
- Defective.
- Not verified.

Provide actual source files and code evidence. A UI button or static sample is not proof of implementation.

### 6. Revised architecture
Recommend:
- One calculation engine.
- Canonical data model.
- Local database and backup approach.
- Rule and evidence lifecycle.
- Audit and fingerprint model.
- Optional external provider adapters.
- Offline/online synchronisation boundary.
- Actual-versus-estimated cost workflow.
- ERP integration boundary.

Separate Stage 1 from Stage 2 and Stage 3.

### 7. Financial and regulatory correctness
Critically assess:
- UAE customs valuation.
- HS classification.
- Origin and preferential duty.
- Customs FX date and basis.
- Import VAT base and importer VAT status.
- Recoverability.
- Incoterms 2020 responsibility.
- Allocation methods.
- Risk and sensitivity methodology.

Separate verified legal facts from assumptions and unresolved interpretation. Do not fabricate a rate or legal answer.

### 8. Final deliverables
Return:
A. Executive assessment.
B. Repository baseline.
C. Requirements-to-code traceability matrix.
D. Confirmed defect/root-cause register.
E. Dubai Trade/UAE integration feasibility matrix.
F. Proposed architecture decision record with alternatives.
G. Revised Stage 1 specification.
H. Stage 2 integration plan.
I. Test and acceptance plan.
J. Unresolved business decisions requiring user approval.
K. A proposed implementation sequence.

## STOP CONDITION

After producing the review and recommendations, STOP.

Do not start implementation.

Do not mark the application approved or ready to build.

The user will review the findings, resolve open decisions and explicitly authorise the next phase.

---

# PART I — DECISIONS STILL REQUIRING USER CONFIRMATION

The review must identify these questions, but must not guess the answers:

1. Are FOB, CIF and DAP the three initial Incoterms, or are different three intended?
2. Is the company primarily the importer of record, or does a customs broker normally submit declarations on its behalf?
3. Does the company have a Dubai Customs/Dubai Trade registration and an active account?
4. Approximately how many customs declarations does the company process per month/year? This may affect B2G eligibility and commercial value.
5. Is direct customs declaration submission a desired future workflow, or is retrieving the company's own declaration results and actual charges sufficient?
6. Is ICP tariff data synchronisation a Stage 1 requirement if an authorised API/feed exists, or is a controlled manual update acceptable initially?
7. Should the initial product support only Dubai/Jebel Ali imports, or multiple UAE emirates/customs jurisdictions?
8. Should actual-versus-estimated cost reconciliation be included in Stage 1 or designed for Stage 2?

Do not block the read-only review while waiting for these answers. Mark them unresolved.

---

# PART J — SOURCE REGISTER

Official sources reviewed for this revision:

1. Dubai Customs — Mirsal 2 B2G service:
   https://www.dubaicustoms.gov.ae/en/mobile/Pages/newsdetails.aspx?itemid=254

2. Dubai Customs — B2G integration and web-service description:
   https://www.dubaicustoms.gov.ae/en/mobile/pages/newsdetails.aspx?itemid=229

3. Dubai Customs — B2G channel recognition:
   https://www.dubaicustoms.gov.ae/en/mobile/pages/newsdetails.aspx?itemid=748

4. Dubai Customs Notice 10/2026 — UAE PASS signing mechanism:
   https://www.dubaicustoms.gov.ae/ar/PoliciesAndNotices/Notices/CN10_2026.pdf

5. Dubai Trade — TradePay:
   https://www.dubaitrade.ae/en/products/tradepay

6. Dubai Trade — API for Seamless Integration:
   https://www.dubaitrade.ae/en/component/content/article/api-for-seamless-integration?catid=276

7. ICP — Central Customs Tariff System:
   https://icp.gov.ae/en/central-customs-tariff-system/

8. UAE Government — UAE API Marketplace:
   https://u.ae/en/about-the-uae/digital-uae/digital-transformation/platforms-and-apps/uae-api-marketplace

9. Dubai Customs — Submit Customs Declaration:
   https://www.dubaicustoms.gov.ae/en/mobile/Pages/ServiceDescription.aspx?serviceid=18

10. FTA — VAT on imports FAQ:
    https://tax.gov.ae/en/faq.aspx?keyword=Will+VAT+be+paid+on+imports

11. FTA — VAT Importers User Guide:
    https://tax.gov.ae/-/media/Files/EN/PDF/Summary/VATImportersUserGuideRegisteredNonregisteredEnglishOnePage2.pdf

12. FTA — UAE e-Invoicing:
    https://tax.gov.ae/en/taxes/Vat/uae.einvoicing.aspx

**Evidence caution:** The existence of a government service does not establish that an API is publicly available. Historical integration announcements do not establish current protocol or eligibility. Current written provider confirmation and technical documentation are required before implementation.
