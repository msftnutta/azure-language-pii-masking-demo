# Azure Language - PII Detection & Auto Masking (Tutorial)

A small single-page Node.js + Bootstrap tutorial app that demonstrates **two ways** to detect and mask Personally Identifiable Information (PII) using the **Azure AI Language** service:

1. **SDK** — using the official `@azure/ai-language-text` Node.js SDK.
2. **REST API** — calling the `/:analyze-text` endpoint directly, where you can control the **redaction policy** (`characterMask`, `entityMask`, or `noMask`).

The goal of this tutorial is to help you understand *what is actually sent to Azure*, *what comes back*, and *how the masking is applied* — so you can confidently integrate PII redaction into your own apps, data pipelines, or compliance workflows.

---

## What you'll learn

- How Azure Language's **PII Entity Recognition** identifies entities such as names, emails, phone numbers, SSNs, credit cards, addresses, etc.
- The difference between using the **SDK** (simple, opinionated) and the **REST API** (full control over `redactionPolicy`).
- How to inspect the **raw HTTP payload** sent to Azure — the app prints the URL, request body, and raw response side by side with the result.
- How each `policyKind` value changes the `redactedText` returned by the service.

---

## Prerequisites

- Node.js 18+ (the REST handler uses the global `fetch`).
- An **Azure AI Language** resource (or a multi-service Cognitive Services resource).
  - Get the **endpoint** and a **key** from the Azure Portal -> *Keys and Endpoint*.

## Setup

```powershell
# 1. Install dependencies
npm install

# 2. Configure credentials
Copy-Item .env.example .env
#   then edit .env and set:
#   AZURE_LANGUAGE_ENDPOINT=https://<your-resource>.cognitiveservices.azure.com/
#   AZURE_LANGUAGE_KEY=<your-key>

# 3. Run
npm start
```

Open <http://localhost:3000>, click **Load Sample**, then **Detect & Mask PII**.

---

## How to use the UI

1. Pick a **Method**: `SDK` or `REST API`.
2. (REST only) Pick a **Redaction Policy** (`policyKind`):
   - `characterMask` — replace each PII character with a mask char (default `*`).
   - `entityMask` — replace the whole PII span with its category, e.g. `[Email]`, `[Person]`.
   - `noMask` — do not mask; just return the original text plus the entity list.
3. (REST + `characterMask`) Choose the **mask character**.
4. Paste your text (or click **Load Sample**) and press **Detect & Mask PII**.

You'll see:
- **Redacted Text** — the masked output from Azure.
- **Original with Highlights** — your text with each detected entity highlighted (built locally from `offset` + `length`).
- **Detected Entities** table — text, category, sub-category, confidence.
- **REST Request & Response** (REST only) — the URL, JSON payload, and raw response from Azure.

---

## Project layout

```
.
├── public/index.html   # Bootstrap single-page UI
├── server.js           # Express server with two endpoints
├── package.json
└── .env.example
```

---

## How masking works

Masking is **performed by Azure**, not by this app. The service finds PII spans and returns a string called `redactedText`. The app just displays that string. The two methods differ in *how much control* you have over the masking.

### Method 1 — SDK (`POST /api/detect-pii-sdk`)

In [server.js](server.js) the SDK call is just one line:

```js
const sdkClient = new TextAnalysisClient(endpoint, new AzureKeyCredential(apiKey));

const results = await sdkClient.analyze('PiiEntityRecognition', [text], language || 'en');
const doc = results[0];

// doc.redactedText  -> already masked by Azure (default: characterMask with '*')
// doc.entities      -> array with text, category, subCategory, offset, length, confidenceScore
```

The SDK uses the service default policy (`characterMask` with `*`). If you need to choose another policy or character, use the REST method below.

### Method 2 — REST API (`POST /api/detect-pii-rest`)

The REST handler in [server.js](server.js) builds the payload manually so you can set `redactionPolicy.policyKind`:

```js
const payload = {
    kind: 'PiiEntityRecognition',
    parameters: {
        modelVersion: 'latest',
        redactionPolicy: {
            policyKind: 'characterMask',   // or 'entityMask' or 'noMask'
            redactionCharacter: '*'        // only used when policyKind === 'characterMask'
        }
    },
    analysisInput: {
        documents: [{ id: '1', language: 'en', text }]
    }
};

const url = `${endpoint}/language/:analyze-text?api-version=2024-11-15-preview`;
const resp = await fetch(url, {
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Ocp-Apim-Subscription-Key': apiKey
    },
    body: JSON.stringify(payload)
});
const raw = await resp.json();
const doc = raw.results.documents[0];
// doc.redactedText, doc.entities  (same shape as the SDK)
```

> The `redactionPolicy` field requires API version **`2024-11-15-preview`** or later.

### What each `policyKind` produces

Given the input:

> *His email is `john@contoso.com` and his SSN is `123-45-6789`.*

| `policyKind`     | Example `redactedText`                                          |
| ---------------- | --------------------------------------------------------------- |
| `characterMask`  | `His email is **************** and his SSN is ***********.`     |
| `entityMask`     | `His email is [Email] and his SSN is [USSocialSecurityNumber].` |
| `noMask`         | `His email is john@contoso.com and his SSN is 123-45-6789.`     |

In every case `entities[]` still contains the same detected items (text, category, offset, length, confidence) — only the `redactedText` string changes.

### When to use which?

- Use the **SDK** when you want minimal code and the default `*` masking is fine.
- Use the **REST API** when you need to:
  - Choose a different `policyKind` (e.g. `entityMask` for human-readable redactions).
  - Choose a custom `redactionCharacter`.
  - Inspect the exact request/response (great for learning, debugging, or porting to another language).

---

## Files of interest

- [server.js](server.js) — both endpoints, payload construction, and the REST `redactionPolicy` block.
- [public/index.html](public/index.html) — single-page UI, method/policy selectors, and the panels that show the REST URL + payload + raw response.

---

## References

- Azure AI Language — [Personally Identifiable Information (PII) detection overview](https://learn.microsoft.com/azure/ai-services/language-service/personally-identifiable-information/overview)
- REST API reference — [Analyze Text](https://learn.microsoft.com/rest/api/language/text-analysis-runtime/analyze-text)
- Node SDK — [`@azure/ai-language-text`](https://www.npmjs.com/package/@azure/ai-language-text)
