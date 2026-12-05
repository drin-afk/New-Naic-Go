# NaicGo production readiness

Date: November 28, 2026 (Asia/Manila).

**Verdict: NOT CLEARED FOR PRODUCTION.** The locally verified implementation resolves the actionable software defects, but real SMTP delivery, deployed TLS/proxy behavior and authoritative transportation/fare/contact requirements remain external release requirements. No deployment was attempted.

| Area | Assessment |
|---|---|
| Security | Revocation/reset/password/account checks verified; zero current npm advisories. Patched runtime is enforced in production. Host-wide Node remains unchanged; use the pinned supported runtime when deploying. |
| Database | Additive migrations applied locally after isolated tests/backups; 38-table restore passes. Historical records retained. Full historical upgrade matrix and shared restart not certified. |
| Frontend/backend | 613 unique automated cases pass, plus lint/build and data/provider evidence. Installed data and synthetic write fixtures are separated. |
| Mapping/routing | Leaflet/OpenStreetMap retained; OSRM/Valhalla live checks pass. Nine existing services remain searchable. Road routing never establishes permission to operate. |
| Email | Locally tested transport/composition/error handling; real receiving mailbox and sender approval BLOCKED. |
| Performance | Location overfetching reduced and a short concurrent read smoke passes. Production capacity and long-term resource stability are not established. |
| CI | Reproducible local workflow authored with pinned actions/tooling and disposable MariaDB. Remote GitHub execution not performed. |

## Comparable audit rubric

Use the previous audit's five-slot rubric: 2=satisfactory in exercised scope, 1=partial, 0=failed/missing; null slots are excluded. Category score = earned / (2 × assessed slots) × 100, rounded. Overall is the equal-weight mean of ten category scores. Only comparable local evidence is reassessed; this is not an uptime or readiness probability.

| Category | Score | Rubric slots | Scope |
|---|---:|---|---|
| Frontend functionality | 90 | 2, 2, 2, 2, 1 | Navigation/account/fare states pass; full exhaustive CRUD combinations remain partial. |
| Backend functionality | 100 | 2, 2, 2, 2, 2 | Retained API/CRUD/access tests plus input and corrupt-path regressions. |
| Database integrity | 90 | 2, 2, 2, 2, 1 | FKs, record comparisons, restores and schemas pass; DB geometry guard is structural, detailed validation is application-side. |
| Authentication and authorization | 100 | 2, 2, 2, 2, 2 | Registration/storage, gates, revocation, reset exclusivity and byte boundaries pass. |
| Maps and routing (software scope) | 90 | 2, 2, 2, 1, 2 | Saved/live/directional software and markers pass; real service coverage still needs evidence. |
| UI/UX quality | 80 | 2, 2, 2, 1, 1 | Navigation, dialogs and contrast pass; full assistive operation and official support data remain partial. |
| Mobile responsiveness (geometry only) | 100 | 2, 2, 2, 2, 2 | All seven widths, four roles and production dialogs; no device certification. |
| Security | 100 | 2, 2, 2, 2, 2 | Privacy/role, exercised injection/CSRF, dependency and session/recovery scopes pass. |
| Performance (local measured subset) | 100 | 2, 2, 2, N/T, N/T | Small-dataset requests/assets/projection measured; production load and soak unassessed. |
| Maintainability | 90 | 2, 2, 2, 2, 1 | Syntax/build/modularity/compatibility cleanup pass; remote CI execution unverified. |
| Overall local reliability assessment | 94 | Mean of ten assessed scores | Previously 75; external release blockers override this number. |

The score excludes actual deployment, physical coordinate accuracy, route legality, production capacity and complete assistive-technology operation. SMTP fixture success is not mailbox receipt. Higher local test coverage does not authorize publication of missing service/fare data.

## Remaining deployment requirements

Follow OPERATIONS.md: use a current patched supported Node release, protected environment/backup/upload storage, least-privilege DB account, same-origin HTTPS frontend/API, exact allowed origin, a trusted proxy configuration, SSE forwarding, approved SMTP sender and correctly configured routing endpoints. Recheck package/runtime advisories at release. Verify real mailbox receipt, backup restore, cookie/header behavior and failure handling through the deployed stack before release.

Municipal/operator review must resolve terminal IDs 21/24/25/26/28/30 when evidence exists, confirm route 19's name/endpoints, validate field coordinates and approve official fare applicability. Until then, preserve the honest missing-data states. Official support contact details must be supplied; none were invented.
