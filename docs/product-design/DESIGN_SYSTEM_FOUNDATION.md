# Design System Foundation

**Status:** Proposed foundation — review and validate before implementation  
**Product:** Restaurant management and accounting platform  
**Branch:** `chore/ecc-adoption-blueprint`  
**Scope:** Visual language, design tokens, typography, layout, component behavior, localization and accessibility.

This document defines a coherent starting point for detailed screen design. It is not evidence that these tokens or components are already implemented in the application. Values are design proposals and must be checked in real screens, with contrast tooling and representative users, before being treated as final.

## 1. Design-system goals

The interface must communicate five qualities:

1. **Financial trust:** amounts, balances, documents and audit history look precise and dependable.
2. **Operational speed:** frequent cashier and kitchen actions are easy to find and complete.
3. **Professional restraint:** the product feels purpose-built, not like a generic admin template.
4. **Clarity at scale:** dense accounting tables remain readable without turning every screen into a wall of cards.
5. **Localization by design:** Persian RTL and English LTR are both first-class; mixed-script amounts, dates and identifiers remain legible.

The system should support three distinct work modes while retaining one visual identity:
- **Management:** information-dense, analytical, desktop-first.
- **Cashier / POS:** touch-friendly, high-contrast, low-friction.
- **Kitchen / operations:** glanceable, large type, minimal controls.

## 2. Brand direction options

Three directions were considered:

| Direction | Character | Strength | Risk |
|---|---|---|---|
| A. Institutional navy + teal | Calm, precise, modern financial software | Strong trust signal; works across accounting and operations | Can feel generic if the accent and typography are not distinctive |
| B. Deep charcoal + amber | Warm, hospitality-led, premium | Connects to restaurant culture and food service | Amber can become decorative or reduce financial-product seriousness |
| C. Cobalt + cool neutrals | Modern, energetic, technology-forward | Clear interaction emphasis and strong digital identity | Can feel like a generic SaaS dashboard |

### Recommended starting direction: A — Institutional navy + teal

Use a warm-neutral canvas, deep ink/navy for structure, and a restrained teal accent for primary actions and selected states. Keep semantic status colors independent from the brand accent. Avoid gradients as a defining brand feature.

This is a reasoned starting hypothesis, not a final brand approval. Validate it with a POS screen, a financial ledger, and the owner dashboard before locking it.

## 3. Color tokens

### 3.1 Proposed primitive palette

| Token | Value | Intended use |
|---|---|---|
| Ink 950 | `#14212B` | Main text, dark navigation |
| Ink 800 | `#263746` | Secondary headings |
| Ink 650 | `#526575` | Secondary text |
| Slate 500 | `#718392` | Muted labels, icons |
| Slate 300 | `#CBD5DC` | Borders and separators |
| Slate 200 | `#E2E8EC` | Subtle borders |
| Slate 100 | `#F1F4F5` | Quiet surface |
| Canvas | `#F7F8F7` | Application background |
| White | `#FFFFFF` | Cards, forms, tables |
| Navy 900 | `#172C3A` | Sidebar / strong structural surface |
| Teal 700 | `#087E78` | Primary action, active navigation |
| Teal 100 | `#DDF3EF` | Selected / soft accent surface |

### 3.2 Semantic tokens

| Semantic token | Proposed value | Meaning |
|---|---|---|
| Text primary | `#172630` | Main readable content |
| Text secondary | `#526575` | Supporting content |
| Surface page | `#F7F8F7` | Main page canvas |
| Surface raised | `#FFFFFF` | Panels, menus, dialogs |
| Border default | `#D6DEE3` | Component boundary |
| Action primary | `#087E78` | Main action |
| Action primary hover | `#066B66` | Hover / pressed emphasis |
| Focus ring | `#2563A6` | Keyboard focus |
| Success | `#18794E` | Completed / healthy |
| Warning | `#9A6700` | Needs attention |
| Danger | `#B42318` | Failed / destructive |
| Info | `#245EA8` | Informational |

Semantic colors must never be the only way to communicate meaning. Pair them with text, icons or status labels. Do not use green/red to represent financial profit/loss without explicit labels and accessible contrast.

### 3.3 Color usage rules

- Primary teal is reserved for the main action, active navigation and meaningful selection.
- Do not color every card, icon or chart series with the brand accent.
- Destructive actions use danger styling and require clear confirmation when irreversible.
- Warning means attention is needed; it does not automatically mean an operation failed.
- Disabled controls must remain legible and must not be confused with read-only values.
- Charts use a restrained categorical palette with labels and exact-value tooltips; do not rely on color alone.
- Verify every foreground/background pair against WCAG 2.2 AA: 4.5:1 for normal text and 3:1 for large text and meaningful non-text UI boundaries. The proposed hex values are not certified until measured in context.

## 4. Typography

### 4.1 Typeface strategy

Use a high-quality Persian-capable sans family with reliable Arabic-script shaping, plus a compatible Latin fallback. Candidate for evaluation: **Vazirmatn** (subject to confirming the exact upstream release, license notice, font files and deployment terms before bundling). Do not silently substitute a font with uncertain licensing.

Recommended stack concept:
- Persian and general UI: Vazirmatn, then system sans-serif fallbacks.
- Latin UI: the same family where glyph quality is good; otherwise a carefully tested Latin companion.
- Numeric data: tabular numerals enabled wherever supported; use consistent digit policy per locale.
- Monospaced text: system monospace for IDs, references, technical codes and logs only.

Do not mix multiple Persian fonts within one workflow. Font fallback must be tested for Persian, Arabic, Kurdish if required, Latin, punctuation, currency symbols and mixed strings.

### 4.2 Type scale

| Token | Size / line height | Use |
|---|---|---|
| Display | 30 / 40 px | Rare page-level headline |
| H1 | 24 / 34 px | Page title |
| H2 | 20 / 30 px | Major section |
| H3 | 16 / 26 px | Panel / subsection title |
| Body | 14 / 22 px | Default UI text |
| Body small | 13 / 20 px | Supporting text |
| Label | 12 / 18 px | Field labels, metadata |
| Numeric KPI | 28–32 / 36–40 px | High-priority summary values |
| Table | 13–14 / 20–22 px | Dense business data |
| POS product | 15–18 / 22–26 px | Touch product selection |

These are starting sizes. Never shrink critical financial values, field labels or status text just to fit a crowded layout.

### 4.3 Numeric and financial typography

- Use tabular numerals for amounts, quantities, percentages and aligned columns.
- Align numeric table values consistently to the locale's reading direction and accounting convention.
- Keep currency/unit labels visually distinct from the amount, but do not separate them so far that ambiguity results.
- Show negative values with an explicit minus sign and/or parentheses according to the chosen accounting convention; document the convention globally.
- Do not mix Persian and Latin digits within the same value.
- Use locale-aware formatting for grouping separators, decimal precision and date display.
- Preserve canonical machine values independently from localized display formatting.

## 5. Spacing, sizing and shape

Use a 4 px base spacing scale.

| Token | Value |
|---|---:|
| space-1 | 4 px |
| space-2 | 8 px |
| space-3 | 12 px |
| space-4 | 16 px |
| space-5 | 20 px |
| space-6 | 24 px |
| space-8 | 32 px |
| space-10 | 40 px |
| space-12 | 48 px |
| space-16 | 64 px |

### Shape tokens
- Small control radius: 6 px.
- Standard input / button radius: 8 px.
- Card / panel radius: 10 px.
- Large dialog radius: 12 px.
- Pill radius: reserved for compact status chips and fully rounded toggles, not every button.

### Elevation
- Default surfaces should use borders and tonal separation, not heavy shadows.
- Menus and popovers may use a subtle shadow.
- Dialogs may use a stronger shadow and backdrop.
- Avoid nested cards inside cards unless hierarchy genuinely requires it.

## 6. Layout and responsive behavior

Desktop administration is the primary design target, but the system must adapt to tablet and mobile widths.

| Layout class | Viewport guideline | Behavior |
|---|---:|---|
| Compact mobile | below 600 px | Single column; navigation becomes a compact drawer or bottom-level task navigation |
| Large mobile / small tablet | 600–899 px | Collapsible navigation; tables switch to prioritized columns or controlled horizontal scrolling |
| Tablet / compact desktop | 900–1199 px | Condensed sidebar; dashboard grid reduces columns |
| Desktop | 1200–1599 px | Full application shell and multi-column workspace |
| Wide desktop | 1600 px and above | Constrained content width; do not stretch tables and forms excessively |

These are layout breakpoints, not device promises. Validate with actual screens and touch targets.

### Application shell
- Persistent navigation on desktop with clear current section and active item.
- Top bar contains current business/branch context, global search, notifications, help and account controls.
- System connectivity/synchronization status is visible but quiet; it becomes prominent when user action is required.
- Page header contains title, short context, primary action and optional filters.
- Main content width should support usable tables without making line lengths excessive.
- Preserve navigation state when moving between related documents where safe.

## 7. RTL, LTR and mixed-script rules

RTL is not a mirrored afterthought. Every component must be tested in both directions.

- Use logical CSS properties such as `margin-inline-start`, `padding-inline-end`, `border-inline-start` and `text-align: start`; avoid hard-coded left/right for directional layout.
- Mirror directional icons (back/forward, chevrons) when their meaning is directional. Do not mirror non-directional icons such as search, settings, printer or chart symbols.
- Keep phone numbers, email addresses, URLs, serial numbers, UUIDs and Latin codes in isolated LTR runs.
- Use bidirectional isolation around mixed-direction values to prevent punctuation and digits from jumping.
- In RTL tables, define column order intentionally; do not mechanically reverse the semantic order of debit/credit or date/value columns.
- Date pickers, calendars, breadcrumb separators, pagination and keyboard movement need explicit RTL tests.
- Input alignment follows content semantics: names and descriptions follow locale direction; numeric amounts and identifiers use a consistent, documented alignment.
- Ensure copy/paste exports preserve the actual value and not visual formatting artifacts.

## 8. Component foundations

### 8.1 Buttons
Variants:
- Primary: one dominant action per region.
- Secondary: common alternative action.
- Tertiary / ghost: low-emphasis navigation or inline action.
- Danger: destructive action.
- Icon-only: only when the icon is universally understood and an accessible name is provided.

Sizes:
- Compact: 32 px for dense desktop toolbars.
- Standard: 40 px for forms and general actions.
- Touch: 48–52 px minimum for POS and touch-first contexts.

Every button needs default, hover, pressed, focus-visible, disabled and loading states. Loading must prevent accidental duplicate submission while communicating progress.

### 8.2 Inputs and forms
- Always show persistent labels; placeholders are examples, not labels.
- Mark required fields and explain validation in plain language.
- Place field-level errors adjacent to the field and associate them programmatically.
- Preserve valid user input after recoverable errors.
- Use input masks only when they reduce errors without blocking paste or accessibility.
- Confirm navigation away from genuinely unsaved changes.
- For money, quantity, percentage and unit fields, show unit/context explicitly.
- Avoid destructive defaults and ambiguous toggles.

### 8.3 Tables and ledgers
Tables are a core product surface, not a secondary component.

Required capabilities by use case:
- Sort, filter, pagination and column visibility.
- Sticky header for long tables.
- Clear row hover and selected states.
- Keyboard navigation and accessible row/action semantics.
- Bulk actions only when selection is explicit.
- Export must respect active filters and permission scope.
- Empty, loading, no-results, partial-data and error states.
- Responsive prioritized columns or an intentional horizontal-scroll region.

Accounting-specific rules:
- Amount columns use tabular numerals and stable alignment.
- Debit, credit and balance are separate concepts and must not be collapsed into ambiguous labels.
- Document number, date, account, description, debit, credit and running balance should be individually scannable.
- Totals must identify their scope and whether they include filtered or all records.
- Negative balances and reversals need explicit notation.
- Never hide a reconciliation discrepancy behind a generic success color.

### 8.4 Cards and KPI summaries
- Use cards for grouped information, not as the default wrapper for every element.
- Every KPI shows label, value, time range and relevant scope.
- Distinguish sales, collected cash, recognized revenue, gross margin and net profit.
- Mark estimates, stale data and incomplete synchronization.
- Clicking a KPI must open a meaningful filtered detail view.
- Avoid arbitrary trend percentages without a clear comparison period.

### 8.5 Dialogs, drawers and confirmations
- Use dialogs for focused decisions, not long multi-step workflows.
- Use drawers for contextual detail when preserving the underlying list is useful.
- State the consequence of destructive or financial actions.
- Confirmation copy should name the affected object and outcome.
- Escape closes non-destructive transient surfaces; unsaved work requires a safe guard.

### 8.6 Status and feedback
Standard status vocabulary:
- Draft
- Pending
- Processing
- Completed
- Failed
- Cancelled
- Reversed
- Offline
- Sync pending
- Conflict needs review

Do not invent multiple synonyms for the same underlying state. Status chips include text, and where useful an icon. Toasts are brief; important failures remain visible in the relevant workflow until resolved.

## 9. POS and kitchen-specific visual modes

### POS
- Prioritize product discovery, cart visibility and payment action.
- Product tiles need readable names, prices and availability; avoid tiny controls.
- Keep the order total and payment state persistently visible.
- Make modifiers, quantity changes, discounts and cancellation explicit.
- Provide clear distinction between dine-in, takeaway and delivery when those modes are enabled.
- Minimize modal stacking and preserve cart state through recoverable interruptions.
- Clearly communicate whether a payment is authorized, captured, pending or failed; do not infer payment success from a UI click.

### Kitchen display
- Use large, high-contrast ticket text and clear time/status cues.
- Prioritize newest/urgent/overdue orders according to a documented rule.
- Keep interactions limited to operational status changes.
- Use sound or animation only as optional, configurable alerts.
- Remain legible at realistic viewing distance and on low-cost displays.

## 10. Iconography, imagery and motion

- Use one consistent outline icon family with a stable stroke weight.
- Pair unfamiliar icons with text labels.
- Avoid emoji as production UI icons.
- Use food photography only where it helps menu discovery or brand storytelling; do not decorate accounting screens with stock food imagery.
- Motion should communicate transitions, saved state or urgency, not entertain.
- Respect reduced-motion preferences.
- Avoid animation that delays cashier operations or obscures live kitchen updates.

## 11. Accessibility and interaction quality

Target WCAG 2.2 AA as the baseline:
- Keyboard access for all core workflows.
- Visible focus indicator with sufficient contrast.
- Logical focus order in both RTL and LTR.
- Proper labels, names, roles and error associations.
- No color-only status communication.
- Sufficient contrast for text and meaningful controls.
- Touch targets should be at least 44 × 44 CSS px where practical; POS primary actions should generally be larger.
- Support zoom and text scaling without clipping critical controls.
- Tables and charts must have accessible textual alternatives.
- Respect reduced motion and system-level preferences where applicable.

Test with keyboard-only navigation, screen readers and browser zoom, not only visual inspection.

## 12. Design tokens implementation contract

When engineering implements the system:
- Keep primitive tokens separate from semantic tokens.
- Use semantic tokens in components; avoid scattering raw hex values across feature code.
- Provide light theme first. Add dark theme only after contrast and data visualization are designed and tested.
- Use logical properties and direction-aware component behavior.
- Keep typography, spacing, radius, elevation and motion values centralized.
- Document token changes and check all high-impact screens after changes.
- Do not introduce one-off colors or spacing values without recording the reason.

Suggested naming convention (illustrative, not code-ready until mapped to the project's styling stack):
- `color.text.primary`
- `color.surface.page`
- `color.border.default`
- `color.action.primary`
- `color.status.success`
- `space.4`
- `radius.control`
- `type.body`
- `shadow.overlay`

## 13. Validation checklist before approval

- [ ] Compare the three brand directions on the same dashboard, ledger and POS screen.
- [ ] Measure contrast for every semantic foreground/background pairing.
- [ ] Verify the chosen Persian font's license, glyph coverage, numerals and rendering quality.
- [ ] Test Persian and English in the same data table, including mixed-direction identifiers.
- [ ] Test large amounts, negative balances, long names and narrow screens.
- [ ] Validate table density with an accountant using realistic transaction volumes.
- [ ] Validate POS touch targets with a cashier workflow.
- [ ] Validate kitchen readability at realistic viewing distance.
- [ ] Test loading, empty, error, disabled, permission-denied and offline states.
- [ ] Confirm keyboard and screen-reader operation for critical workflows.
- [ ] Review the tokens against existing repository styling before implementation.
- [ ] Obtain feedback from representative restaurant users before calling the visual direction final.

## 14. Decisions still open

1. Final brand mark, brand name and exact accent hue.
2. Final Persian/Latin font pairing after license and rendering review.
3. Whether a dark theme is required for the first release or can follow later.
4. Exact density presets for accounting tables (comfortable / compact).
5. Which screens need touch-first behavior beyond POS and kitchen.
6. Locale policy for Persian vs Latin digits, calendar display and currency formatting.
7. Whether customer-facing online ordering shares the same brand system or uses a restaurant-specific theme.

## 15. Next design deliverable

Proceed to **Design 01 — Application shell and owner dashboard**:
- Define the exact desktop shell and responsive navigation.
- Specify the owner dashboard hierarchy and KPI definitions.
- Design the branch, date-range and synchronization context.
- Specify dashboard loading, empty, stale-data, offline and permission states.
- Provide a realistic sample dashboard with clearly labelled illustrative data.
- Link every KPI to its source workflow and detail destination.

Do not implement the palette in application code until the dashboard, ledger and POS have been reviewed together.
