---
title: "Mock Dev Data, Staging Tests & OIDC CI/CD"
series: AI-Safe Data Platform
date: 2026-12-07
order: 2
summary: How to generate high-fidelity Dev mock data from a Data Dictionary, test real connections and negative RBAC in Staging, and promote code via OIDC CI/CD on Databricks or Snowflake.
tags: [DATA ENGINEERING, CI/CD, SYNTHETIC DATA, TESTING]
cover: images/posts/four-tier-ai-safe-data-platform/cover-part-2.svg
---

> [!NOTE]
> **Series — AI-Safe Data Platform**
> 1. [4-Tier Architecture & Self-Service Dev](post-ai-safe-data-platform-part-1-architecture.html)
> 2. **Mock Dev Data, Staging Tests & OIDC CI/CD** *(this post)*
> 3. [Locked Pre-Prod ML & Platform Guardrails](post-ai-safe-data-platform-part-3-preprod-ml-security.html)

In [Part 1](post-ai-safe-data-platform-part-1-architecture.html), we established why splitting a lakehouse into `Dev → Staging → Prod → Pre-Prod` lets both engineers and domain users build with AI inside `Dev` without touching production rows. That architecture lives or dies on three mechanics: **how realistic your Dev mock data is**, **how thoroughly Staging tests real connections**, and **how cleanly CI/CD separates code promotion from data movement**.

## How to generate high-fidelity mock data for Dev

Naive `Faker` scripts fail almost immediately in real data engineering: random foreign keys break every join, uniform random values hide Spark hot-key skew, and flat synthetic numbers produce meaningless dashboards.

The cleanest way to solve this—especially in regulated environments where even running a profiling job inside Prod takes months of security review—is a **2-stage hybrid synthesis pipeline: start from your Data Dictionary on Day 1, then optionally layer in k-anonymous Prod stats later.**

![2-stage mock data generation pipeline: Data Dictionary first plus optional Prod stats overlay](images/posts/four-tier-ai-safe-data-platform/mock-data-generation-pipeline.svg "Fig 1. Stage 1 generates deterministic Dev mock data directly from a Data Dictionary (zero Prod access); Stage 2 optionally overlays k-anonymous Prod stats for realistic skew and drift detection.")

### Stage 1: Data Dictionary-first (zero Prod access on Day 1)

A **Data Dictionary**—whether it lives in dbt `schema.yml`, Unity Catalog / Snowflake comments, DataHub/Collibra, or a structured YAML/CSV—is pure metadata with zero sensitive records. Even better, it captures **semantics that raw table statistics cannot**: what each column represents, primary/foreign key relationships, valid enum codes, PII tags, and cross-column business rules (`resolved_at >= opened_at`).

```yaml
# dictionary/bronze_incidents.yml — zero Prod access required
table: bronze.incidents
primary_key: incident_id
columns:
  - name: incident_id
    type: STRING
    description: Unique ticket identifier (UUID v4)
    nullable: false
  - name: agency_code
    type: STRING
    description: Owning government agency short code
    references: bronze.dim_agency.agency_code
    nullable: true
  - name: severity_tier
    type: STRING
    description: Incident priority level
    allowed_values: [P1, P2, P3, P4]
    nullable: false
  - name: opened_at
    type: TIMESTAMP
    description: UTC timestamp when the ticket was created
    nullable: false
  - name: resolved_at
    type: TIMESTAMP
    description: UTC timestamp when resolved; NULL if still open
    rule: "resolved_at IS NULL OR resolved_at >= opened_at"
    nullable: true
  - name: reporter_note
    type: STRING
    description: Free-text incident summary written by officer
    pii: true
```

> [!TIP]
> **Have AI generate the *generator code*, not the rows.** Asking an LLM to output 100,000 fake rows directly is slow, expensive, and inconsistent. Instead, feed the Data Dictionary to an AI once to emit a **deterministic Python/PySpark + Faker script** (mapping column descriptions, FKs, PII tags, and rules into executable code), code-review it, and commit it to Git. After that, regenerating 10k or 5M rows costs zero LLM tokens and is 100% reproducible.

### Stage 2: Optional in-Prod k-anonymous stats overlay

A Data Dictionary gets you running immediately—even before Prod tables exist—and handles schemas, joins, formats, and business rules cleanly. Where a dictionary alone falls short is **real statistical skew and messiness**: dictionaries describe the *ideal* schema ("never null, four equal categories"), whereas Prod has 8% nulls, 52% `P3` tickets, and three agencies producing 70% of all rows.

| Dimension | Stage 1: Data Dictionary alone | Stage 2: Dictionary + optional Prod stats |
|---|---|---|
| **Schema, types & PK/FK joins** | Exact (if synced with DDL) | Exact + automated dictionary-vs-Prod drift alerts |
| **Valid enums & cross-column rules** | Strong (`resolved_at >= opened_at`) | Same |
| **Class imbalance & join skew** | Uniform / hand-estimated | Realistic Zipf skew & true category weights |
| **Null rates & real-world messiness** | Idealized (supplemented by `edge_cases.yaml`) | True null % + quantiles + `edge_cases.yaml` |
| **Security approval friction** | **Minimal** (zero Prod touch) | Requires sign-off on k-anonymous stats export |

When you are ready to upgrade fidelity, schedule a lightweight in-Prod profiler that exports a small, human-auditable `profile.json`—strictly dropping PII/free-text columns and any category appearing fewer than `k` times (e.g., `k = 20`)—through a JSON-schema privacy gate. Diffing that profile against your Data Dictionary automatically catches stale documentation as a bonus.

```json
{
  "table": "bronze.incidents",
  "row_count_prod": 4820000,
  "dev_scale_factor": 0.01,
  "columns": {
    "agency_code":   { "null_rate": 0.002, "zipf_exponent": 1.15 },
    "severity_tier": { "null_rate": 0.0,   "enum_weights": { "P1": 0.04, "P2": 0.19, "P3": 0.52, "P4": 0.25 } },
    "opened_at":     { "range_days": 365,  "weekday_bias": 1.6 },
    "resolution_m":  { "null_rate": 0.08,  "dist": "lognormal", "p50": 95, "p95": 680, "max": 4320 }
  }
}
```

### Topological synthesis, edge cases & dual scale presets

Inside Dev, the compiled generator builds parent dimension tables first (following the dictionary's `references` graph), samples child foreign keys with Zipf weights, enforces cross-column rules, and injects deliberate anomalies from a Git-tracked `edge_cases.yaml`:

```python
import numpy as np
from faker import Faker

def generate_fact_incidents(parent_agency_ids: list[str], n_rows: int, seed: int = 42):
    rng = np.random.default_rng(seed)
    fake = Faker()
    Faker.seed(seed)

    # Zipf-weighted parent sampling reproduces real Prod join skew in Dev
    ranks = np.arange(1, len(parent_agency_ids) + 1)
    weights = 1.0 / (ranks ** 1.15)
    weights /= weights.sum()

    agencies = rng.choice(parent_agency_ids, size=n_rows, p=weights)
    severities = rng.choice(["P1", "P2", "P3", "P4"], size=n_rows, p=[0.04, 0.19, 0.52, 0.25])
    durations = np.clip(rng.lognormal(mean=4.55, sigma=0.95, size=n_rows).astype(int), 1, 4320)
    is_open = rng.random(n_rows) < 0.08

    rows = [
        {
            "incident_id": fake.uuid4(),
            "agency_code": None if rng.random() < 0.002 else str(agencies[i]),
            "severity_tier": str(severities[i]),
            "resolution_m": None if is_open[i] else int(durations[i]),
            "reporter_note": fake.sentence(nb_words=10),
        }
        for i in range(n_rows)
    ]

    # Inject 1% duplicate event bursts so deduplication logic is always tested in Dev
    rows.extend(rows[: max(1, int(n_rows * 0.01))])
    return rows
```

Pair the generator with `edge_cases.yaml` (duplicate bursts, 14-day late-arriving facts, orphan FKs, SCD Type 2 mid-day updates, and midnight/timezone boundary rows) and expose two scale presets:

- **`ci` preset (`~10k` rows/table):** Runs in seconds on a laptop or GitHub Actions runner using the NumPy + Faker script above with DuckDB or local Spark for rapid AI iteration.
- **`dev-perf` preset (`~1M–5M+` rows/table):** Uses a distributed PySpark generator such as **Databricks Labs `dbldatagen`** (which natively parses SQL/DDL schemas and distributes weighted, skewed generation across Spark workers) so users and AI can verify realistic query plans and dashboard filter latencies without driver-node bottlenecks.

## Staging: testing actual connections before Prod

Mock data in Dev proves your SQL and PySpark logic is sound, **but it cannot prove your pipeline will actually connect in the real network**. Almost half of real-world data pipeline outages aren't transformation bugs—they are broken firewall rules, expired OAuth tokens, wrong IAM grants, API pagination changes, or malformed file encodings.

Staging runs the promoted code inside the real cloud network topology against real non-production connectors and secrets, executing five layers of connection tests:

1. **Network, VPC & TLS reachability:** Confirms PrivateLink endpoints, VPC peering, DNS resolution, egress allowlists, and TLS certificate chains to upstream databases, SFTP servers, REST APIs, Kafka/Event Hubs, and downstream BI targets.
2. **Auth, IAM & Secret-Manager resolution:** Verifies that the CI/CD service principal can mint short-lived OIDC/Managed Identity tokens, fetch secrets from Key Vault / AWS Secrets Manager, and passes **both positive and negative RBAC tests** (proving it *can* read its source and write its target, and is *explicitly denied* access to unrelated catalogs).
3. **Real connector & protocol behavior:** Exercises actual JDBC/ODBC drivers, REST pagination cursors, HTTP 429 rate-limit backoff/retries, OAuth token refresh mid-job, and real file compression/encoding quirks (UTF-8 BOM, escaped quotes, nested JSON).
4. **End-to-end orchestration & idempotency:** Triggers the real Airflow / Databricks Workflow DAG end-to-end—and runs the same batch **twice** to prove incremental `MERGE` logic produces zero duplicate rows, handles retries cleanly, and fires failure alerts to Slack/Teams/PagerDuty.
5. **Schema-contract & downstream smoke tests:** Verifies upstream payloads match declared `dbt` / Soda contracts and confirms downstream BI views and semantic queries compile and execute within latency budgets.

<div class="code-tabs" data-tab-group="platform">
<div class="code-tabs-bar" role="tablist" aria-label="Platform">
  <button type="button" class="code-tab is-active" role="tab" aria-selected="true" data-tab="databricks">DATABRICKS</button>
  <button type="button" class="code-tab" role="tab" aria-selected="false" data-tab="snowflake">SNOWFLAKE</button>
</div>
<div class="code-tab-panel is-active" role="tabpanel" data-tab-panel="databricks">

```python
# tests/staging/test_connections_and_rbac.py (Databricks + Unity Catalog)
import os
import pytest
import requests
from pyspark.sql import SparkSession

def test_upstream_api_connection_and_pagination():
    """Verify real TLS, OAuth secret fetch, and pagination against Staging API."""
    token = os.environ["STG_UPSTREAM_OAUTH_TOKEN"]  # injected from Vault by OIDC runner
    resp = requests.get(
        f"{os.environ['STG_API_BASE_URL']}/v2/incidents?limit=10",
        headers={"Authorization": f"Bearer {token}"},
        timeout=15,
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert "items" in payload and "next_cursor" in payload

def test_least_privilege_catalog_boundaries(spark: SparkSession):
    """Job must read stg_bronze, write stg_gold, and be DENIED prod_bronze."""
    assert spark.table("stg_catalog.bronze.incidents").limit(1).count() >= 0

    with pytest.raises(Exception, match="PERMISSION_DENIED|AccessControlException"):
        spark.table("prod_catalog.bronze.incidents").limit(1).collect()
```

</div>
<div class="code-tab-panel" role="tabpanel" data-tab-panel="snowflake" hidden>

```python
# tests/staging/test_connections_and_rbac.py (Snowflake SQL via snowflake-connector)
import os
import pytest
import requests
import snowflake.connector
from snowflake.connector.errors import ProgrammingError

def test_upstream_api_connection_and_pagination():
    """Verify real TLS, OAuth secret fetch, and pagination against Staging API."""
    token = os.environ["STG_UPSTREAM_OAUTH_TOKEN"]  # injected from Vault by OIDC runner
    resp = requests.get(
        f"{os.environ['STG_API_BASE_URL']}/v2/incidents?limit=10",
        headers={"Authorization": f"Bearer {token}"},
        timeout=15,
    )
    assert resp.status_code == 200
    payload = resp.json()
    assert "items" in payload and "next_cursor" in payload

def test_least_privilege_database_boundaries(sf_conn: snowflake.connector.SnowflakeConnection):
    """Staging role must query STG_DB and be DENIED access to PROD_DB."""
    with sf_conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM (SELECT 1 FROM STG_DB.BRONZE.INCIDENTS LIMIT 1)")
        assert cur.fetchone()[0] >= 0

        with pytest.raises(ProgrammingError, match="Insufficient privileges|does not exist or not authorized"):
            cur.execute("SELECT 1 FROM PROD_DB.BRONZE.INCIDENTS LIMIT 1")
```

</div>
</div>

> [!NOTE]
> Testing **negative permissions** (`PERMISSION_DENIED` / `Insufficient privileges` against Prod) in Staging is cheap and catches misconfigured wildcard IAM or RBAC policies immediately—before a stray Staging job ever touches live Prod data.

## How CI/CD is implemented—and how code vs. data are pushed

The single most important rule of a 4-tier platform is that **code and data travel on completely separate lanes**. Code moves *forward* through Git and CI/CD; raw data **never** flows backward from Prod into Dev or Staging.

![CI/CD code promotion vs governed one-way data pushes and model training](images/posts/four-tier-ai-safe-data-platform/ai-dev-to-prod-workflow.svg "Fig 2. Lane A promotes code and configs via OIDC CI/CD; Lane B governs one-way sanitized data pushes out of Prod and signed model promotion back in.")

### Lane A: Code push via CI/CD (`Dev → Staging → Prod`)

Every pipeline, dbt model, Spark job, and BI-as-Code dashboard lives in Git and is deployed using immutable bundles authenticated via **short-lived OIDC tokens**—meaning zero long-lived cloud keys exist in developer laptops or `.env` files.

<div class="code-tabs" data-tab-group="platform">
<div class="code-tabs-bar" role="tablist" aria-label="Platform">
  <button type="button" class="code-tab is-active" role="tab" aria-selected="true" data-tab="databricks">DATABRICKS</button>
  <button type="button" class="code-tab" role="tab" aria-selected="false" data-tab="snowflake">SNOWFLAKE</button>
</div>
<div class="code-tab-panel is-active" role="tabpanel" data-tab-panel="databricks">

```yaml
# .github/workflows/data-platform-cicd.yml (Databricks Asset Bundles + OIDC)
name: Data Platform CI/CD

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  id-token: write   # short-lived OIDC auth — no static cloud secrets
  contents: read

jobs:
  dev-validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Lint SQL, Python & scan for secrets
        run: |
          sqlfluff lint models/
          ruff check jobs/
          gitleaks detect --no-git
      - name: Run pipeline & contract tests on seeded Dev mock data (Slim CI)
        run: |
          pytest tests/unit/
          dbt build --target dev --select state:modified+ --defer --state ./prod-state

  staging-integration:
    needs: dev-validate
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    environment: staging
    runs-on: [self-hosted, stg-vpc-runner]
    steps:
      - uses: actions/checkout@v4
      - uses: databricks/setup-cli@main
      - name: Validate & deploy bundle to Staging via OIDC
        env:
          DATABRICKS_AUTH_TYPE: "github-oidc"
          DATABRICKS_HOST: ${{ vars.STG_DATABRICKS_HOST }}
          DATABRICKS_CLIENT_ID: ${{ vars.STG_DATABRICKS_CLIENT_ID }}
        run: |
          databricks bundle validate --target stg
          databricks bundle deploy --target stg
      - name: Run live connection, IAM & idempotency tests
        env:
          DATABRICKS_AUTH_TYPE: "github-oidc"
          DATABRICKS_HOST: ${{ vars.STG_DATABRICKS_HOST }}
          DATABRICKS_CLIENT_ID: ${{ vars.STG_DATABRICKS_CLIENT_ID }}
        run: |
          pytest tests/staging/
          databricks bundle run stg_integration_dag --target stg

  prod-release:
    needs: staging-integration
    environment: production   # requires explicit human approver(s)
    runs-on: [self-hosted, prod-vpc-runner]
    steps:
      - uses: actions/checkout@v4
      - uses: databricks/setup-cli@main
      - name: Validate, deploy immutable bundle & run modified models in Prod
        env:
          DATABRICKS_AUTH_TYPE: "github-oidc"
          DATABRICKS_HOST: ${{ vars.PROD_DATABRICKS_HOST }}
          DATABRICKS_CLIENT_ID: ${{ vars.PROD_DATABRICKS_CLIENT_ID }}
        run: |
          databricks bundle validate --target prod
          databricks bundle deploy --target prod
          dbt build --target prod --select state:modified+ --state ./prod-state
```

</div>
<div class="code-tab-panel" role="tabpanel" data-tab-panel="snowflake" hidden>

```yaml
# .github/workflows/data-platform-cicd.yml (Snowflake CLI + OIDC Workload Identity)
name: Data Platform CI/CD

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  id-token: write   # GitHub OIDC JWT federated to Snowflake SERVICE user (WIF)
  contents: read

jobs:
  dev-validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Lint SQL, Python & scan for secrets
        run: |
          sqlfluff lint models/
          ruff check jobs/
          gitleaks detect --no-git
      - name: Run pipeline & contract tests on seeded Dev mock data (Slim CI)
        run: |
          pytest tests/unit/
          dbt build --target dev --select state:modified+ --defer --state ./prod-state

  staging-integration:
    needs: dev-validate
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    environment: staging
    runs-on: [self-hosted, stg-vpc-runner]
    steps:
      - uses: actions/checkout@v4
      - uses: snowflakedb/snowflake-actions@v3
        with:
          use-oidc: true
      - name: Verify OIDC connection & deploy Staging objects
        env:
          SNOWFLAKE_ACCOUNT: ${{ vars.STG_SNOWFLAKE_ACCOUNT }}
          SNOWFLAKE_ROLE: CI_STG_ROLE
          SNOWFLAKE_WAREHOUSE: STG_CI_WH
        run: |
          snow connection test -x
          snow dcm deploy --target STG -x
      - name: Run live connection, RBAC & idempotency tests
        env:
          SNOWFLAKE_ACCOUNT: ${{ vars.STG_SNOWFLAKE_ACCOUNT }}
          SNOWFLAKE_ROLE: CI_STG_ROLE
        run: |
          pytest tests/staging/
          dbt build --target stg --select state:modified+ --state ./prod-state

  prod-release:
    needs: staging-integration
    environment: production   # requires explicit human approver(s)
    runs-on: [self-hosted, prod-vpc-runner]
    steps:
      - uses: actions/checkout@v4
      - uses: snowflakedb/snowflake-actions@v3
        with:
          use-oidc: true
      - name: Deploy immutable objects & run modified models in Prod
        env:
          SNOWFLAKE_ACCOUNT: ${{ vars.PROD_SNOWFLAKE_ACCOUNT }}
          SNOWFLAKE_ROLE: CI_PROD_ROLE
          SNOWFLAKE_WAREHOUSE: PROD_DEPLOY_WH
        run: |
          snow connection test -x
          snow dcm deploy --target PROD -x
          dbt build --target prod --select state:modified+ --state ./prod-state
```

</div>
</div>

Notice what happens when a business analyst uses AI in Dev to build a new transformation:
1. On PR open, **`dev-validate`** runs lint, secret scanning, schema-parity checks, and unit tests against seeded synthetic Dev data—giving fast feedback inside the PR.
2. After peer review and merge to `main`, **`staging-integration`** deploys automatically onto a VPC-bound runner and verifies live connectors, IAM/RBAC, and idempotent DAG runs.
3. Only after Staging is green—and a designated platform owner approves the **`production`** gate—does CI push the exact immutable artifact to Prod, with Delta Time Travel / Snowflake Time Travel ready for instant rollback.

### Lane B: How data is pushed (strictly one-way out of Prod)

Raw production data is **never** dumped into Dev or Staging. Instead, Prod runs two audited, automated outbound jobs—each with a strict transformation boundary:

1. **`Prod → Pre-Prod` (Governed Subset Push):** An automated, scheduled ETL job inside Prod extracts a stratified subset, strips PII and confidential business fields, pseudonymizes entity keys with a Pre-Prod-only KMS key, and writes the sanitized tables into Pre-Prod storage.
2. **`Prod → Dev` (Optional Metadata & Stats Overlay Only):** While Dev bootstraps purely from a **Data Dictionary** with zero Prod touch, an optional scheduled in-Prod profiler can export **only** DDL and k-anonymous statistical summaries (`profile.json`, zero raw rows) to tune Dev skew and flag dictionary drift.

In [Part 3: Locked Pre-Prod ML Enclave & Guardrails](post-ai-safe-data-platform-part-3-preprod-ml-security.html), we look closely at how to train ML models on that downstream Pre-Prod subset without leaking business secrets—and the workflow guardrails that compound over time.
