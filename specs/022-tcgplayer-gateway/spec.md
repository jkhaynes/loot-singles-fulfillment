# Feature Specification: TCGplayer Calls Through the Gateway

**Feature Branch**: `022-tcgplayer-gateway`

**Created**: 2026-11-05

**Status**: Draft

**Input**: User description: "Route every TCGplayer API call this application makes through Loot's TCGplayer gateway (a separate internal service at https://tcgplayer-gateway-production.up.railway.app, source in C:\Users\jkhay\source\repos\tcgplayer-gateway) instead of calling TCGplayer directly. The gateway, not this app, then holds the TCGplayer keys and store access token, keeps the whole TCGplayer account under its call limit, and identifies requests to TCGplayer. This app identifies itself to the gateway with its own app key, asks for interactive priority because imports are started by an employee clicking "Get new orders", and must keep telling employees the difference between a connection problem that needs a manager (bad gateway key, TCGplayer refusing the store's credentials) and a temporary outage (gateway busy, queue timeout, gateway shutting down, TCGplayer unreachable). Amends feature 020's FR-015, FR-020, FR-021 and FR-022. Imports must behave the same for employees otherwise: same orders, same results. Local development and E2E keep using the synthetic TCGplayer data with no real credentials. No code path may call TCGplayer directly afterwards."

## Clarifications

**Amended 2026-12-26 (merge with `main`)**: stage was retired on 2026-12-23 and a merge to `main` now deploys to production, so wherever this spec says "stage" for the rollout (FR-015, SC-004, Assumptions) it means production. Feature 023 renamed "Get new orders" to "Update orders" and moved the order-status choices from configuration to import settings; the same seven TCGplayer calls carry it.

### Session 2026-11-05

- Q: TCGplayer only ever sees the gateway's identification (Loot Investments LLC, the gateway and its version), never this application's name. Does that meet the API agreement's identification rule? → A: Yes. The gateway is the application calling TCGplayer, and 020 FR-022 is met by it (Product Owner decision; Amendments, Assumptions).
- Q: When the gateway turns a request down itself, should the import's completion log entry record which reason it gave? → A: Yes. The entry keeps its failure category and adds the gateway's short reason, with no key, token or body (Product Owner decision, FR-014).
- Q: Should the TCGplayer keys and store access token be removed from the stage deployment when this rolls out? → A: Yes, at rollout, right after the gateway key is in place (Product Owner decision, FR-015).

## Context

Feature 020 made "Get new orders" import the store's open orders from the TCGplayer API. To do that, the application holds Loot's TCGplayer keys and store access token itself, keeps its own calls under the API agreement's limit of 300 a minute, and identifies itself on every request.

Loot now runs more than one internal app against the same TCGplayer seller account. Each app keeping its own share of the limit cannot guarantee the account as a whole stays under 300 a minute. Loot has therefore built the **TCGplayer gateway**, a separate internal service that is the one way Loot's apps reach TCGplayer. The gateway alone holds the TCGplayer credentials, keeps the whole account under the limit, identifies every request to TCGplayer as Loot Investments LLC, and only allows read-only requests. Each app identifies itself to the gateway with its own app key, and may ask for its request to be served ahead of background work when an employee is waiting.

This feature moves this application's TCGplayer traffic onto the gateway. For employees nothing changes: "Get new orders" brings in the same orders with the same results. What changes is who holds the credentials, who enforces the call limit and who identifies requests to TCGplayer, which amends 020's FR-015, FR-020, FR-021 and FR-022 (see "Amendments to feature 020").

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Get new orders through the gateway (Priority: P1)

An employee opens **Import** on stage or production and presses **Get new orders**. The application asks the gateway, not TCGplayer, for the store's open orders, their lines and the catalog data for those lines. The employee sees the same progress and the same per-order results as before.

**Why this priority**: This is the whole feature. Until it works, the application either keeps calling TCGplayer directly, outside the shared limit, or cannot import from the API at all.

**Independent Test**: Against a stand-in gateway serving synthetic TCGplayer responses, press **Get new orders** and confirm the same orders are imported with the same lines, results and progress as the same synthetic data produced before this feature, and that every request carried the application's gateway identity and asked for interactive priority.

**Acceptance Scenarios**:

1. **Given** the application is configured with the gateway's address and its app key, **When** an employee presses **Get new orders**, **Then** every request for TCGplayer data goes to the gateway, and the import reports the same per-order results it would have reported from TCGplayer directly.
2. **Given** the gateway holds the request in its queue for a while before sending it on, **When** the answer then arrives within the gateway's own waiting limit, **Then** the import carries on as normal and does not report a failure because of the wait.
3. **Given** the import is running, **When** the gateway answers each request, **Then** progress advances as before, with orders processed so far out of the total found.
4. **Given** a previous import stopped partway, **When** the employee presses **Get new orders** again, **Then** the remaining orders are imported with no duplicates, as before.

---

### User Story 2 - Employees can tell a connection problem from a temporary outage (Priority: P1)

When getting orders fails, the employee is told whether to try again later or to get a manager, the same distinction 020 FR-014 and FR-015 require today. With the gateway in between, more things can go wrong, and each one has to land on the right side of that line.

**Why this priority**: An employee who is told "try again" for a problem that needs a manager will keep retrying and never get the orders; one who is told to find a manager for a busy minute wastes a manager's time. Either way PDF upload must still be offered.

**Independent Test**: With a stand-in gateway, produce each gateway and TCGplayer failure in turn and check the message category the employee sees.

**Acceptance Scenarios**:

1. **Given** the gateway does not recognise the application's app key, **When** the employee presses **Get new orders**, **Then** they are told it is a connection problem needing a manager, and that PDF upload is available.
2. **Given** TCGplayer refuses the store's credentials (the gateway reports that TCGplayer refused its authorization), **When** the employee presses **Get new orders**, **Then** they are told it is a connection problem needing a manager.
3. **Given** the gateway refuses the request because the application is not allowed that request or that priority, **When** the employee presses **Get new orders**, **Then** they are told it is a connection problem needing a manager.
4. **Given** the gateway is busy (too many requests waiting), the request waited too long in its queue, the gateway is shutting down for a redeploy, or TCGplayer could not be reached, **When** the employee presses **Get new orders**, **Then** they are told the fetch failed, that they can retry, and that PDF upload is available.
5. **Given** the gateway itself cannot be reached, or does not answer in time, **When** the employee presses **Get new orders**, **Then** they are told the fetch failed, that they can retry, and that PDF upload is available.
6. **Given** any of these failures happens partway through an import, **Then** orders already completed stay imported and no partial order exists (020 FR-013, unchanged).

---

### User Story 3 - No TCGplayer credentials in this application (Priority: P2)

A manager setting up stage or production gives the application only the gateway's address and the application's own gateway key. The TCGplayer keys and store access token live only in the gateway and are removed from this application's configuration.

**Why this priority**: Fewer copies of the TCGplayer credentials means fewer places they can leak, and only one place to change them. It follows from Story 1 but is checked separately, because leftover credentials would keep working silently.

**Independent Test**: Start the application with no TCGplayer keys or store access token configured but with a gateway address and key, and confirm "Get new orders" works; start it with the TCGplayer settings but no gateway settings, and confirm it reports "not set up here" and sends nothing.

**Acceptance Scenarios**:

1. **Given** the gateway address and app key are configured, **When** the application starts, **Then** "Get new orders" is available, with no TCGplayer keys or store access token configured.
2. **Given** the gateway address or the app key is missing, **When** an employee presses **Get new orders**, **Then** they see the existing "isn't set up here" message, and no request is sent anywhere.
3. **Given** old TCGplayer key settings are still present in the configuration, **When** the application runs, **Then** it never reads or uses them.

---

### User Story 4 - Local development and automated tests stay synthetic (Priority: P2)

A developer runs the application locally, or the automated end-to-end tests run, and **Get new orders** imports the built-in synthetic orders exactly as feature 021 does today, with no real credentials, no gateway key and no request leaving the machine.

**Why this priority**: The API agreement forbids AI tools from reading live TCGplayer data, and the developer's machine is where those tools run. Synthetic data must keep working, and must keep travelling through the same request path the real gateway traffic uses, so local runs still prove that path.

**Independent Test**: Run the application in Development and the end-to-end suite; confirm the synthetic orders import as before and that no request reaches the gateway or TCGplayer.

**Acceptance Scenarios**:

1. **Given** the application runs in the local Development environment, **When** the developer presses **Get new orders**, **Then** the synthetic orders import as they do today (021 FR-001 to FR-005), and no request is sent to the gateway or to TCGplayer, even if a gateway address and key are configured.
2. **Given** the end-to-end tests run, **When** they exercise "Get new orders" and its failure states, **Then** they use synthetic data only, and the requests carry the same gateway identity and priority that real requests carry.

### Edge Cases

- **The gateway answers with TCGplayer's own error.** TCGplayer's answers reach the application unchanged, so a TCGplayer server error or rate-limit answer is a temporary outage and a TCGplayer refusal is a connection problem, exactly as today.
- **The gateway retries an expired TCGplayer session itself.** The application no longer refreshes anything; a refusal that reaches it after the gateway's own retry is final for that attempt and is a connection problem.
- **A wait in the gateway's queue.** An interactive request may wait in the gateway before it is sent, and the gateway answers "waited too long" itself if that wait runs out. The application must allow at least that wait plus the time TCGplayer takes to answer before it gives up on its own.
- **A gateway redeploy mid-import.** The gateway refuses new and waiting requests while it shuts down. The import stops as a temporary outage; completed orders stay; a retry after the redeploy imports the rest.
- **Another Loot app is using the account heavily.** The gateway serves this application's interactive requests ahead of background work. If the account is still too busy, the employee sees a temporary outage, not a hang.
- **An unexpected answer from the gateway** (one that is neither a TCGplayer answer nor a recognisable gateway refusal). It is treated as the failure category its status implies (server-side means temporary outage, refusal means connection problem) and never as success.
- **A request the gateway does not allow.** Every request the import makes today is a read the gateway allows. A refusal of that kind means the gateway's or this application's configuration is wrong, so it is a connection problem needing a manager, not a retry.

## Requirements *(mandatory)*

### Functional Requirements

**Routing**

- **FR-001**: Every request the application makes for TCGplayer data MUST go to the configured TCGplayer gateway. No code path may send a request to the TCGplayer API directly.
- **FR-002**: Every request to the gateway MUST carry the application's own gateway app key, and MUST ask for interactive priority, because every import is started by an employee who is waiting (020 FR-002, unchanged: no automatic or scheduled polling).
- **FR-003**: The requests the import makes, and the data it reads from their answers, MUST be the same as before this feature: the same store lookup, order manifest, open-order search with all three filters (020 FR-004), order details, order items, SKU and product lookups, with the same paging. Imported orders, lines, rejections and results MUST be identical for identical TCGplayer data.

**Configuration and credentials**

- **FR-004**: The gateway's address and the application's gateway app key MUST be supplied through deployment configuration. The app key is a secret: it MUST NOT appear in the repository, logs, error messages shown to employees, or test fixtures.
- **FR-005**: When the gateway address or app key is missing, "Get new orders" MUST report the existing "isn't set up here" message and MUST send no request. PDF upload is unaffected.
- **FR-006**: The application MUST NOT hold, read or use TCGplayer API keys or the store access token, and MUST NOT request, refresh or replace TCGplayer session tokens. Those belong to the gateway.
- **FR-015**: The rollout steps MUST include removing the TCGplayer keys and store access token from the stage deployment's settings and secrets, right after the gateway address and app key are in place and an import has been checked through the gateway.

**Failures**

- **FR-007**: The employee MUST be told it is a **connection problem needing a manager** (020 FR-015) when: the gateway does not recognise the app key; the gateway refuses the request or the priority asked for; the gateway reports that TCGplayer refused its credentials; or TCGplayer itself refuses the request.
- **FR-008**: The employee MUST be told the fetch **failed and can be retried, with PDF upload available** (020 FR-014) when: the gateway has too many requests waiting; a request waited too long in the gateway's queue; the gateway is shutting down; the gateway reports TCGplayer unreachable; TCGplayer answers a server error or a rate-limit answer; or the gateway cannot be reached or does not answer in time.
- **FR-009**: The application MUST NOT give up on a request sooner than the gateway's own interactive waiting limit plus the time allowed for TCGplayer's answer, so that a request the gateway is still legitimately holding is never reported as a failure by the application first.
- **FR-010**: No failure message shown to an employee and no log entry may include the app key, any TCGplayer credential or token, or any body returned by the gateway or TCGplayer (020 FR-023 and FR-025, unchanged).
- **FR-014**: When an import fails because the gateway turned a request down itself, the import's completion log entry (020 FR-025) MUST record the gateway's short reason alongside the failure category, so a manager can tell, for example, an unknown app key from a busy gateway. The reason is one of the gateway's fixed reason names; nothing else from the gateway's answer is logged.

**Development and tests**

- **FR-011**: In the local Development environment and in the end-to-end test host, the application MUST use the built-in synthetic TCGplayer data and MUST NOT send any request to the gateway or to TCGplayer (extends 021 FR-005 to the gateway).
- **FR-012**: The synthetic data MUST be reached through the same request path real gateway traffic uses, so that the gateway identity and priority on each request are exercised by local runs and automated tests.
- **FR-013**: Automated tests MUST stand in for the gateway with synthetic answers built from the gateway's published contract and TCGplayer's published response formats, never from live gateway or TCGplayer responses (020 FR-024, extended to the gateway).

### Amendments to feature 020

This feature amends the following 020 requirements. The rest of 020 is unchanged.

- **020 FR-015** (credential refusal is a connection problem): still holds, and now also covers the gateway's own refusals in FR-007 above. The application still never creates, requests or re-authorises a credential.
- **020 FR-020** (authenticate with the configured keys and store access token): **replaced.** The application authenticates only to the gateway, with its own app key. The gateway authenticates to TCGplayer with Loot's keys and store access token. Neither ever creates, requests or replaces a store authorization.
- **020 FR-021** (no more than 300 calls a minute): **now met by the gateway**, which keeps the whole TCGplayer account, across every Loot app, under the limit and queues requests rather than exceeding it. The application no longer needs a call limit of its own; it MUST keep slowing down rather than failing when the gateway queues its requests (FR-009).
- **020 FR-022** (every request identifies Loot Investments LLC and the application): **now met by the gateway**, whose requests to TCGplayer identify Loot Investments LLC and the gateway with its version. The application identifies itself to the gateway through its app key.

### Key Entities

- **Gateway connection settings**: the gateway's address and this application's app key. The key is a secret. Together they replace the TCGplayer keys and store access token in this application's configuration.
- **Gateway refusal**: an answer the gateway gives itself, without asking TCGplayer, carrying a reason (unknown app key, request or priority not allowed, too many waiting, waited too long, shutting down, TCGplayer unreachable, TCGplayer refused the credentials). Each reason maps to one of the two employee-facing failure categories.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 0 requests from stage, production, local development or the automated tests go to the TCGplayer API directly.
- **SC-002**: For the same synthetic TCGplayer data, the orders, lines, rejections and per-order results of an import are identical before and after this feature.
- **SC-003**: 100% of gateway and TCGplayer failure kinds listed in FR-007 and FR-008 show the employee the right category: connection problem needing a manager, or temporary outage with retry and PDF upload.
- **SC-004**: 0 TCGplayer keys or store access tokens remain in this application's code, configuration files or the stage deployment's settings after rollout; 0 gateway app keys appear in the repository, logs or employee-facing messages.
- **SC-005**: A typical day's batch of up to 50 open orders still shows per-order results within 30 seconds of pressing **Get new orders** when the account is otherwise quiet (020 SC-001, unchanged).
- **SC-006**: 100% of requests to the gateway carry the application's app key and ask for interactive priority.

## Assumptions

- The gateway is deployed and reachable from stage at `https://tcgplayer-gateway-production.up.railway.app`, with its contract as specified in the tcgplayer-gateway repository (feature 001, prioritized pass-through; 003, deploy). Its allowlist already includes every request the import makes.
- A manager registers this application with the gateway (a name, its highest allowed priority, and the hash of its app key) and stores the app key in this application's deployment secrets. These are manual steps, written down for them; the application never registers itself.
- Each deployed environment of this application (stage, and production when it exists) gets its own app key, so the gateway's usage view can tell them apart. Its highest allowed priority is interactive.
- The gateway's identification of its requests to TCGplayer, naming Loot Investments LLC and the gateway with its version, satisfies the API agreement's identification rule for this application's traffic (Product Owner decision, 2026-11-05).
- Card images for API-imported lines are unaffected: they are addresses stored at import time from TCGplayer's product data and loaded by the browser from TCGplayer's image host, not TCGplayer API calls (020 FR-019).
- The human-run store authorization script from feature 020 is not part of the application and is out of scope; the gateway does not perform store authorization either.
- The gateway's status view (`/status`) is not used by this application.
