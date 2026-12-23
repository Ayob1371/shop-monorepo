# Release 1 Scope and Product Decision Register

**Status:** Proposed product boundary; requires validation with restaurant operators.  
**Branch:** `chore/ecc-adoption-blueprint`  
**Purpose:** Prevent scope sprawl and define a coherent first product that can be sold, supported and verified.

## 1. Product outcome

Release 1 should let a small restaurant or fast-food business operate its daily sales and basic financial/inventory workflows with dependable records and understandable reports. It should not attempt to launch every advanced module at once.

The release must deliver one complete, traceable vertical workflow:

**Configure business → create menu/items → open register/shift → create order → accept and record payment → issue receipt → record stock/cost effects where configured → close shift → review reconciled daily summary.**

A workflow is in scope only when its permissions, failure paths, audit history, data persistence and tests are included.

## 2. Target initial segment

Provisional segment:
- Independent restaurant, café or fast-food operator.
- One location initially, with a path to additional branches.
- Owner or manager needs simple visibility without a full-time finance team.
- Cashier needs a fast, reliable sales screen.
- Accountant/bookkeeper needs traceable documents and exportable records.

Validate this segment with interviews. Do not assume one interview or competitor complaint represents the whole market.

## 3. Release 1 capability boundary

### Must-have for a credible paid pilot
1. Business setup, branch/register configuration and role permissions.
2. Menu/catalog and modifier configuration.
3. POS order entry for agreed service modes.
4. Payment recording with explicit states and manual/cash/card workflows appropriate to the pilot.
5. Receipts and order history.
6. Shift opening, cash movement and controlled shift close.
7. Basic customer/supplier records if needed by the selected pilot workflow.
8. Core inventory item/ingredient ledger and goods receipt if inventory is part of the pilot promise.
9. Basic accounting foundation: chart of accounts policy, source-document posting, cash/bank records and auditable corrections.
10. Operational sales and shift reports with definitions and drill-down.
11. Tenant isolation, backups, audit history and support diagnostics.
12. Persian RTL, local date/number formatting and explicit currency semantics.

### Conditional / pilot-specific
- Recipe costing and gross margin: only if recipe versioning, units, purchase costs and stock movements reconcile.
- Online orders: only if one real channel integration is selected and end-to-end tested.
- Offline POS: only after local persistence, encryption, stable IDs, idempotent sync and conflict recovery are proven.
- Card terminal integration: only after a real supported device/provider contract is tested, including rial amount semantics.
- Multi-branch: defer broad consolidated accounting until branch ownership and permission model are proven.

### Explicitly out of Release 1
- AI forecasting and automated business recommendations.
- Full loyalty/marketing automation.
- Marketplace/aggregator integrations across many providers.
- Restaurant website builder as a self-service product.
- Advanced payroll, HR and statutory accounting unless validated as essential to the first target segment.
- Complex manufacturing/production planning.
- Arbitrary custom workflow builder.
- Claims of complete offline accounting.
- Net profit dashboard KPI before all relevant costs and accounting close are reliable.

## 4. Packaging and commercial hypothesis

Potential packaging to validate:
- **Core:** POS, order history, shifts, essential reports and support.
- **Operations:** inventory, purchasing and recipe costing after their quality gates.
- **Online:** ordering channel/website integration.
- **Multi-branch:** branch permissions and consolidated reporting after isolation verification.
- **Setup/custom services:** migration, menu setup, hardware setup and custom website work priced separately.

Pricing hypothesis: transparent subscription tiers with clear limits and support commitments. Avoid promising unlimited custom development or unlimited support inside a low-cost subscription.

Before choosing prices, measure:
- Support minutes per customer per month.
- Onboarding and data-migration effort.
- Hosting, messaging, payment/provider and backup costs.
- Hardware support burden.
- Gross margin per account at realistic usage.
- Churn and willingness to pay.

## 5. Product success measures

For a paid pilot, track:
- Time from setup to first successful sale.
- Order-entry completion time and correction rate.
- Failed/duplicate payment or order rate.
- Shift-close completion rate and unexplained cash variance.
- Reconciliation difference between order, payment and ledger.
- Stock movement accuracy for enabled inventory workflows.
- Support response time and resolution time.
- Weekly active usage by role.
- Pilot conversion to paid subscription and retention.

Do not optimize vanity metrics such as number of screens or feature count.

## 6. Decision register

| ID | Decision / assumption | Current status | Owner / evidence needed | Blocking area |
|---|---|---|---|---|
| D-01 | Initial customer segment is independent single-branch restaurant/fast-food | Hypothesis | Interview 8–12 operators across formats | Release scope |
| D-02 | Persian RTL is first launch locale; English follows | Proposed | Product owner and pilot customer | UX/content |
| D-03 | Canonical stored currency/unit and display conversion policy | Open / critical | Accounting expert; sample invoices and terminal contract | All financial paths |
| D-04 | Payment states and authoritative collected-funds definition | Open / critical | Payment provider/device docs and accounting review | Dashboard/finance |
| D-05 | Tax configuration and effective-date rules | Open / critical | Qualified local accounting/tax validation | Invoicing/finance |
| D-06 | Required service modes for first pilot | Open | Operator workflow interviews | POS |
| D-07 | Offline scope: which exact POS operations remain available | Open / critical | Architecture and failure-mode prototype | POS/sync |
| D-08 | First supported card terminal/provider | Open | Actual device and integration contract | Payments |
| D-09 | Inventory included in first paid pilot or second package | Open | Pilot customer pain and workflow study | Inventory |
| D-10 | Recipe costing method and historical cost policy | Open / critical if margin shown | Restaurant accountant and domain expert | Costing |
| D-11 | Hosting, data residency, backup and recovery commitments | Open | Threat model, cost model and operational test | Commercial launch |
| D-12 | Support hours, channels and response commitments | Open | Support capacity and cost model | Pricing |
| D-13 | Data migration/import scope from incumbent software | Open | Sample exports and migration rehearsal | Onboarding |
| D-14 | Single-PC, LAN and cloud deployment support at launch | Proposed staged rollout | Architecture spike and hardware test | Deployment |

No open decision should be converted into a hidden implementation assumption. Record the decision, rationale, date and evidence when resolved.

## 7. Validation plan

### Customer discovery
Interview 8–12 owners/managers and 3–5 cashiers/bookkeepers. Ask them to demonstrate their current workflow, not merely rate feature ideas. Capture:
- Current software and hardware.
- Daily order/payment/shift-close flow.
- Common errors and workarounds.
- Support issues and actual response experience.
- Monthly cost and what they consider fair.
- Migration barriers and fear of changing software.
- Must-not-fail operations during internet or power interruption.

### Prototype validation
Test clickable or paper prototypes for:
- POS order creation and payment.
- Shift close and cash discrepancy.
- Daily sales report and drill-down.
- Purchase receipt / stock movement if in pilot.

Measure task completion, errors, time, comprehension and confidence in financial figures.

### Paid pilot gate
Do not call a pilot successful solely because a customer agrees to try it. Require real operational usage, reconciled records, support measurement and an explicit willingness-to-pay decision.

## 8. Release gates

Release 1 is not launch-ready until:
- [ ] The chosen vertical workflow is complete end-to-end.
- [ ] Tenant and branch isolation tests pass.
- [ ] Monetary precision, currency and tax policies are explicit and tested.
- [ ] Payment lifecycle and shift reconciliation are trustworthy.
- [ ] Backup and restore have been rehearsed.
- [ ] Role permissions and audit history cover sensitive actions.
- [ ] Offline behavior is either proven or clearly excluded from the paid promise.
- [ ] Pilot hardware and supported browsers/devices are tested.
- [ ] Support process, escalation and incident communication exist.
- [ ] At least one representative restaurant completes a real pilot workflow.
- [ ] No production screen displays fabricated operational/financial data.
- [ ] Known limitations and migration boundaries are disclosed.

## 9. Product-owner decisions needed before implementation

The following are intentionally left open rather than guessed:
1. First restaurant format and service modes.
2. Canonical currency storage and terminal integration contract.
3. Tax policy validation and invoice requirements.
4. Exact offline promise for the first release.
5. First real payment terminal/provider.
6. Whether inventory and recipe costing are in the first paid pilot.
7. First deployment mode to support and test.
