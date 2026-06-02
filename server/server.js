/**
 * @module VirtualOCR_Orchestrator
 * @version 3.0.0 Enterprise
 * @description Secure Node.js middleware server. Acts as an API Gateway and Firewall 
 * between the React frontend and the backend engines (Python & Gemini).
 * * @security_posture [OWASP Top 10 Defenses]
 * - A01: Broken Access Control -> path.resolve() boundary checking for both Image and PDF volumes.
 * - A03: Injection -> Strict MIME and Parameter checks.
 * - A04: Insecure Design -> Rate Limiting (Anti-DoS) & Multer Max-Size limits (15MB).
 * - A05: Security Misconfiguration -> Tailored Helmet CSP policy enforcing local isolation.
 * - A08: Software and Data Integrity -> Ephemeral buffers wiped universally via `finally` blocks.
 * * @performance 
 * - Migrated to fs.promises for fully non-blocking asynchronous directory traversals.
 */

require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const fs = require('fs');
const fsPromises = fs.promises; // Performance: Async file system operations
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
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false,
    frameguard: false,
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            connectSrc: ["'self'", "http://localhost:5000", "http://127.0.0.1:5000"],
            // STRICT FIX: Explicitly whitelist iframe sources
            frameSrc: ["'self'", "http://localhost:5000", "http://127.0.0.1:5000"],
            // STRICT FIX: Update ancestors to include the production CLI environments
            frameAncestors: ["'self'", "http://localhost:3000", "http://127.0.0.1:5000", "http://localhost:5000"],
            imgSrc: ["'self'", "data:", "blob:", "http://localhost:5000", "http://127.0.0.1:5000", "https://*"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com"]
        }
    }
}));

const corsOptions = {
    // STRICT FIX: Explicitly whitelist the dev server and both production loopback addresses
    origin: ['http://localhost:3000', 'http://127.0.0.1:5000', 'http://localhost:5000'],
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ==========================================
// SECURITY LAYER 2: DOS & PAYLOAD LIMITS
// ==========================================
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 150,
    message: { error: "SECURITY_ALERT: Rate Limit Exceeded. Try again later." }
});
app.use('/api/', apiLimiter);

const upload = multer({
    dest: 'uploads/',
    limits: { fileSize: 15 * 1024 * 1024 }, // 15MB Maximum Buffer
    fileFilter: (req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
            return cb(new Error('SECURITY_ALERT: Only image payloads are permitted.'));
        }
        cb(null, true);
    }
});

// ==========================================
// ENTERPRISE WORKSPACE & BOOK-SHELF CONFIG
// ==========================================
const WORKSPACE_DIR = process.env.WORKSPACE_DIR || '/media/sileosec/SANDISK/Viral/Books/CEH/OCR/';
const PDF_WORKSPACE_DIR = process.env.PDF_WORKSPACE_DIR || '/media/sileosec/SANDISK/Viral/Books/CEH/PDFs/';

// Boot-time sync operations (Safe to block here as it only runs once on startup)
if (!fs.existsSync(WORKSPACE_DIR)) {
    try {
        fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
        console.log(`[INIT] Created secure workspace mount at: ${WORKSPACE_DIR}`);
    } catch (err) {
        console.error(`\n[FATAL ERROR] Failed to mount storage at ${WORKSPACE_DIR}`);
        process.exit(1);
    }
}

if (!fs.existsSync(PDF_WORKSPACE_DIR)) {
    try { fs.mkdirSync(PDF_WORKSPACE_DIR, { recursive: true }); }
    catch (err) { console.error(`[FATAL ERROR] Failed to mount PDF storage at ${PDF_WORKSPACE_DIR}`); }
}

// SECURITY FIX: Explicitly disable directory indexing via dotfiles/index configuration
app.use('/scans', express.static(WORKSPACE_DIR, { dotfiles: 'ignore', index: false }));

// PDF Custom Middleware for strictly secure iframe embedding
app.use('/pdfs', (req, res, next) => {
    // Let the modern CSP frameAncestors rule (above) handle the security natively
    res.removeHeader('X-Frame-Options');
    next();
}, express.static(PDF_WORKSPACE_DIR, { dotfiles: 'ignore', index: false }));

const safetySettings = [
    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
];

/**
 * @route GET /api/pdf/modules
 * @description Retrieves a list of available PDF modules (directories) in the PDF workspace, ensuring strict path validation to prevent directory traversal attacks.
 * @security SECURITY_ALERT: Path resolution and validation to enforce strict access controls within the defined PDF workspace.
 * @performance Asynchronous directory reading with fs.promises for non-blocking I/O operations.
 */
app.get('/api/pdf/modules', async (req, res) => {
    try {
        const dirents = await fsPromises.readdir(PDF_WORKSPACE_DIR, { withFileTypes: true });
        const modules = dirents
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name);
        res.json({ modules });
    } catch (error) {
        res.status(500).json({ error: "Failed to scan PDF workspace volume." });
    }
});

/**
 * @route GET /api/pdf/files
 * @description Retrieves a list of PDF files for a specified module, ensuring strict path validation to prevent directory traversal attacks.
 * @security SECURITY_ALERT: Path resolution and validation to enforce strict access controls within the defined PDF workspace.
 * @performance Asynchronous directory reading with fs.promises for non-blocking I/O operations.
 */
app.get('/api/pdf/files', async (req, res) => {
    const rawModule = req.query.module;
    if (!rawModule || typeof rawModule !== 'string') return res.status(400).json({ error: "Invalid module parameter." });

    const sanitizedModule = path.basename(rawModule);
    const modulePath = path.resolve(PDF_WORKSPACE_DIR, sanitizedModule);

    // CRITICAL: Ensure the resolved path remains inside the PDF_WORKSPACE bounds
    if (!modulePath.startsWith(path.resolve(PDF_WORKSPACE_DIR))) {
        return res.status(403).json({ error: "SECURITY_ALERT: Path bounds violation." });
    }

    if (!fs.existsSync(modulePath)) return res.status(404).json({ error: "Module directory not found." });

    try {
        const files = await fsPromises.readdir(modulePath);
        const formattedFiles = files
            .filter(file => file.toLowerCase().endsWith('.pdf'))
            .map(file => ({
                name: file,
                url: `http://localhost:5000/pdfs/${encodeURIComponent(sanitizedModule)}/${encodeURIComponent(file)}`
            }));
        res.json({ files: formattedFiles });
    } catch (error) {
        res.status(500).json({ error: "Failed to read PDF module volume." });
    }
});

/**
 * @route GET /api/modules
 * @description Retrieves a list of available modules (directories) in the workspace, ensuring strict path validation to prevent directory traversal attacks.
 * @security SECURITY_ALERT: Path resolution and validation to enforce strict access controls within the defined workspace.
 * @performance Asynchronous directory reading with fs.promises for non-blocking I/O operations.
 */
app.get('/api/modules', async (req, res) => {
    try {
        const dirents = await fsPromises.readdir(WORKSPACE_DIR, { withFileTypes: true });
        const modules = dirents
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name);
        res.json({ modules });
    } catch (error) {
        res.status(500).json({ error: "Failed to scan workspace volume." });
    }
});

/**
 * @route GET /api/files
 * @description Retrieves a list of image files for a specified module, ensuring strict path validation to prevent directory traversal attacks.
 * @security SECURITY_ALERT: Path resolution and validation to enforce strict access controls within the defined workspace.
 * @performance Asynchronous directory reading with fs.promises for non-blocking I/O operations.
 */
app.get('/api/files', async (req, res) => {
    const rawModule = req.query.module;
    if (!rawModule || typeof rawModule !== 'string') return res.status(400).json({ error: "Invalid module parameter." });

    const sanitizedModule = path.basename(rawModule);
    const modulePath = path.resolve(WORKSPACE_DIR, sanitizedModule);

    // CRITICAL: Ensure the resolved path remains inside the WORKSPACE bounds
    if (!modulePath.startsWith(path.resolve(WORKSPACE_DIR))) {
        return res.status(403).json({ error: "SECURITY_ALERT: Path bounds violation." });
    }

    if (!fs.existsSync(modulePath)) return res.status(404).json({ error: "Module directory not found." });

    try {
        const files = await fsPromises.readdir(modulePath);
        const formattedFiles = files
            .filter(file => file.match(/\.(jpg|jpeg|png|webp|bmp|tiff)$/i))
            .map(file => ({
                name: file,
                url: `http://localhost:5000/scans/${encodeURIComponent(sanitizedModule)}/${encodeURIComponent(file)}`
            }));
        res.json({ files: formattedFiles });
    } catch (error) {
        res.status(500).json({ error: "Failed to read module volume." });
    }
});

/**
 * @route POST /api/ocr/local
 * @description Accepts an image file, forwards it to the local Python OCR engine, and returns extracted text and metadata.
 * @security SECURITY_ALERT: Strict MIME type enforcement and payload validation to prevent injection attacks.
 * @performance Ephemeral file handling with guaranteed cleanup in `finally` blocks to prevent storage bloat.
 */
app.post('/api/ocr/local', upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Invalid payload." });
    try {
        const form = new FormData();
        form.append('file', fs.createReadStream(req.file.path));
        const response = await axios.post('http://127.0.0.1:8000/scan', form, {
            headers: { ...form.getHeaders() }, timeout: 60000
        });
        res.json({ text: response.data.text, blocks: response.data.blocks || [], meta: { engine: response.data.stats.engine } });
    } catch (error) {
        res.status(500).json({ error: "LOCAL_ENGINE_TIMEOUT_OR_OFFLINE" });
    } finally {
        if (req.file && fs.existsSync(req.file.path)) {
            await fsPromises.unlink(req.file.path).catch(console.error);
        }
    }
});

/**
 * @route POST /api/ocr/ai
 * @description Accepts an image file, processes it through the Gemini API, and returns structured Markdown text.
 * @security SECURITY_ALERT: Strict MIME type enforcement and payload validation to prevent injection attacks.
 * @performance Ephemeral buffer handling with guaranteed cleanup in `finally` blocks to prevent memory leaks.
 */
app.post('/api/ocr/ai', upload.single('image'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Invalid payload." });
    try {
        const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
        const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash", safetySettings });
        const prompt = `You are a pure data-extraction engine. Extract all text and data from this image and format it perfectly into structured Markdown (tables, lists, headers).
CRITICAL RULES:
- DO NOT include any conversational text, explanations, or conclusions.
- DO NOT use phrases like "Based on the image".
- ONLY output the raw, formatted Markdown text.`;
        const imagePart = { inlineData: { data: Buffer.from(fs.readFileSync(req.file.path)).toString("base64"), mimeType: req.file.mimetype } };
        const result = await model.generateContent([prompt, imagePart]);
        const text = result.response.text();
        res.json({ text, blocks: [], meta: { engine: "Gemini-2.5-Flash (Premium)" } });
    } catch (error) {
        res.status(500).json({ text: `[API BLOCKED]: Safety Filter or Network Error.` });
        console.error("\n[GEMINI API CRASH]:", error);
        const errMsg = error.message || "Unknown AI Error";
        res.status(500).json({ text: `[GEMINI ERROR]: ${errMsg}` });
    } finally {
        if (req.file && fs.existsSync(req.file.path)) {
            await fsPromises.unlink(req.file.path).catch(console.error);
        }
    }
});

// ==========================================
// PRODUCTION FRONTEND SERVING
// ==========================================
// 1. Serve the optimized React build folder statically
app.use(express.static(path.join(__dirname, '../client/build')));

// 2. Catch-all route for React Router (Using Regex for Express 5+ compatibility)
app.get(/(.*)/, (req, res) => {
    res.sendFile(path.join(__dirname, '../client/build', 'index.html'));
});

const PORT = process.env.PORT || 5000;
// SECURITY LOCK: '127.0.0.1' ensures the app cannot be accessed via your LAN IP
app.listen(PORT, '127.0.0.1', () => {
    console.log(`[SYSTEM] VirtualOCR Gateway active on http://127.0.0.1:${PORT}`);
});