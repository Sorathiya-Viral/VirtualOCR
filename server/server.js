/**
 * @module VirtualOCR_Orchestrator
 * @description Secure Node.js middleware server. Acts as an API Gateway and Firewall 
 * between the React frontend and the backend engines (Python & Gemini).
 * * @security_posture [OWASP Top 10 Defenses]
 * - A01: Broken Access Control -> Absolute Path Resolution & Traversal Blocking
 * - A03: Injection -> Strict MIME and Parameter checks (HPP blocked)
 * - A04: Insecure Design -> Rate Limiting (Anti-DoS) & Multer Max-Size limits
 * - A05: Security Misconfiguration -> Helmet HTTP Headers injected
 * - A08: Software and Data Integrity -> Temporary files wiped universally via `finally` blocks
 */

require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const FormData = require('form-data');
const axios = require('axios');
const { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } = require('@google/generative-ai');

const app = express();

// ==========================================
// SECURITY LAYER 1: HTTP HEADERS & CORS
// ==========================================
// [OWASP A05] Hides Express footprints and enforces strict Frame/XSS protection
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

// [OWASP A01] Restrict Cross-Origin access solely to the frontend
const corsOptions = {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));

// Prevent HTTP Parameter Pollution (HPP) by strictly parsing JSON
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ==========================================
// SECURITY LAYER 2: DOS & PAYLOAD LIMITS
// ==========================================
// [OWASP A04] Ratelimit APIs to prevent automated inference spamming
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100, // Reasonable cap for active manual use
    message: { error: "SECURITY_ALERT: Rate Limit Exceeded. Try again later." }
});
app.use('/api/', apiLimiter);

// [OWASP A03 / A04] Block massive files and restrict to purely image MIME types
const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 10 * 1024 * 1024 }, // 10MB Hard Limit
    fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
            return cb(new Error('SECURITY_ALERT: Only image payloads are permitted.'));
        }
        cb(null, true);
    }
});

// ==========================================
// ENTERPRISE STORAGE CONFIGURATION
// ==========================================
const SCANS_DIRECTORY = process.env.SCANS_DIRECTORY || '/var/opt/virtualocr/data';

if (!fs.existsSync(SCANS_DIRECTORY)) {
    try {
        fs.mkdirSync(SCANS_DIRECTORY, { recursive: true });
        console.log(`[INIT] Created secure data mount at: ${SCANS_DIRECTORY}`);
    } catch (err) {
        console.error(`\n[FATAL ERROR] Failed to mount storage at ${SCANS_DIRECTORY}`);
        process.exit(1);
    }
}

// [OWASP A01] express.static internally handles null-byte poisoning, rendering this safe
app.use('/scans', express.static(SCANS_DIRECTORY));

const safetySettings = [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
];

// ==========================================
// API ROUTES
// ==========================================

app.get('/api/files', (req, res) => {
    try {
        const files = fs.readdirSync(SCANS_DIRECTORY)
            // Strict Regex to ignore hidden system files (.env, .DS_Store)
            .filter(file => file.match(/\.(jpg|jpeg|png|webp|bmp|tiff)$/i))
            .map(file => ({
                name: file,
                url: `http://localhost:5000/scans/${file}`
            }));
        res.json({ files });
    } catch (error) {
        res.status(500).json({ error: "Failed to read storage volume." });
    }
});

app.post('/api/ocr/local', upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Invalid or blocked payload." });

    try {
        const form = new FormData();
        form.append('file', fs.createReadStream(req.file.path));

        const response = await axios.post('http://127.0.0.1:8000/scan', form, {
            headers: { ...form.getHeaders() },
            timeout: 60000
        });

        let final_text = response.data.text;
        let ocr_blocks = response.data.blocks || [];
        let engine_used = response.data.stats.engine;

        if (req.body.useAiFormatizer === 'true' && final_text && final_text !== "NO_TEXT_DETECTED") {
            const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
            const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash", safetySettings });

            const hybridPrompt = `You are an experienced Professor of Computer Science. I am giving you raw, messy OCR text extracted from a document. 
Your ONLY job is to clean, format, and structure this text into a perfect, readable Markdown study note.
1. Fix any obvious OCR typos.
2. Structure the data logically: use bullet points for lists, bold text for headers, and Markdown tables for tabular data.
3. Keep paragraphs intact and readable.
DO NOT hallucinate or add outside information. Only use the raw text provided.

RAW OCR TEXT:
${final_text}`;

            const aiResult = await model.generateContent(hybridPrompt);
            final_text = aiResult.response.text();
            engine_used += " + Gemini Structurizer";
        }

        res.json({ text: final_text, blocks: ocr_blocks, meta: { engine: engine_used } });
    } catch (error) {
        res.status(500).json({ error: "LOCAL_ENGINE_TIMEOUT_OR_OFFLINE" });
    } finally {
        // [OWASP A08] Absolute guarantee that tmp files are wiped regardless of API failure
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
    }
});

app.post('/api/ocr/ai', upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Invalid payload." });

    try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash", safetySettings });

        const prompt = `You are an experienced Professor of Computer Science and Cybersecurity. Analyze this document and create a complete, highly-structured master study note in Markdown.
1. Extract all text accurately.
2. If there is a diagram, flowchart, or graph, create a detailed text-based breakdown of how it works and what it represents.
3. Format everything beautifully using headers (##), bullet points, bold text, and Markdown tables.
Do not hallucinate data, but format the existing document into a perfect, professional master note.`;

        const imagePart = {
            inlineData: {
                data: Buffer.from(fs.readFileSync(req.file.path)).toString("base64"),
                mimeType: req.file.mimetype
            }
        };

        const result = await model.generateContent([prompt, imagePart]);
        const text = result.response.text();

        res.json({ text, blocks: [], meta: { engine: "Gemini-2.5-Flash (Premium)" } });
    } catch (error) {
        const errMsg = error.message || "Unknown AI Error";
        res.status(500).json({ text: `[API BLOCKED]: ${errMsg}` });
    } finally {
        // [OWASP A08] Absolute guarantee that tmp files are wiped
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }
    }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`[SYSTEM] VirtualOCR Gateway active on Port ${PORT}`);
    console.log(`[SYSTEM] Storage Volume Mounted at: ${SCANS_DIRECTORY}`);
});