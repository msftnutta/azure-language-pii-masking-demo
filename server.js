// Express server exposing two endpoints for PII detection:
//   POST /api/detect-pii-sdk   -> uses @azure/ai-language-text SDK
//   POST /api/detect-pii-rest  -> calls the Azure Language REST API directly
//                                 and supports a configurable redactionPolicy
//                                 ("noMask" | "characterMask" | "entityMask").

require('dotenv').config();

const express = require('express');
const path = require('path');
const { TextAnalysisClient } = require('@azure/ai-language-text');
const { AzureKeyCredential } = require('@azure/core-auth');

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const endpoint = process.env.AZURE_LANGUAGE_ENDPOINT;
const apiKey = process.env.AZURE_LANGUAGE_KEY;
// REST API version that supports `redactionPolicy` (characterMask / entityMask / noMask).
const REST_API_VERSION = '2024-11-15-preview';

let sdkClient = null;
if (endpoint && apiKey) {
    sdkClient = new TextAnalysisClient(endpoint, new AzureKeyCredential(apiKey));
} else {
    console.warn('[warn] AZURE_LANGUAGE_ENDPOINT / AZURE_LANGUAGE_KEY not set. The /api/* endpoints will return an error until they are configured in .env');
}

function ensureConfigured(res) {
    if (!endpoint || !apiKey) {
        res.status(500).json({
            error: 'Azure Language service is not configured. Set AZURE_LANGUAGE_ENDPOINT and AZURE_LANGUAGE_KEY in .env, then restart the server.'
        });
        return false;
    }
    return true;
}

// ---------- SDK method ----------
app.post('/api/detect-pii-sdk', async (req, res) => {
    try {
        if (!ensureConfigured(res)) return;

        const { text, language } = req.body || {};
        if (!text || typeof text !== 'string' || !text.trim()) {
            return res.status(400).json({ error: 'Please provide non-empty "text" in the request body.' });
        }

        const results = await sdkClient.analyze('PiiEntityRecognition', [text], language || 'en');
        const doc = results[0];
        if (doc.error) {
            return res.status(500).json({ error: `Azure Language error: ${doc.error.message}` });
        }

        res.json({
            method: 'sdk',
            originalText: text,
            redactedText: doc.redactedText,
            entities: doc.entities.map(e => ({
                text: e.text,
                category: e.category,
                subCategory: e.subCategory,
                offset: e.offset,
                length: e.length,
                confidenceScore: e.confidenceScore
            }))
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message || 'Unexpected server error' });
    }
});

// ---------- REST method ----------
app.post('/api/detect-pii-rest', async (req, res) => {
    try {
        if (!ensureConfigured(res)) return;

        const { text, language, policyKind, redactionCharacter } = req.body || {};
        if (!text || typeof text !== 'string' || !text.trim()) {
            return res.status(400).json({ error: 'Please provide non-empty "text" in the request body.' });
        }

        const allowed = ['noMask', 'characterMask', 'entityMask'];
        const kind = allowed.includes(policyKind) ? policyKind : 'characterMask';

        const parameters = { modelVersion: 'latest' };
        const redactionPolicy = { policyKind: kind };
        if (kind === 'characterMask' && redactionCharacter) {
            redactionPolicy.redactionCharacter = String(redactionCharacter).charAt(0);
        }
        parameters.redactionPolicy = redactionPolicy;

        const payload = {
            kind: 'PiiEntityRecognition',
            parameters,
            analysisInput: {
                documents: [{ id: '1', language: language || 'en', text }]
            }
        };

        const url = `${endpoint.replace(/\/$/, '')}/language/:analyze-text?api-version=${REST_API_VERSION}`;

        const resp = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Ocp-Apim-Subscription-Key': apiKey
            },
            body: JSON.stringify(payload)
        });

        const raw = await resp.json();
        if (!resp.ok) {
            return res.status(resp.status).json({
                error: raw?.error?.message || `REST call failed with HTTP ${resp.status}`,
                request: { url, payload },
                response: raw
            });
        }

        const doc = raw?.results?.documents?.[0];
        const entities = (doc?.entities || []).map(e => ({
            text: e.text,
            category: e.category,
            subCategory: e.subcategory,
            offset: e.offset,
            length: e.length,
            confidenceScore: e.confidenceScore
        }));

        res.json({
            method: 'rest',
            apiVersion: REST_API_VERSION,
            request: { url, payload },
            response: raw,
            originalText: text,
            redactedText: doc?.redactedText ?? '',
            entities
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: err.message || 'Unexpected server error' });
    }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
    console.log(`PII masking app running at http://localhost:${port}`);
});
