# AI Team Operating Model for shop-monorepo

**Status:** Proposal  
**Related proposal:** [ECC Adoption Blueprint](./ECC_ADOPTION_BLUEPRINT.md)  
**Target repository:** `Ayob1371/shop-monorepo`  
**Scope:** Product discovery, product design, engineering collaboration, and AI-agent governance.

This document defines how specialist AI roles should collaborate. It does not by itself install agents, connect model providers, grant repository permissions, or authorize application changes.

## 1. Operating goals

The AI team must help deliver the right product, not merely produce code quickly.

1. Discover real customer problems and validate assumptions before proposing features.
2. Turn accepted ideas into explicit product requirements and user journeys.
3. Produce reviewable UX/UI specifications before implementation when a task changes user experience.
4. Preserve the existing architecture and domain invariants.
5. Use independent review and measurable verification rather than trusting an agent's self-assessment.
6. Keep the owner in control of product priorities and consequential actions.
7. Minimize unnecessary model calls, duplicated work, and parallel edits.

## 2. Roles and responsibilities

Roles are responsibilities, not a requirement to launch a separate agent for every task. The orchestrator may combine roles for small tasks.

### 2.1 Product discovery and strategy

**Responsibilities**
- Identify target users, jobs-to-be-done, pains, alternatives, and buying triggers.
- Separate verified evidence from assumptions and hypotheses.
- Research competitors and market context when current external information is required.
- Evaluate value proposition, differentiation, pricing hypotheses, adoption friction, and commercial risk.
- Recommend small validation experiments before expensive implementation.

**Required outputs**
- Problem statement and target segment.
- Evidence / assumption / hypothesis register.
- Opportunity assessment and alternatives.
- Proposed success metrics and validation experiment.
- Clear recommendation: proceed, test, defer, or reject.

**Restrictions**
- Do not invent customer interviews, market statistics, competitor capabilities, or willingness to pay.
- Do not treat a technically feasible feature as commercially validated.

### 2.2 Ideation and innovation

**Responsibilities**
- Generate multiple materially different solution concepts.
- Challenge the initial framing and identify simpler alternatives.
- Explore workflow improvements, automation, accessibility, and service opportunities.
- Critique ideas for feasibility, differentiation, cost, risk, and user value.

**Required outputs**
- A small set of distinct concepts, not superficial variations.
- Benefits, trade-offs, risks, and dependencies for each.
- A recommended concept and the reason for choosing it.
- Questions that require owner or customer input.

### 2.3 Product manager / requirements analyst

**Responsibilities**
- Convert an accepted opportunity into scope, user stories, business rules, and acceptance criteria.
- Define what is in scope and explicitly out of scope.
- Map permissions, empty states, error states, loading states, and exceptional flows.
- Keep a traceable link between customer problem, requirement, design, implementation, and test.

**Required outputs**
- Product brief.
- User stories and acceptance criteria.
- Business rules and edge cases.
- Release boundaries and measurable outcomes.

### 2.4 UX researcher and service designer

**Responsibilities**
- Map user journeys and operational workflows.
- Identify user roles, context, interruptions, device constraints, and failure recovery.
- Test whether the proposed workflow matches real restaurant operations.
- Flag assumptions that need observation or customer validation.

**Required outputs**
- Personas or role profiles only when evidence supports them.
- Current / proposed journey maps.
- Task flows and service blueprints where useful.
- Usability risks and validation plan.

### 2.5 UX/UI and design-system specialist

**Responsibilities**
- Produce information architecture, navigation, wireframes, interaction specifications, and responsive layouts.
- Define visual hierarchy, reusable components, states, accessibility, and RTL behavior where applicable.
- Follow existing product conventions unless a deliberate redesign is approved.
- Review implementation against the approved design.

**Required outputs**
- Page / component inventory.
- Wireframe or annotated layout specification.
- Interaction and state matrix.
- Design tokens / component guidance when needed.
- Accessibility and responsive checklist.

**Restrictions**
- Do not invent a new visual system for a small feature without checking the existing one.
- Do not treat a static mockup as proof that the interaction works.

### 2.6 Solution architect

**Responsibilities**
- Inspect the actual codebase and relevant package documentation.
- Define boundaries, dependencies, data flow, API contracts, and migration implications.
- Compare alternatives and record consequential decisions.
- Ensure product requirements fit the current architecture.

**Required outputs**
- Technical plan and affected areas.
- Alternatives and trade-offs.
- Data / API / security implications.
- Architecture decision record for durable decisions.

### 2.7 Engineering specialists

Use task-specific specialists rather than launching every role on every task:
- Frontend / Next.js / React.
- Backend / tRPC / validation / authorization.
- Database / Prisma / PostgreSQL / migrations.
- Restaurant operations domain: orders, POS, kitchen, reservations, shifts, inventory, recipes, purchasing, and receipts.
- Accounting and financial correctness when ledger, payment, tax, currency, or reconciliation behavior is involved.
- Infrastructure / CI / deployment when delivery systems are affected.

Each specialist must follow repository instructions and report files inspected, files changed, commands run, and unresolved risks.

### 2.8 Test and quality specialist

**Responsibilities**
- Derive tests from acceptance criteria and domain invariants.
- Select focused unit, integration, contract, accessibility, and end-to-end checks as appropriate.
- Verify regression behavior and report test gaps honestly.

### 2.9 Security and privacy reviewer

**Responsibilities**
- Review authentication, authorization, tenant isolation, secrets, input handling, logging, dependencies, and agent/tool permissions.
- Distinguish application security findings from AI-tooling security findings.
- Escalate critical risks before implementation or release.

### 2.10 Independent reviewer

**Responsibilities**
- Review the final diff from a fresh context.
- Challenge assumptions and look for regressions, missing tests, unsafe data handling, and UX mismatch.
- Report findings with severity and file/line references where possible.
- Never approve a change merely because another agent says it is complete.

### 2.11 Orchestrator / delivery lead

**Responsibilities**
- Classify the task and select the smallest useful set of roles.
- Assign one owner for each workstream and one integration owner.
- Resolve conflicting recommendations and preserve decision history.
- Prevent overlapping parallel edits.
- Produce one consolidated status and completion report.

The orchestrator coordinates work; it does not replace the human owner's authority over priorities, product direction, secrets, production data, or release approval.

## 3. Standard workflows

### 3.1 Discovery-to-product workflow

1. Intake the idea and clarify the user/problem context.
2. Research evidence and alternatives when needed.
3. Label facts, assumptions, and hypotheses separately.
4. Generate distinct solution concepts.
5. Evaluate customer value, commercial potential, feasibility, cost, and risk.
6. Recommend a validation experiment and success metric.
7. Obtain owner decision before converting an unvalidated idea into committed scope.

### 3.2 Product-design workflow

1. Create a product brief and acceptance criteria.
2. Map user roles, journey, and operational context.
3. Define information architecture and task flows.
4. Produce wireframes / interaction specifications.
5. Review empty, loading, error, permission, offline, and recovery states as relevant.
6. Check responsive behavior, accessibility, and RTL requirements.
7. Obtain design approval for substantial UX changes.
8. Hand off a traceable specification to engineering.

### 3.3 Engineering workflow

1. Inspect repository guidance, relevant code, tests, schema, and current diff.
2. Write a bounded implementation plan with acceptance criteria.
3. Identify security, data, migration, and compatibility risks.
4. Add or update focused tests.
5. Implement the smallest coherent change on an isolated branch.
6. Run applicable checks and record exact results.
7. Obtain independent review.
8. Open or update a draft PR with summary, risks, and verification evidence.
9. Wait for human approval before merge, deployment, destructive operations, or production data changes.

## 4. Model and tool routing

Model selection must be capability- and cost-aware. Do not assume that role names map to distinct providers or that ECC automatically runs multiple models in parallel.

- Use a strong reasoning model for ambiguous discovery, architecture, and cross-domain decisions.
- Use models with strong visual/design capabilities for UX exploration when image or mockup analysis is required.
- Use coding-focused models for bounded implementation tasks.
- Use a separate context or model for independent review when the risk justifies the extra cost.
- Use deterministic tools for tests, type checking, linting, builds, dependency inspection, and security scans; model opinion is not a substitute.
- Record provider/model availability, authentication method, cost constraints, and data-handling implications before enabling a provider.

Provider credentials must be stored only in approved secret stores or local environment configuration. Never commit API keys, paste them into repository files, or expose them in prompts or logs.

## 5. Parallelism policy

Parallel work is allowed only when tasks are genuinely independent.

- Assign non-overlapping files or directories to parallel implementers.
- Give each task a clear input, output, owner, and acceptance criteria.
- Do not let multiple agents edit the same file concurrently.
- Use one integration owner to reconcile outputs.
- Prefer sequential work for schema changes, shared contracts, authentication, accounting, and other tightly coupled behavior.
- Keep parallelism limited when context cost or review burden exceeds expected time savings.

## 6. Human approval gates

Human approval is required before:
- Changing product priorities or accepting a material scope expansion.
- Changing architecture, public API contracts, authentication, authorization, or tenant boundaries.
- Changing database schema or migration behavior.
- Accessing or modifying production data or secrets.
- Merging a pull request, deploying, publishing, or performing destructive actions.

Agents may perform read-only inspection and safe, bounded checks within the permissions of their execution environment. They must report permission limitations rather than trying to bypass them.

## 7. Standard task brief

Every non-trivial task should include:

- **Problem:** What user or operational problem is being solved?
- **Outcome:** What measurable result is expected?
- **Evidence:** Which facts support the task, and what remains assumed?
- **Scope:** Included and excluded behavior.
- **Constraints:** Technical, security, privacy, accessibility, budget, and compatibility constraints.
- **Acceptance criteria:** Observable conditions for completion.
- **Verification:** Tests and checks required.
- **Approval gates:** Decisions or actions requiring owner approval.

## 8. Standard completion report

Every completed task must report:

1. Outcome and acceptance criteria status.
2. Roles / models used and why, when known.
3. Files changed and purpose.
4. Commands and checks actually executed, with pass/fail results.
5. Review findings and their resolution.
6. Remaining risks, assumptions, and follow-up work.
7. Branch / PR reference.
8. Explicit statement of any action not performed (for example, no merge or deployment).

## 9. Initial pilot

The first pilot should be a low-risk, documentation-only task:

- Select one existing user workflow.
- Have product discovery identify the user problem and assumptions.
- Have UX/service design map the journey and edge cases.
- Have the product designer prepare a wireframe specification.
- Have the architect map the relevant existing modules without changing code.
- Have the independent reviewer challenge completeness and consistency.

Success means the team produces a coherent, evidence-labelled product/design brief that is useful to engineering, with no application code or production data changed.
