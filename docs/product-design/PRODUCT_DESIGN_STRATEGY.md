# Restaurant Management & Accounting Product Design Strategy

**Status:** Product design foundation / proposal  
**Repository:** `Ayob1371/shop-monorepo`  
**Branch:** `chore/ecc-adoption-blueprint`  
**Audience:** Product owner, product strategy, UX/UI, restaurant-domain, accounting, architecture, QA and engineering roles.

This document establishes the product experience direction before detailed screen design or implementation. It is a proposal to validate, not a claim that the current application already provides these capabilities.

## 1. Product ambition

Build a professional restaurant and fast-food operating system in which accounting is the trusted financial core, while point of sale, orders, kitchen, inventory, purchasing, customer relationships and online channels work as one coherent product.

The product must feel credible to owners familiar with established Iranian accounting products, while being easier to learn and more connected to day-to-day restaurant operations. It should not look like a generic admin template with accounting labels added.

The intended competitive promise is:
- Professional operational and financial workflows.
- Clear, predictable pricing and practical human support.
- Fast everyday work for cashiers and managers.
- Reliable financial records and traceable stock movements.
- Offline-capable local operation with controlled synchronization when connectivity returns.
- Optional online ordering and restaurant website integration.

These are product goals and hypotheses. Customer interviews, competitor workflow research and usability testing are required before treating them as validated differentiators.

## 2. Target users and their primary jobs

Design around tasks and permissions, not one universal dashboard.

| User role | Primary job | Experience priority |
|---|---|---|
| Owner / business manager | Understand business health, profit drivers, cash, liabilities and exceptions | Decision clarity, trustworthy summaries, drill-down |
| Accountant / bookkeeper | Reconcile accounts, review documents, close periods and produce reports | Accuracy, audit trail, keyboard efficiency |
| Cashier | Open shift, take orders, accept payment, issue receipt and close shift | Speed, low error rate, touch-friendly controls |
| Restaurant manager | Monitor sales, staff, shifts, stock alerts and operational exceptions | Live operational overview and action queues |
| Storekeeper / purchasing operator | Receive goods, record waste, transfer stock and manage suppliers | Traceability, units, barcode and batch-friendly flows |
| Kitchen staff | See prioritized tickets and update preparation status | High legibility, minimal interaction, resilient display |
| Multi-branch owner | Compare branches and control shared policies | Consolidated reporting with branch-level drill-down |

Do not expose every feature to every role. Navigation, actions and data visibility must follow server-enforced permissions.

## 3. Experience principles

1. **Trust before decoration.** Every amount, balance and report must be explainable and traceable to source transactions.
2. **Fast paths for frequent work.** Cashier and shift operations should require minimal navigation and avoid unnecessary dialogs.
3. **Progressive disclosure.** Keep the default view calm; expose advanced accounting detail when the user asks for it.
4. **Familiar accounting, better operations.** Use recognizable accounting concepts and terminology, but connect them naturally to restaurant workflows.
5. **One source of truth.** Orders, payments, stock movements and ledger effects must not become disconnected copies.
6. **Actionable dashboards.** Every alert or KPI should lead to a relevant list, document or next action.
7. **Recoverable workflows.** Errors, network interruptions, duplicate submissions and device failures must have clear recovery paths.
8. **Accessible and localized.** Persian RTL is a first-class experience; support LTR English without mirrored-layout defects.
9. **Consistent across devices.** Desktop is the primary environment for administration and accounting; touch-first layouts support POS and operational devices.
10. **Honest system status.** Clearly show offline, syncing, sync failure, pending and completed states.

## 4. Proposed information architecture

The following is a first navigation hypothesis. Validate it against real restaurant workflows and the current codebase before implementation.

### Main workspace
- Overview
- Sales & Orders
  - POS / New sale
  - Orders
  - Returns and discounts
  - Receipts
  - Online orders
- Accounting
  - Financial overview
  - Cash and bank
  - Accounts receivable
  - Accounts payable
  - Journal / ledger
  - Income and expenses
  - Financial statements and reports
  - Period closing
- Inventory
  - Items and ingredients
  - Stock levels
  - Stock movements
  - Recipes and production consumption
  - Waste and adjustments
  - Transfers
  - Stocktaking
- Purchasing
  - Suppliers
  - Purchase requests / orders
  - Goods receipt
  - Supplier invoices
  - Purchase returns
- Restaurant Operations
  - Tables and service areas
  - Kitchen display / preparation queue
  - Shifts and cash closing
  - Staff and roles
- Customers
  - Customer directory
  - Loyalty / customer club
  - Feedback and support
- Online Presence
  - Menu and ordering website
  - Online order synchronization
  - Website settings
- Reports & Analytics
- Settings
  - Business profile and branches
  - Taxes and document numbering (subject to verified local requirements)
  - Currency display and payment-terminal mapping
  - Users and permissions
  - Devices, printers and integrations
  - Backup, synchronization and audit history

Navigation labels and grouping are provisional. Avoid adding every module to the first release.

## 5. Dashboard direction

The owner dashboard should answer, at a glance:
- How much have we sold today?
- What is the actual gross margin / estimated profit, and what assumptions affect it?
- How much cash should be in each cash drawer?
- What is owed to us and what do we owe suppliers?
- Which ingredients are low, wasted or unusually expensive?
- Which branches, channels or shifts need attention?
- Which transactions or synchronization jobs need review?

Dashboard rules:
- Distinguish sales, collected payments, revenue recognition and profit; never present them as interchangeable.
- Show the date range, branch, channel and comparison basis for every metric.
- Label estimates and incomplete data.
- Every KPI must drill into its supporting transactions.
- Avoid vanity charts that do not support a decision.
- Support a clean empty state for a new restaurant without fabricated demo figures.

## 6. Visual design direction

The desired visual character is **confident, calm, precise and premium**, not flashy or crowded.

### Visual language
- Use a restrained neutral foundation with one distinctive brand accent and semantic colors reserved for statuses.
- Use typography with excellent Persian numeral, Latin numeral and mixed-script support.
- Establish a consistent spacing scale, grid, border, radius, elevation and icon system.
- Prefer clear hierarchy, aligned numeric columns and strong table readability.
- Use charts sparingly and provide exact values, labels and accessible alternatives.
- Avoid excessive gradients, glass effects, oversized cards, decorative animation and dense dashboards.
- Use motion only to communicate state changes and preserve perceived speed.

### Core component families
- Application shell: sidebar, top bar, branch switcher, global search, user menu and system-status indicator.
- Data tables: sorting, filtering, column visibility, saved views, bulk actions, pagination and export.
- Financial values: aligned amount, currency/unit, debit/credit and balance presentation.
- Forms: explicit labels, inline validation, keyboard navigation, safe defaults and unsaved-change handling.
- Documents: invoice, receipt, purchase document, journal entry and shift-close summary.
- Operational panels: POS product selector, cart, payment panel, kitchen ticket and stock alert.
- Feedback: toast, confirmation, inline warning, empty state, loading skeleton and recoverable error.

## 7. Critical financial and operational invariants

These are requirements to validate and test, not assumptions that current code already guarantees them.

- Store monetary values with exact decimal-safe representations; never use binary floating-point for money calculations.
- Keep currency and unit semantics explicit. If the UI/accounting display is configured for toman, the payment terminal integration must still send the required rial amount. Conversion must be centralized, explicit, tested and auditable.
- Changing the display unit must not silently mutate historical economic values or corrupt posted documents. Define whether this is a display preference or a controlled document conversion policy before implementation.
- Posted accounting entries require traceable correction/reversal, not silent edits.
- Every payment, refund, discount, stock movement and shift cash adjustment must have a source document and audit history.
- Order/payment/stock/ledger effects must be transactionally consistent where required and idempotent under retries.
- Recipe consumption must record ingredient units, conversion rules and recipe/version assumptions.
- Offline-created transactions need stable identifiers, timestamps, conflict rules and safe replay; synchronization must never duplicate financial or inventory effects.
- Tenant and branch boundaries must be enforced on the server for every relevant operation.
- Tax, invoicing and statutory reporting requirements require current jurisdiction-specific validation; do not infer them from UI conventions.

## 8. Offline and synchronization experience

Offline support is a product experience, not merely a technical checkbox.

The interface must distinguish:
- Online and synchronized.
- Offline and accepting locally supported work.
- Synchronization in progress.
- Pending transactions.
- Synchronization failed and retry available.
- Conflict requiring review.

For each offline-capable workflow, specify:
- What can be created or edited offline.
- What is read-only or unavailable.
- How local data is protected on shared devices.
- How duplicate submissions are prevented.
- How conflicts are resolved and who can resolve them.
- What the cashier sees if a payment terminal or printer is unavailable.

Do not claim full offline accounting until data ownership, local persistence, encryption, synchronization and reconciliation have been proven.

## 9. Design and delivery workflow

Use this sequence for each major module:

1. Discover the user, job, pain point and current workaround.
2. Gather customer evidence and inspect competitor workflows.
3. Map current and proposed user journeys.
4. Define business rules, permissions, data ownership and edge cases.
5. Produce low-fidelity wireframes and task flows.
6. Review with restaurant-domain, accounting, architecture and security specialists.
7. Create a visual design system and high-fidelity screen specifications.
8. Test prototypes with representative users and realistic data.
9. Approve acceptance criteria before implementation.
10. Implement in a bounded scope and compare the result against the approved design.
11. Run functional, financial, accessibility, offline/recovery and regression tests.
12. Release behind appropriate controls and collect support/usage feedback.

Every design decision should link to a user need, business rule or evidence source. Record unresolved assumptions instead of hiding them.

## 10. Recommended design sequence

### Design 00 — Product foundation
- Confirm product scope, target restaurant segments and launch market.
- Map current repository capabilities against the intended product.
- Create a terminology dictionary and evidence / assumption register.
- Define brand direction and design principles.

### Design 01 — Application shell and owner dashboard
- Navigation and responsive shell.
- Branch context, global search and system status.
- Owner overview and drill-down rules.
- Permission-aware navigation.

### Design 02 — Cashier / POS
- Fast order entry, product modifiers and notes.
- Dine-in / takeaway / delivery distinction where required.
- Discounts, split payment, refund and receipt flows.
- Shift opening, cash drawer and shift closing.
- Touch and keyboard behavior; offline interruption states.

### Design 03 — Accounting core
- Chart of accounts and opening balances.
- Cash/bank, receivables, payables and journal workflows.
- Source-document links, reconciliation and period close.
- Exact monetary and currency rules.

### Design 04 — Inventory, recipes and purchasing
- Units and conversions, stock movements and stocktaking.
- Recipe costing, waste and theoretical vs actual consumption.
- Supplier purchasing, goods receipt and invoice matching.

### Design 05 — Kitchen, online channels and customer experience
- Kitchen display and order status.
- Online menu and order synchronization.
- Customer profiles, loyalty and support.

### Design 06 — Multi-branch, analytics and advanced administration
- Branch comparison and consolidated reporting.
- Central policies with branch-specific permissions.
- Advanced analytics and automation only after data quality is proven.

## 11. Definition of design readiness

A module is not ready for implementation until it has:
- Identified target role and primary job.
- User journey and screen inventory.
- Approved information hierarchy and navigation entry point.
- Wireframe or annotated layout for important screens.
- All relevant states: loading, empty, validation, permission denied, error, offline, retry and success.
- Business rules and financial consequences documented.
- Role/permission matrix.
- Responsive, RTL/LTR, accessibility and keyboard/touch considerations.
- Acceptance criteria and test scenarios.
- Open assumptions and decisions explicitly listed.

## 12. Immediate next activity

Start with **Design 00 — Product foundation**, then design the application shell and owner dashboard before detailed module screens. Do not start by decorating the current dashboard or implementing isolated screens. First inspect existing modules and map what is already real, partial, mock/test-only or missing.

The first review package should contain:
1. Current capability map from the repository.
2. Product scope and release boundaries.
3. User-role and permission map.
4. Navigation tree.
5. Dashboard information hierarchy.
6. Visual design direction and token proposal.
7. Risks, assumptions and questions requiring owner decisions.
