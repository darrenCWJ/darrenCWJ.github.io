---
title: "Locked Pre-Prod ML & Platform Guardrails"
series: AI-Safe Data Platform
date: 2026-12-07
order: 3
summary: How to build a locked Pre-Prod ML enclave downstream of Prod—scrubbing PII and business secrets with HMAC-SHA256, preventing model memorization, enforcing dbt contracts, and compounding platform guardrails.
tags: [DATA ENGINEERING, ML SECURITY, GOVERNANCE, ARCHITECTURE]
cover: images/posts/four-tier-ai-safe-data-platform/cover-part-3.svg
---

> [!NOTE]
> **Series — AI-Safe Data Platform**
> 1. [4-Tier Architecture & Self-Service Dev](post-ai-safe-data-platform-part-1-architecture.html)
> 2. [Mock Dev Data, Staging Tests & OIDC CI/CD](post-ai-safe-data-platform-part-2-mock-data-and-cicd.html)
> 3. **Locked Pre-Prod ML & Platform Guardrails** *(this post)*

Synthetic Dev data (covered in [Part 2](post-ai-safe-data-platform-part-2-mock-data-and-cicd.html)) is ideal for writing SQL, PySpark pipelines, and dashboards—but **training production-grade ML/AI models requires real underlying feature correlations, subtle behavioral signals, and true class distributions** that pure synthetic generators rarely preserve cleanly.

That is why **Pre-Prod is created after Prod as a downstream, locked ML enclave**: it receives a governed subset of real Prod signal while making it structurally impossible to leak sensitive customer records or proprietary business intelligence.

## Layer 1: Scrubbing business secrets before data enters Pre-Prod

Leaking PII (names, national IDs, emails) is only half the risk. For most enterprises and agencies, **business-confidential data**—exact contract pricing, vendor margins, VIP client names, internal SLA penalties, or strategic revenue breakdowns—is just as sensitive. The `Prod → Pre-Prod` push pipeline scrubs *both* before any row lands in Pre-Prod:

- **Stratified subsetting:** Sample a bounded slice (e.g., 10–25% of historical partitions) stratified by target class so rare events (fraud, P1 incidents, churn) keep full training signal while total data footprint and exposure drop dramatically.
- **Direct PII & free-text removal:** Drop names, emails, phone numbers, raw addresses, and unstructured comment columns unless explicitly passed through a validated NER redaction pipeline.
- **Business-secret obfuscation:** Drop strategic client identifiers and exact commercial terms; transform sensitive monetary or volume columns into **normalized z-scores, log-ratios, or coarse bands** so models still learn predictive slopes without ever seeing raw revenue or pricing tables.
- **Keyed HMAC-SHA256 pseudonymization:** Replace join keys (`customer_id`, `vendor_id`) with true keyed **HMAC-SHA256** tokens using a **Pre-Prod-only rotating KMS key**—preserving joinability across Pre-Prod tables while blocking reverse lookup back to Prod. Following **NIST SP 800-188** (*De-Identifying Government Datasets*), treat pseudonymization as a baseline layer rather than full anonymity: deterministic tokens still preserve frequency patterns unless combined with generalization and formal privacy controls during training.

<div class="code-tabs" data-tab-group="platform">
<div class="code-tabs-bar" role="tablist" aria-label="Platform">
  <button type="button" class="code-tab is-active" role="tab" aria-selected="true" data-tab="databricks">DATABRICKS</button>
  <button type="button" class="code-tab" role="tab" aria-selected="false" data-tab="snowflake">SNOWFLAKE</button>
</div>
<div class="code-tab-panel is-active" role="tabpanel" data-tab-panel="databricks">

```python
# jobs/prod_to_preprod_scrub.py — Databricks PySpark (DBR 19+ native hmac)
from pyspark.sql import DataFrame, functions as F

def push_sanitized_subset_to_preprod(
    prod_df: DataFrame,
    preprod_hmac_key: bytes,   # isolated KMS secret; never accessible from Pre-Prod users
    sample_fractions: dict[str, float],
) -> DataFrame:
    # 1. Stratified sample: keep 100% of rare P1 cases, 15% of routine cases
    sampled = prod_df.stat.sampleBy("severity_tier", fractions=sample_fractions, seed=2026)

    # 2. Drop direct PII and business-confidential fields
    scrubbed = sampled.drop(
        "customer_name", "email", "phone", "raw_notes",
        "exact_contract_value", "vendor_margin_pct",
    )

    # 3. Preserve ML signal via keyed HMAC-SHA256 pseudonymization + band generalization
    return (
        scrubbed
        .withColumn(
            "entity_token",
            F.hex(F.hmac(F.lit(preprod_hmac_key), F.col("account_id").cast("binary"), "SHA-256")),
        )
        .withColumn("deal_size_band",
            F.when(F.col("deal_amount") < 10_000, "S")
             .when(F.col("deal_amount") < 100_000, "M")
             .otherwise("L"))
        .withColumn("event_hour", F.date_trunc("hour", F.col("opened_at")))
        .drop("account_id", "deal_amount", "opened_at")
    )
```

</div>
<div class="code-tab-panel" role="tabpanel" data-tab-panel="snowflake" hidden>

```sql
-- jobs/prod_to_preprod_scrub.sql — runs strictly inside Prod role via Snowflake SQL
-- 1. Session-scoped Python UDF for true keyed HMAC-SHA256 (Snowflake SQL lacks native HMAC)
CREATE OR REPLACE TEMPORARY FUNCTION hmac_sha256(secret_key VARCHAR, val VARCHAR)
  RETURNS VARCHAR
  LANGUAGE PYTHON
  RUNTIME_VERSION = '3.12'
  HANDLER = 'run'
AS
$$
import hashlib, hmac
def run(secret_key, val):
    if secret_key is None or val is None:
        return None
    return hmac.new(secret_key.encode("utf-8"), val.encode("utf-8"), hashlib.sha256).hexdigest()
$$;

-- 2. Stratified sample + allowlisted columns only (PII & commercial secrets omitted)
CREATE OR REPLACE TABLE preprod_db.ml.incidents AS
WITH stratified AS (
    SELECT
        incident_id,
        account_id,
        agency_code,
        severity_tier,
        deal_amount,
        opened_at,
        ROW_NUMBER() OVER (PARTITION BY severity_tier ORDER BY RANDOM(2026)) AS rn,
        COUNT(*)     OVER (PARTITION BY severity_tier)                       AS tier_total
    FROM prod_db.silver.incidents
)
SELECT
    incident_id,
    agency_code,
    severity_tier,
    hmac_sha256($preprod_hmac_key, account_id) AS entity_token,
    CASE
        WHEN deal_amount < 10000  THEN 'S'
        WHEN deal_amount < 100000 THEN 'M'
        ELSE 'L'
    END AS deal_size_band,
    DATE_TRUNC('HOUR', opened_at) AS event_hour
FROM stratified
WHERE (severity_tier = 'P1')                             -- keep 100% of rare P1 cases
   OR (severity_tier != 'P1' AND rn <= tier_total * 0.15);
```

</div>
</div>

## Layer 2: Locking the training enclave and the trained models

Even with scrubbed training data, an unlocked ML environment can leak business patterns through data exfiltration or model memorization. Pre-Prod enforces four hard locks:

1. **Zero-egress, VPC-isolated compute:** Pre-Prod training clusters run inside an air-gapped VPC with private endpoints only. Outbound internet access, external LLM APIs, public S3/Blob presigned URLs, and notebook file downloads are blocked at the network and workspace layers.
2. **Metrics-only visibility for users:** Data scientists trigger training runs via Git/CI or locked workspace jobs and can inspect **aggregated evaluation metrics** (AUC, F1, calibration curves, feature importance) without IAM rights to bulk-export Pre-Prod Parquet tables or download raw model weights to laptops.
3. **Anti-memorization & leakage evaluation gates:** Before any model leaves Pre-Prod, automated ML evaluation checks enforce:
   - Deduplication of near-identical training records (which strongly drives memorization).
   - Regularization and, for high-sensitivity tabular or fine-tuned language models, **Differential Privacy (DP-SGD)** with tracked privacy budgets (ε).
   - **Canary-extraction and membership-inference tests** to verify the trained weights do not regurgitate rare records or reveal whether a specific entity was in the training set.
4. **Signed registry promotion back to Prod:** Models that clear both accuracy *and* privacy gates are cryptographically signed in Unity Catalog / MLflow Model Registry with immutable lineage to the Pre-Prod snapshot, then deployed by CI/CD straight into locked Prod serving endpoints.

> [!WARNING]
> **Watch out for indirect leakage through feature stores and logs.** Training logs, MLflow artifacts, and SHAP plots can accidentally print sample rows or rare outlier values. Configure experiment trackers to log only aggregate metrics and block raw dataframe previews in CI/training logs.

## Workflow improvements that compound over time

Once all four tiers are running, four lightweight automations turn the platform into a compounding engine for both security and developer velocity:

1. **Automated profile & subset refresh + schema-drift CI:** Refresh `profile.json` (for Dev) and the scrubbed Pre-Prod subset on a weekly schedule and after every Prod DDL migration. Add a CI check comparing Dev schemas against the latest Prod `INFORMATION_SCHEMA` snapshot so AI never writes code against stale columns.
2. **Enforced YAML data contracts as AI ground truth:** Declaring column types, grain, accepted values, and business definitions directly in `dbt` `schema.yml` gives AI agents unambiguous specs—cutting hallucinations dramatically while CI enforces the exact same contract across Dev, Staging, and Prod.
3. **Turn every Prod incident into a permanent Dev edge case:** Whenever real Prod data triggers an unexpected bug (negative durations, rogue vendor delimiters, broken UTF-8), add a 3-line rule to `edge_cases.yaml`. Over time, Dev becomes *tougher* than a normal Prod day, and every AI-assisted PR inherits immunity to past outages.
4. **Tiered self-service templates ("golden paths"):** Give analysts and engineers pre-wired Git repo templates (`dbt` model + contract + Staging connection test stub + CI workflow). Users focus on business logic with AI in Dev; the platform handles security, OIDC auth, connection verification, and safe promotion automatically.

```yaml
# models/gold/fct_incident_sla.yml — machine-readable contract for both AI and CI
# With contract.enforced: true, every column in SELECT must declare a data_type.
# Because Snowflake & Databricks treat unique/primary_key DDL constraints as metadata-only,
# pair DDL contracts with dbt data_tests to catch duplicates at runtime.
version: 2

models:
  - name: fct_incident_sla
    config:
      contract:
        enforced: true
    columns:
      - name: incident_id
        data_type: string
        constraints:
          - type: not_null
          - type: primary_key
        data_tests:
          - not_null
          - unique
      - name: agency_code
        data_type: string
      - name: severity_tier
        data_type: string
        constraints:
          - type: not_null
        data_tests:
          - accepted_values:
              values: ['P1', 'P2', 'P3', 'P4']
      - name: resolution_mins
        data_type: integer
      - name: met_sla
        data_type: boolean
        constraints:
          - type: not_null
```

> [!TIP]
> **Roll out one domain first.** Pick 3–5 core tables, one downstream dashboard, and one ML use case. Wire up the `Dev` mock generator, the `Staging` connection test suite, OIDC CI/CD to `Prod`, and the scrubbed `Pre-Prod` subset for that single slice—prove the speed and security gains, then template it across the rest of the warehouse.

## Trade-offs and what still needs human judgement

- **Generator & scrubbing maintenance:** Keeping the `Prod → Dev` profiler and `Prod → Pre-Prod` scrubbing rules aligned with new upstream tables requires real platform ownership. Scope both to curated silver/gold domains first rather than every raw bronze dump.
- **Unstructured text stays hard:** Synthetic Lorem Ipsum in Dev cannot test NLP or regex extraction on messy human text, and heavy redaction in Pre-Prod can strip subtle linguistic cues. Text-heavy models require dedicated NER scrubbing validation and stricter DP/canary audits in Pre-Prod.
- **Staging upstream parity:** Staging connection tests are only as reliable as the upstream non-prod endpoints available. Where a third-party vendor provides no sandbox API, pair Staging with contract-verified WireMock / recorded schema fixtures plus strict read-only canary checks in Prod.
- **Humans still own business definitions and approval gates:** AI can ship syntactically flawless SQL and pass every automated test while still encoding the wrong definition of "active citizen" or "SLA breach." Peer review on PRs and explicit human approval before Prod cutover stay essential.

Strong security does not have to keep data engineers trapped as a manual bottleneck. By isolating Prod, testing real connections in Staging, locking model training inside a scrubbed downstream Pre-Prod enclave, and giving both data engineers and domain users a realistic mock Dev environment where AI can safely build and test pipelines, **security becomes the exact mechanism that multiplies data engineering leverage and scales self-service across the whole organization.**
