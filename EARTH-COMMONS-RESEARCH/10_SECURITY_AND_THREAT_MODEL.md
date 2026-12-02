# EARTH COMMONS — Security Architecture & Threat Model

Version 1.0 | 2026-11-20 | Frameworks referenced: OWASP Top 10 (2021), OWASP ASVS L2 (target), NIST CSF functions (Identify/Protect/Detect/Respond/Recover). **No certification (SOC 2 / ISO 27001) is claimed; a roadmap is defined only.**

## 1. Identity & Access
- AuthN: Supabase Auth (Stage 1–2) → own/IdP-backed (Stage 3: SSO SAML/OIDC for institutional). Passwords: Argon2id (via provider policy) or provider default bcrypt-class; MFA TOTP + WebAuthn roadmap.
- Sessions: short-lived JWT (15 min) + rotating refresh; device list + revoke-all.
- OAuth: only outbound (Google/GitHub sign-in); no inbound OAuth server until API partners (Stage 3+).
- RBAC: org roles (owner/admin/editor/viewer) × resource ownership × plan quotas; RLS in Postgres as defense-in-depth; fine-grained permissions table for tool-level scopes (esp. AI).
- Step-up auth for destructive/privileged actions; all such actions audited.

## 2. Application Security
- Input validation: schema-validated (Pydantic/zod) at every boundary; file uploads pass GDAL open-in-container validation, size caps by plan, CRS sanity check, geometry complexity caps; optional ClamAV scan pipeline.
- SQLi: parameterized queries only; SQL copilot outputs are **drafts** requiring explicit user execution; DB users least-privileged.
- XSS: React escaping + strict CSP (nonce-based, no inline scripts in prod); SVG sanitizer for uploads.
- CSRF: SameSite cookies + double-submit for cookie-authenticated routes; Bearer tokens for API.
- SSRF: connectors run in egress-restricted workers; URL allow-lists; DNS pinning for outbound fetches.
- Rate limiting: per-IP + per-user + per-API-key token buckets (Redis) on auth, search, jobs, AI, tiles; plan-based quotas.
- Secure errors: no stack traces to clients; correlation IDs; Sentry-style aggregation with PII scrubbing.

## 3. Data Security
- TLS 1.2+ everywhere (HSTS); at-rest encryption by provider (Supabase/R2/S3 SSE) — documented, no self-managed keys at Stage 1.
- Secrets: environment-scoped secret store (Doppler/Vault-class); rotation schedule (90 d default); no secrets in repo or AI prompts.
- Tenant isolation: org-scoped queries + RLS; storage bucket policies per org; export jobs run with requester identity.
- Backups encrypted; restore-tested quarterly; audit log append-only (no UPDATE/DELETE grants).
- Retention & deletion: GDPR-class DSAR tooling; 30-day soft-delete; job logs 30 d; AI interactions 12 mo (opt-out reduces to 90 d).

## 4. Infrastructure Security
- Network: workers in private subnets, egress allow-list (connector domains), no SSH (SSM/agent), IaC (Terraform-class) reviewed via PR.
- Dependency scanning: lockfile audit + Dependabot-class + container image scanning (Trivy-class) in CI; SBOM published internally.
- Vulnerability mgmt: patch SLA — critical ≤ 72 h, high ≤ 7 d, else ≤ 30 d.
- DDoS/WAF: Cloudflare proxy in front of edge (Stage 2+).
- Incident response: on-call rota (Stage 2), severity ladder, comms templates, post-mortems published (public transparency page roadmap).
- Monitoring: audit trail alerts, anomaly alerts (job floods, AI cost spikes), uptime checks.

## 5. AI-Specific Security (critical for Earth Intelligence)
| Threat | Mitigation |
|---|---|
| Prompt injection via dataset metadata/user notes | Tool inputs pass schema validation; metadata treated as untrusted data (never instructions); instruction-filter layer; tool outputs quoted, not executed |
| Privilege escalation via AI | Tool tokens scoped ≤ user permissions; no admin tools exposed |
| Arbitrary code execution | No code execution by default; script.draft outputs go to user-visible sandbox with explicit run approval, resource caps, no network |
| Data exfiltration | AI responses may only reference objects the user can already access; tool results size-capped; org data classification honored |
| Cost/DoS abuse | Per-plan AI token budgets; circuit breakers; anomaly alerts |
| Model/data poisoning (community datasets) | Dataset ingestion licence + provenance gate; AI citations cite metadata records, not community claims |
| Sensitive ops | Human approval gate for publish/export/delete-class intents |

## 6. Threat Model (STRIDE summary)

| Asset | Attacker | Surface | Risk | Mitigation | Residual |
|---|---|---|---|---|---|
| User credentials | Credential stuffing | Auth endpoints | High | rate limits, MFA, breach-password checks | Low |
| User project data | Competitor/scraper | API | High | authz + RLS + quotas | Low |
| Org confidential datasets | Insider | platform | Medium | audit trail, role least-privilege, classification | Medium (insider risk remains) |
| AI cost budget | Abusers | /ai | High | budgets, limits, anomaly shutdown | Low-Med |
| Provider API keys | Repo/CI leaks | secrets | High | secret manager, rotation, no client keys | Low |
| Uploaded malicious files | Attacker | uploads | Med-High | sandbox validation, caps, scan | Low-Med |
| Public map infrastructure | DDoS | tiles/API | Med | CDN/WAF, cache-first | Low |
| Supply chain | Compromised dep | deps/images | Med | SBOM, scanning, pinning, review | Med (industry-wide) |
| Historical/research integrity | Data fabricators | contributions | Med | provenance gates, review workflow, typology labels | Low-Med |
| Minors (education users) | Predatory contact | Earth Network | Med | teacher-mediated contact defaults, moderation, reporting tools | Med (ongoing trust& safety work) |

## 7. Enterprise Readiness Roadmap (no premature claims)
1. Now: security.txt, disclosure policy, threat model doc, SBOM, audit logs.
2. +6 mo: penetration test (external), MFA enforcement options, org audit exports.
3. +12 mo: SSO (SAML/OIDC), data residency options, DPA templates, SOC 2 Type I **readiness** (only claim after audit).
4. +24 mo: SOC 2 Type II / ISO 27001 **if contracts demand** — each certification is a real project with real cost; never claimed before obtained.
