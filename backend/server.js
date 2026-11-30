const express = require("express");
const bcrypt = require("bcrypt");
const PDFDocument = require("pdfkit");
const ExcelJS = require("exceljs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const path = require("path");
const { AsyncLocalStorage } = require("async_hooks");
const fs = require("fs");
const cors = require("cors");
require("dotenv").config();

// Configuration problems are recorded here. A local run refuses to start; on Vercel the
// function stays alive and answers every API request with a clear JSON message instead.
const JWT_SECRET = process.env.JWT_SECRET || "";
const CONFIG_PROBLEMS = [];
if (JWT_SECRET.length < 32) CONFIG_PROBLEMS.push("JWT_SECRET is missing or shorter than 32 characters");
if (!process.env.DATABASE_URL) CONFIG_PROBLEMS.push("DATABASE_URL is not set");
if (CONFIG_PROBLEMS.length && require.main === module) {
    console.error("Server not started. Fix these settings in your .env file: " + CONFIG_PROBLEMS.join("; "));
    process.exit(1);
}
console.log("Database URL loaded:", Boolean(process.env.DATABASE_URL));
const { Pool, types } = require("pg");
// Send DATE columns back as plain "YYYY-MM-DD" text so timezones cannot shift the date
types.setTypeParser(1082, value => value);

const app = express();
app.disable("x-powered-by");
// Behind a reverse proxy (HTTPS in production), trust its address so login limits see the real visitor
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);

app.use(cors({
    origin: ["http://localhost:5000", "http://127.0.0.1:5000"],
    credentials: true
}));
app.use(express.json());

// Basic security headers
app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "same-origin");
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    // Only this site's own scripts and styles may run; no framing; no external connections
    res.set("Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; " +
        "base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    if (process.env.NODE_ENV === "production") {
        res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
});

// Parses the Cookie header into req.cookies (no extra package needed)
function parseCookies(header) {
    const cookies = {};
    String(header || "").split(";").forEach(part => {
        const index = part.indexOf("=");
        if (index > 0) {
            try {
                cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
            } catch (error) {
                // ignore malformed cookie values
            }
        }
    });
    return cookies;
}

app.use((req, res, next) => {
    req.cookies = parseCookies(req.headers.cookie);
    next();
});

// Every API address (the same list as vercel.json)
const API_PATH = /^\/(auth|students|departments|academic-years|classes|subjects|teachers|teacher-assignments|teacher|student|admin|preview|test-db|health-check)(\/|$)/;

// If the server is not configured, API requests get a clear JSON message (never a crash)
app.use((req, res, next) => {
    if (CONFIG_PROBLEMS.length && API_PATH.test(req.path) && req.path !== "/health-check") {
        console.error("Configuration problem:", CONFIG_PROBLEMS.join("; "));
        return res.status(503).json({ message: "The site is not fully set up yet. Please ask the administrator to check the server settings." });
    }
    next();
});

// ---------- Preview mode (sample data, no sign-in) ----------
// A preview uses its own cookie and is served ONLY from DEMO_DATABASE_URL, never from the real database.
// A real sign-in always takes precedence over a preview cookie.
const PREVIEW_COOKIE = "pvw";
const PREVIEW_HOURS = 2;
const requestContext = new AsyncLocalStorage();

function verifiedPayload(cookieName, req) {
    const token = req.cookies[cookieName];
    if (!token) return null;
    try {
        return jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    } catch (error) {
        return null;
    }
}

function isPreviewRequest(req) {
    if (verifiedPayload(SESSION_COOKIE, req)) return false;
    const payload = verifiedPayload(PREVIEW_COOKIE, req);
    return Boolean(payload && payload.preview === true);
}

// Runs every request inside its own context, and refuses changes during previews
// (and when DEMO_READ_ONLY=1). Sign-in, sign-out and starting a preview are always allowed.
app.use((req, res, next) => {
    requestContext.run({ preview: isPreviewRequest(req) }, () => {
        const changes = !["GET", "HEAD", "OPTIONS"].includes(req.method);
        const allowedPath = req.path.startsWith("/auth/") || req.path === "/preview/start";
        if (changes && !allowedPath) {
            if (requestContext.getStore().preview) {
                return res.status(403).json({ message: "Preview mode is read-only. Sample data cannot be changed." });
            }
            if (process.env.DEMO_READ_ONLY === "1") {
                return res.status(403).json({ message: "This is a read-only demo. Changes are disabled." });
            }
        }
        next();
    });
});

// The web pages are served from the same address as the API (http://localhost:5000)
// The frontend folder sits NEXT TO the backend folder: project/backend and project/frontend
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");
if (!fs.existsSync(path.join(FRONTEND_DIR, "index.html"))) {
    console.error(`Warning: login page not found. Expected index.html in: ${FRONTEND_DIR}`);
}
// Always re-check the frontend files, so the browser never runs an old copy of app.js or style.css
// Set before the static handler, so the header is always sent with each page and script
app.use((req, res, next) => {
    res.set("Cache-Control", "no-cache");
    next();
});
app.use(express.static(FRONTEND_DIR));

// ---------- Startup check: which frontend files are used, and do they contain the latest features ----------
// Reads a text file the way a browser does: honours a UTF-16 or UTF-8 byte-order mark (BOM).
function readFrontendText(file) {
    return decodeFrontendBytes(fs.readFileSync(file));
}

function decodeFrontendBytes(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
        return { text: bytes.slice(2).toString("utf16le"), encoding: "UTF-16 (Unicode)" };
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
        const swapped = Buffer.from(bytes.slice(2));
        swapped.swap16();
        return { text: swapped.toString("utf16le"), encoding: "UTF-16 (big-endian)" };
    }
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        return { text: bytes.slice(3).toString("utf8"), encoding: "UTF-8 with BOM" };
    }
    return { text: bytes.toString("utf8"), encoding: "UTF-8" };
}

// Finds every js/app.js and css/style.css inside the project (ignores node_modules)
function findFrontendCopies(root, relativeFile, depth = 0, found = []) {
    if (depth > 4) return found;
    let entries = [];
    try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (error) { return found; }
    for (const entry of entries) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        const full = path.join(root, entry.name);
        if (entry.isDirectory()) findFrontendCopies(full, relativeFile, depth + 1, found);
        else if (full.replace(/\\/g, "/").endsWith(relativeFile)) found.push(full);
    }
    return found;
}

function checkFrontendFile(label, file, marker) {
    if (!fs.existsSync(file)) {
        console.log(`Frontend check - ${label}: FILE NOT FOUND at ${file}`);
        return;
    }
    try {
        const info = fs.statSync(file);
        const decoded = readFrontendText(file);
        const found = decoded.text.includes(marker);
        console.log(`Frontend check - ${label}: ${found ? "YES" : "NO"}`);
        console.log(`    file:     ${path.resolve(file)}`);
        console.log(`    encoding: ${decoded.encoding}, size ${info.size} bytes, saved ${info.mtime.toLocaleString()}`);
        if (!found) console.log(`    action:   the file above is out of date. Replace it with the latest version.`);
    } catch (error) {
        console.log(`Frontend check - ${label}: could not read ${file} (${error.message})`);
    }
}

function runFrontendStartupCheck() {
    console.log(`Frontend folder used by the server: ${path.resolve(FRONTEND_DIR)}`);
    checkFrontendFile("password Show button code (js/app.js)", path.join(FRONTEND_DIR, "js", "app.js"), "data-toggle-password");
    checkFrontendFile("password Show button styles (css/style.css)", path.join(FRONTEND_DIR, "css", "style.css"), "pw-toggle");

    // Stray copies at the top of frontend/ are never used by index.html
    ["app.js", "style.css"].forEach(name => {
        if (fs.existsSync(path.join(FRONTEND_DIR, name))) {
            console.log(`WARNING: frontend/${name} is not used by the app. Move it out of the frontend folder.`);
        }
    });

    const projectRoot = path.resolve(__dirname, "..");
    const copies = findFrontendCopies(projectRoot, "js/app.js");
    if (copies.length > 1) {
        console.log(`WARNING: ${copies.length} copies of js/app.js were found in the project. Only the one above is served.`);
        copies.forEach(copy => console.log(`    - ${path.resolve(copy)}`));
        console.log("    Delete the extra copies (keep frontend/js/app.js) so you always edit the file that is served.");
    }
}

// Confirms what a browser actually receives from this running server
async function verifyServedFrontend(port) {
    const markers = [["/js/app.js", "data-toggle-password"], ["/css/style.css", "pw-toggle"]];
    for (const [url, marker] of markers) {
        try {
            const response = await fetch(`http://localhost:${port}${url}`);
            const body = decodeFrontendBytes(Buffer.from(await response.arrayBuffer())).text;
            console.log(`Served check - ${url}: ${response.status} ${body.includes(marker) ? "contains the latest feature (YES)" : "OLD VERSION (NO)"}`);
        } catch (error) {
            console.log(`Served check - ${url}: could not reach the server (${error.message})`);
        }
    }
}

runFrontendStartupCheck();

// ==========================================
// PHASE 8: SESSIONS, ROLES AND LOGIN PROTECTION
// ==========================================
const SESSION_COOKIE = "sid";
const CSRF_COOKIE = "csrf";
const SESSION_HOURS = Number(process.env.SESSION_HOURS) > 0 ? Number(process.env.SESSION_HOURS) : 8;
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const COOKIE_BASE = { sameSite: "strict", secure: IS_PRODUCTION, path: "/" };
const STAFF_LOGIN_ERROR = "Invalid email or password.";
const STUDENT_LOGIN_ERROR = "Invalid register number or date of birth.";
const TOO_MANY_ATTEMPTS = "Too many failed sign-in attempts. Please wait 15 minutes and try again.";

// Login attempt limiter (in memory). Per account: 5 failures blocks it for 15 minutes.
// Per IP address: a higher limit, so one shared college network is not locked out by a few mistakes.
const LOGIN_MAX_FAILURES = 5;
const LOGIN_IP_MAX_FAILURES = 50;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map();

function loginKeys(req, identifier) {
    return [`ip:${req.ip}`, `id:${String(identifier).toLowerCase()}`];
}

function isLoginBlocked(keys) {
    const now = Date.now();
    return keys.some(key => {
        const entry = loginAttempts.get(key);
        return entry && entry.blockedUntil > now;
    });
}

function recordLoginFailure(keys) {
    const now = Date.now();
    keys.forEach(key => {
        let entry = loginAttempts.get(key);
        if (!entry || entry.windowStart + LOGIN_WINDOW_MS < now) {
            entry = { failures: 0, windowStart: now, blockedUntil: 0 };
        }
        entry.failures += 1;
        const limit = key.startsWith("ip:") ? LOGIN_IP_MAX_FAILURES : LOGIN_MAX_FAILURES;
        if (entry.failures >= limit) {
            entry.blockedUntil = now + LOGIN_WINDOW_MS;
        }
        loginAttempts.set(key, entry);
    });
}

function clearLoginFailures(key) {
    loginAttempts.delete(key);
}

function startSession(res, payload) {
    const token = jwt.sign(payload, JWT_SECRET, { algorithm: "HS256", expiresIn: `${SESSION_HOURS}h` });
    const csrfToken = crypto.randomBytes(32).toString("hex");
    const maxAge = SESSION_HOURS * 60 * 60 * 1000;
    res.cookie(SESSION_COOKIE, token, { ...COOKIE_BASE, httpOnly: true, maxAge });
    res.cookie(CSRF_COOKIE, csrfToken, { ...COOKIE_BASE, httpOnly: false, maxAge });
}

function endSession(res) {
    res.clearCookie(PREVIEW_COOKIE, { ...COOKIE_BASE, httpOnly: true });
    res.clearCookie(SESSION_COOKIE, { ...COOKIE_BASE, httpOnly: true });
    res.clearCookie(CSRF_COOKIE, { ...COOKIE_BASE, httpOnly: false });
}

// Returns the signed-in user, or null. Re-checks the database so deleted or
// re-roled accounts lose access immediately (not only when the token expires).
async function loadSession(req) {
    // A real sign-in is used first. A preview cookie counts ONLY if it carries the preview flag.
    const previewPayload = verifiedPayload(PREVIEW_COOKIE, req);
    const payload = verifiedPayload(SESSION_COOKIE, req) || (previewPayload && previewPayload.preview === true ? previewPayload : null);
    if (!payload) return null;

    if (payload.role === "student") {
        const result = await pool.query("SELECT id, full_name FROM students WHERE id = $1", [String(payload.sub)]);
        if (!result.rows[0]) return null;
        return { role: "student", id: result.rows[0].id, name: result.rows[0].full_name };
    }

    const result = await pool.query(
        `SELECT u.id, u.role, u.email, t.id AS teacher_id, t.full_name
         FROM app_users u
         LEFT JOIN teachers t ON t.user_id = u.id
         WHERE u.id = $1`,
        [String(payload.sub)]
    );
    const row = result.rows[0];
    if (!row || row.role !== payload.role) return null;
    if (row.role === "teacher" && !row.teacher_id) return null;

    return {
        role: row.role,
        id: row.id,
        teacherId: row.teacher_id,
        name: row.full_name || "Administrator",
        email: row.email
    };
}

function csrfIsValid(req) {
    const cookieValue = req.cookies[CSRF_COOKIE] || "";
    const headerValue = req.get("X-CSRF-Token") || "";
    if (!cookieValue || cookieValue.length !== headerValue.length) return false;
    return crypto.timingSafeEqual(Buffer.from(cookieValue), Buffer.from(headerValue));
}

// Route guard: signed in, correct role, and (for changes) a valid CSRF token
function requireRole(...roles) {
    return async (req, res, next) => {
        try {
            const user = await loadSession(req);
            if (!user) {
                return res.status(401).json({ message: "Please sign in to continue." });
            }
            if (!roles.includes(user.role)) {
                return res.status(403).json({ message: "You do not have permission to use this page or action." });
            }
            const isChange = !["GET", "HEAD", "OPTIONS"].includes(req.method);
            if (isChange && !csrfIsValid(req)) {
                return res.status(403).json({ message: "Security check failed. Refresh the page and try again." });
            }
            req.user = user;
            next();
        } catch (error) {
            console.error("Authentication check error:", error.message);
            res.status(500).json({ message: "Could not check your sign-in. Please try again." });
        }
    };
}

// Admin-only API areas (teacher and student areas are protected in later phases)
app.use(
    ["/students", "/departments", "/academic-years", "/classes", "/subjects",
     "/teachers", "/teacher-assignments", "/test-db"],
    requireRole("admin")
);

// Teacher area: only signed-in teachers (see each route for the class/subject checks)
app.use("/teacher", requireRole("teacher"));

// Student area: only signed-in students, and each student sees only their own records
app.use("/student", requireRole("student"));

// Admin attendance area: administrators only
app.use("/admin/attendance", requireRole("admin"));

// Admin dashboard and reports: administrators only
app.use("/admin/dashboard", requireRole("admin"));
app.use("/admin/reports", requireRole("admin"));

// Used to keep timing similar when an email does not exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("placeholder-password-for-timing", 12);

async function staffSignIn(req, res, expectedRole) {
    const email = cleanText(req.body && req.body.email).toLowerCase();
    const password = req.body && typeof req.body.password === "string" ? req.body.password : "";

    if (!email || !password) {
        return res.status(400).json({ message: "Email and password are required." });
    }
    if (password.length > 72) {
        return res.status(400).json({ message: STAFF_LOGIN_ERROR });
    }

    const keys = loginKeys(req, `${expectedRole}:${email}`);
    if (isLoginBlocked(keys)) {
        return res.status(429).json({ message: TOO_MANY_ATTEMPTS });
    }

    const result = await pool.query(
        `SELECT u.id, u.email, u.password_hash, u.role, t.id AS teacher_id, t.full_name
         FROM app_users u
         LEFT JOIN teachers t ON t.user_id = u.id
         WHERE lower(u.email) = $1`,
        [email]
    );
    const user = result.rows[0];
    const passwordMatches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_PASSWORD_HASH);
    const roleMatches = Boolean(user) && user.role === expectedRole &&
        (expectedRole !== "teacher" || Boolean(user.teacher_id));

    if (!user || !passwordMatches || !roleMatches) {
        recordLoginFailure(keys);
        return res.status(401).json({ message: STAFF_LOGIN_ERROR });
    }

    clearLoginFailures(keys[1]);
    startSession(res, { sub: String(user.id), role: expectedRole });
    res.json({
        message: "Signed in.",
        user: { role: expectedRole, name: user.full_name || "Administrator", email: user.email }
    });
}

app.post("/auth/admin/login", async (req, res) => {
    try {
        await staffSignIn(req, res, "admin");
    } catch (error) {
        console.error("Admin login error:", error.message);
        res.status(500).json({ message: "Sign-in failed. Please try again." });
    }
});

app.post("/auth/teacher/login", async (req, res) => {
    try {
        await staffSignIn(req, res, "teacher");
    } catch (error) {
        console.error("Teacher login error:", error.message);
        res.status(500).json({ message: "Sign-in failed. Please try again." });
    }
});

// Students sign in with register number + date of birth every time (no password accounts)
app.post("/auth/student/login", async (req, res) => {
    try {
        const registerNumber = cleanText(req.body && req.body.register_number);
        const dateOfBirth = cleanText(req.body && req.body.date_of_birth);

        if (!registerNumber || !dateOfBirth) {
            return res.status(400).json({ message: "Register number and date of birth are required." });
        }
        if (!isValidDateString(dateOfBirth)) {
            return res.status(400).json({ message: STUDENT_LOGIN_ERROR });
        }

        const keys = loginKeys(req, `student:${registerNumber}`);
        if (isLoginBlocked(keys)) {
            return res.status(429).json({ message: TOO_MANY_ATTEMPTS });
        }

        const result = await pool.query(
            `SELECT id, full_name, register_number FROM students
             WHERE register_number = $1 AND date_of_birth = $2::date`,
            [registerNumber, dateOfBirth]
        );

        if (result.rows.length === 0) {
            recordLoginFailure(keys);
            return res.status(401).json({ message: STUDENT_LOGIN_ERROR });
        }

        clearLoginFailures(keys[1]);
        const student = result.rows[0];
        startSession(res, { sub: String(student.id), role: "student" });
        res.json({
            message: "Signed in.",
            user: { role: "student", name: student.full_name, register_number: student.register_number }
        });
    } catch (error) {
        console.error("Student login error:", error.message);
        res.status(500).json({ message: "Sign-in failed. Please try again." });
    }
});

app.post("/auth/logout", (req, res) => {
    endSession(res);
    res.json({ message: "Signed out." });
});

app.get("/auth/me", async (req, res) => {
    try {
        const user = await loadSession(req);
        if (!user) return res.status(401).json({ message: "Not signed in." });
        res.json({ user: { role: user.role, name: user.name, preview: isPreviewRequest(req) } });
    } catch (error) {
        console.error("Session check error:", error.message);
        res.status(500).json({ message: "Could not check your sign-in." });
    }
});


// Supabase database connection
// Database connection security. Set DATABASE_CA_FILE to the path of your Supabase CA certificate
// (PEM file) to enforce certificate verification. Without it, the connection is encrypted but the
// server certificate is not verified, and a warning is printed at startup.
// On Vercel, paste the certificate text into DATABASE_CA_PEM (there are no files there).
// DATABASE_CA_FILE works only on a local computer. Neither value is required, but one is recommended.
function readDatabaseCertificate() {
    if (process.env.DATABASE_CA_PEM) return process.env.DATABASE_CA_PEM.replace(/\\n/g, "\n");
    if (process.env.DATABASE_CA_FILE) {
        try {
            return fs.readFileSync(process.env.DATABASE_CA_FILE, "utf8");
        } catch (error) {
            CONFIG_PROBLEMS.push("DATABASE_CA_FILE cannot be read (on Vercel, use DATABASE_CA_PEM instead)");
        }
    }
    return null;
}
const databaseCa = readDatabaseCertificate();
const databaseSsl = databaseCa
    ? { ca: databaseCa, rejectUnauthorized: true }
    : { rejectUnauthorized: false };
if (!databaseCa) {
    console.warn("Security warning: no database certificate is set (DATABASE_CA_PEM or DATABASE_CA_FILE), so the database certificate is not verified.");
}

const realPool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: databaseSsl
});
const demoPool = process.env.DEMO_DATABASE_URL
    ? new Pool({ connectionString: process.env.DEMO_DATABASE_URL, ssl: databaseSsl, max: 5 })
    : null;

function databaseForRequest() {
    const context = requestContext.getStore();
    if (context && context.preview) {
        // Never fall back to the real database for a preview
        if (!demoPool) throw new Error("Preview database is not configured");
        return demoPool;
    }
    return realPool;
}

// Every route keeps calling pool.query / pool.connect; this decides which database answers
const pool = {
    query: (...args) => databaseForRequest().query(...args),
    connect: (...args) => databaseForRequest().connect(...args),
    end: () => { if (demoPool) demoPool.end(); return realPool.end(); }
};

// ADD DEPARTMENT
app.post("/departments", async (req, res) => {
    try {
        const name = String(req.body.name || "").trim();

        if (!name) {
            return res.status(400).json({
                message: "Department name is required"
            });
        }

        if (name.length > 100) {
            return res.status(400).json({
                message: "Department name must be 100 characters or fewer"
            });
        }

        const result = await pool.query(
            "INSERT INTO departments (name) VALUES ($1) RETURNING *",
            [name]
        );

        res.status(201).json({
            message: "Department added successfully!",
            department: result.rows[0]
        });

    } catch (error) {
        console.error("Department error:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                message: "A department with this name already exists"
            });
        }

        res.status(500).json({
            message: "Failed to add department"
        });
    }
});

// GET ALL DEPARTMENTS
app.get("/departments", async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM departments ORDER BY id"
        );

        res.json(result.rows);

    } catch (error) {
        console.error("Department error:", error.message);

        res.status(500).json({
            message: "Failed to fetch departments"
        });
    }
});
// ==========================================
// STUDENT MANAGEMENT APIs
// ==========================================

// ==========================================
// STUDENT VALIDATION (shared by add and edit)
// ==========================================
function isEmptyValue(value) {
    return value === undefined || value === null || String(value).trim() === "";
}

// Accepts only a real calendar date written as YYYY-MM-DD (e.g. rejects 2024-02-30)
function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
        date.getUTCFullYear() === year &&
        date.getUTCMonth() === month - 1 &&
        date.getUTCDate() === day
    );
}

function todayAsString() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${now.getFullYear()}-${month}-${day}`;
}

// Returns { error: "message" } when invalid, or { values: {...} } when valid
function validateStudentInput(body) {
    if (isEmptyValue(body.register_number)) {
        return { error: "Register number is required" };
    }
    if (String(body.register_number).trim().length > 30) {
        return { error: "Register number must be 30 characters or fewer" };
    }

    if (isEmptyValue(body.full_name)) {
        return { error: "Student name is required" };
    }
    if (String(body.full_name).trim().length > 100) {
        return { error: "Student name must be 100 characters or fewer" };
    }

    if (isEmptyValue(body.date_of_birth)) {
        return { error: "Date of birth is required" };
    }

    const dateOfBirth = String(body.date_of_birth).trim();

    if (!isValidDateString(dateOfBirth)) {
        return { error: "Date of birth must be a valid date" };
    }

    if (dateOfBirth > todayAsString()) {
        return { error: "Date of birth cannot be in the future" };
    }

    if (isEmptyValue(body.department_id)) {
        return { error: "Department is required" };
    }

    const departmentId = Number(body.department_id);
    if (!Number.isInteger(departmentId) || departmentId <= 0) {
        return { error: "Invalid department ID" };
    }

    if (isEmptyValue(body.academic_year)) {
        return { error: "Academic year is required" };
    }
    if (String(body.academic_year).trim().length > 50) {
        return { error: "Academic year must be 50 characters or fewer" };
    }

    if (isEmptyValue(body.year)) {
        return { error: "Year of study is required" };
    }

    const yearNumber = Number(body.year);
    if (!Number.isInteger(yearNumber) || yearNumber < 1 || yearNumber > 6) {
        return { error: "Year must be between 1 and 6" };
    }

    if (isEmptyValue(body.section)) {
        return { error: "Section is required" };
    }
    if (String(body.section).trim().length > 5) {
        return { error: "Section must be 5 characters or fewer" };
    }

    return {
        values: {
            register_number: String(body.register_number).trim(),
            full_name: String(body.full_name).trim(),
            date_of_birth: dateOfBirth,
            department_id: departmentId,
            academic_year: String(body.academic_year).trim(),
            year: yearNumber,
            section: String(body.section).trim()
        }
    };
}

// ADD NEW STUDENT
app.post("/students", async (req, res) => {
    try {
        const check = validateStudentInput(req.body || {});

        if (check.error) {
            return res.status(400).json({ message: check.error });
        }

        const v = check.values;

        const result = await pool.query(
            `INSERT INTO students
            (register_number, full_name, date_of_birth,
             department_id, academic_year, year, section)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING *`,
            [
                v.register_number,
                v.full_name,
                v.date_of_birth,
                v.department_id,
                v.academic_year,
                v.year,
                v.section
            ]
        );

        res.status(201).json({
            message: "Student added successfully!",
            student: result.rows[0]
        });

    } catch (error) {
        console.error("Student add error:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                message: "This register number already exists"
            });
        }

        if (error.code === "23503") {
            return res.status(400).json({
                message: error.constraint === "students_academic_year_fkey"
                    ? "Selected academic year does not exist. Add it on the Academic Years page first."
                    : "Selected department does not exist"
            });
        }

        res.status(500).json({
            message: "Failed to add student"
        });
    }
});

// UPDATE STUDENT
app.put("/students/:id", async (req, res) => {
    try {
        const studentId = Number(req.params.id);

        if (!Number.isInteger(studentId) || studentId <= 0) {
            return res.status(400).json({
                message: "Invalid student ID"
            });
        }

        const check = validateStudentInput(req.body || {});

        if (check.error) {
            return res.status(400).json({ message: check.error });
        }

        const v = check.values;

        const result = await pool.query(
            `UPDATE students
             SET register_number = $1,
                 full_name = $2,
                 date_of_birth = $3,
                 department_id = $4,
                 academic_year = $5,
                 year = $6,
                 section = $7
             WHERE id = $8
             RETURNING *`,
            [
                v.register_number,
                v.full_name,
                v.date_of_birth,
                v.department_id,
                v.academic_year,
                v.year,
                v.section,
                studentId
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Student not found"
            });
        }

        res.json({
            message: "Student updated successfully!",
            student: result.rows[0]
        });

    } catch (error) {
        console.error("Student update error:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                message: "Register number already exists"
            });
        }

        if (error.code === "23503") {
            return res.status(400).json({
                message: error.constraint === "students_academic_year_fkey"
                    ? "Selected academic year does not exist. Add it on the Academic Years page first."
                    : "Selected department does not exist"
            });
        }

        res.status(500).json({
            message: "Failed to update student"
        });
    }
});

// DELETE STUDENT
app.delete("/students/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "DELETE FROM students WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                message: "Student not found"
            });
        }

        res.json({
            message: "Student deleted successfully!",
            student: result.rows[0]
        });

    } catch (error) {
        console.error("Student delete error:", error.message);

        res.status(500).json({
            message: "Failed to delete student"
        });
    }
});


// GET ALL STUDENTS
app.get("/students", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                id,
                register_number,
                date_of_birth,
                full_name,
                department_id,
                academic_year,
                year,
                section,
                created_at
            FROM students
            ORDER BY id`
        );

        res.json(result.rows);

    } catch (error) {
        console.error("Student fetch error:", error.message);

        res.status(500).json({
            message: "Failed to fetch students"
        });
    }
});
// ==========================================
// PHASES 3-7: SHARED HELPERS
// ==========================================
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

function cleanText(value) {
    return value === undefined || value === null ? "" : String(value).trim();
}


// Counts rows in dependent tables; returns a list of human-readable blockers
async function dependencyBlockers(client, checks) {
    const blockers = [];
    for (const check of checks) {
        const result = await client.query(check.sql, check.params);
        const count = Number(result.rows[0].n);
        if (count > 0) {
            blockers.push(`${count} ${check.label}${count === 1 ? "" : "s"}`);
        }
    }
    return blockers;
}

// ==========================================
// PHASE 3: ACADEMIC YEARS
// ==========================================
function validateAcademicYear(body) {
    const name = cleanText(body.name);
    const startDate = cleanText(body.start_date);
    const endDate = cleanText(body.end_date);

    if (!name) return { error: "Academic year name is required" };
    if (name.length > 50) return { error: "Academic year name must be 50 characters or fewer" };
    if (!startDate) return { error: "Start date is required" };
    if (!isValidDateString(startDate)) return { error: "Start date must be a valid date" };
    if (!endDate) return { error: "End date is required" };
    if (!isValidDateString(endDate)) return { error: "End date must be a valid date" };
    if (endDate <= startDate) return { error: "End date must be later than the start date" };

    return { values: { name, start_date: startDate, end_date: endDate } };
}

app.get("/academic-years", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT ay.id, ay.name,
                   to_char(ay.start_date, 'YYYY-MM-DD') AS start_date,
                   to_char(ay.end_date, 'YYYY-MM-DD') AS end_date,
                   ay.is_current,
                   (SELECT COUNT(*)::int FROM students s WHERE s.academic_year = ay.name) AS student_count
            FROM academic_years ay
            ORDER BY ay.start_date DESC NULLS LAST, ay.name`);
        res.json(result.rows);
    } catch (error) {
        console.error("Academic year fetch error:", error.message);
        res.status(500).json({ message: "Failed to fetch academic years" });
    }
});

app.post("/academic-years", async (req, res) => {
    try {
        const check = validateAcademicYear(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        const result = await pool.query(
            `INSERT INTO academic_years (name, start_date, end_date, is_current)
             VALUES ($1, $2, $3, false)
             RETURNING id, name, to_char(start_date,'YYYY-MM-DD') AS start_date,
                       to_char(end_date,'YYYY-MM-DD') AS end_date, is_current`,
            [v.name, v.start_date, v.end_date]
        );
        res.status(201).json({ message: "Academic year added successfully!", academic_year: result.rows[0] });
    } catch (error) {
        console.error("Academic year add error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This academic year already exists" });
        res.status(500).json({ message: "Failed to add academic year" });
    }
});

app.put("/academic-years/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid academic year ID" });

        const check = validateAcademicYear(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        await client.query("BEGIN");
        const existing = await client.query("SELECT name FROM academic_years WHERE id = $1 FOR UPDATE", [id]);
        if (existing.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Academic year not found" });
        }

        // Renaming updates linked students automatically (ON UPDATE CASCADE); count them for the message
        const linked = await client.query("SELECT COUNT(*)::int AS n FROM students WHERE academic_year = $1", [existing.rows[0].name]);

        const updated = await client.query(
            `UPDATE academic_years SET name = $1, start_date = $2, end_date = $3
             WHERE id = $4
             RETURNING id, name, to_char(start_date,'YYYY-MM-DD') AS start_date,
                       to_char(end_date,'YYYY-MM-DD') AS end_date, is_current`,
            [v.name, v.start_date, v.end_date, id]
        );
        await client.query("COMMIT");

        const renamed = existing.rows[0].name !== v.name;
        res.json({
            message: renamed
                ? `Academic year updated. ${linked.rows[0].n} student record(s) now use the new name.`
                : "Academic year updated successfully!",
            academic_year: updated.rows[0]
        });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Academic year update error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "An academic year with this name already exists" });
        res.status(500).json({ message: "Failed to update academic year" });
    } finally {
        client.release();
    }
});

// Makes one academic year current and all others not current, in one transaction
app.put("/academic-years/:id/current", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid academic year ID" });

        await client.query("BEGIN");
        await client.query("UPDATE academic_years SET is_current = false WHERE is_current = true");
        const result = await client.query(
            "UPDATE academic_years SET is_current = true WHERE id = $1 RETURNING name", [id]
        );
        if (result.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Academic year not found" });
        }
        await client.query("COMMIT");
        res.json({ message: `${result.rows[0].name} is now the current academic year.` });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Set current academic year error:", error.message);
        res.status(500).json({ message: "Failed to set current academic year" });
    } finally {
        client.release();
    }
});

app.delete("/academic-years/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid academic year ID" });

        const existing = await pool.query("SELECT name, is_current FROM academic_years WHERE id = $1", [id]);
        if (existing.rows.length === 0) return res.status(404).json({ message: "Academic year not found" });

        if (existing.rows[0].is_current) {
            return res.status(409).json({
                message: "This is the current academic year. Set another academic year as current before deleting it."
            });
        }

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM students WHERE academic_year = $1", params: [existing.rows[0].name], label: "student" }
        ]);
        if (blockers.length) {
            return res.status(409).json({
                message: `Cannot delete this academic year because it is used by ${blockers.join(", ")}. Move those students to another academic year first.`
            });
        }

        await pool.query("DELETE FROM academic_years WHERE id = $1", [id]);
        res.json({ message: "Academic year deleted successfully!" });
    } catch (error) {
        console.error("Academic year delete error:", error.message);
        if (error.code === "23503") {
            return res.status(409).json({ message: "Cannot delete this academic year because students still use it." });
        }
        res.status(500).json({ message: "Failed to delete academic year" });
    }
});

// ==========================================
// PHASE 4: DEPARTMENTS (edit and delete)
// ==========================================
app.put("/departments/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid department ID" });

        const name = cleanText(req.body.name);
        if (!name) return res.status(400).json({ message: "Department name is required" });
        if (name.length > 100) return res.status(400).json({ message: "Department name must be 100 characters or fewer" });

        const result = await pool.query(
            "UPDATE departments SET name = $1 WHERE id = $2 RETURNING *", [name, id]
        );
        if (result.rows.length === 0) return res.status(404).json({ message: "Department not found" });

        res.json({ message: "Department updated successfully!", department: result.rows[0] });
    } catch (error) {
        console.error("Department update error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "A department with this name already exists" });
        res.status(500).json({ message: "Failed to update department" });
    }
});

app.delete("/departments/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid department ID" });

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM students WHERE department_id = $1", params: [id], label: "student" },
            { sql: "SELECT COUNT(*)::int AS n FROM teachers WHERE department_id = $1", params: [id], label: "teacher" },
            { sql: "SELECT COUNT(*)::int AS n FROM subjects WHERE department_id = $1", params: [id], label: "subject" },
            { sql: "SELECT COUNT(*)::int AS n FROM class_sections WHERE department_id = $1", params: [id], label: "class" }
        ]);
        if (blockers.length) {
            return res.status(409).json({
                message: `Cannot delete this department because it is linked to ${blockers.join(", ")}. Remove or move those records first.`
            });
        }

        const result = await pool.query("DELETE FROM departments WHERE id = $1 RETURNING id", [id]);
        if (result.rows.length === 0) return res.status(404).json({ message: "Department not found" });

        res.json({ message: "Department deleted successfully!" });
    } catch (error) {
        console.error("Department delete error:", error.message);
        if (error.code === "23503") return res.status(409).json({ message: "Cannot delete this department because other records still use it." });
        res.status(500).json({ message: "Failed to delete department" });
    }
});

// ==========================================
// PHASE 5: CLASSES AND SECTIONS (class_sections)
// Students belong to a class when their department, year and section match.
// ==========================================
function validateClass(body) {
    const departmentId = parseId(body.department_id);
    const year = Number(body.year);
    const section = cleanText(body.section).toUpperCase();

    if (!departmentId) return { error: "Please select a valid department" };
    if (!Number.isInteger(year) || year < 1 || year > 6) return { error: "Year of study must be between 1 and 6" };
    if (!/^[A-Z0-9]{1,5}$/.test(section)) return { error: "Section must be 1 to 5 letters or numbers (for example A, B or C)" };

    return { values: { department_id: departmentId, year, section } };
}

app.get("/classes", async (req, res) => {
    try {
        const departmentId = req.query.department_id ? parseId(req.query.department_id) : null;
        const year = req.query.year ? Number(req.query.year) : null;
        const section = req.query.section ? cleanText(req.query.section).toUpperCase() : null;

        const result = await pool.query(`
            SELECT cs.id, cs.department_id, d.name AS department_name, cs.year, cs.section,
                   (SELECT COUNT(*)::int FROM students s
                     WHERE s.department_id = cs.department_id AND s.year = cs.year AND s.section = cs.section) AS student_count
            FROM class_sections cs
            LEFT JOIN departments d ON d.id = cs.department_id
            WHERE ($1::bigint IS NULL OR cs.department_id = $1)
              AND ($2::int IS NULL OR cs.year = $2)
              AND ($3::text IS NULL OR cs.section = $3)
            ORDER BY d.name, cs.year, cs.section`,
            [departmentId, year, section]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Class fetch error:", error.message);
        res.status(500).json({ message: "Failed to fetch classes" });
    }
});

app.post("/classes", async (req, res) => {
    try {
        const check = validateClass(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        const result = await pool.query(
            "INSERT INTO class_sections (department_id, year, section) VALUES ($1, $2, $3) RETURNING *",
            [v.department_id, v.year, v.section]
        );
        res.status(201).json({ message: "Class added successfully!", class: result.rows[0] });
    } catch (error) {
        console.error("Class add error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This class already exists for the selected department, year and section" });
        if (error.code === "23503") return res.status(400).json({ message: "Selected department does not exist" });
        res.status(500).json({ message: "Failed to add class" });
    }
});

app.put("/classes/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid class ID" });

        const check = validateClass(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        await client.query("BEGIN");
        const existing = await client.query("SELECT * FROM class_sections WHERE id = $1 FOR UPDATE", [id]);
        if (existing.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Class not found" });
        }
        const old = existing.rows[0];

        // Changing department, year or section would silently move linked students and history, so block it
        const changesKey = old.department_id !== v.department_id || old.year !== v.year || old.section !== v.section;
        if (changesKey) {
            const blockers = await dependencyBlockers(client, [
                { sql: "SELECT COUNT(*)::int AS n FROM students WHERE department_id = $1 AND year = $2 AND section = $3", params: [old.department_id, old.year, old.section], label: "student" },
                { sql: "SELECT COUNT(*)::int AS n FROM teacher_assignments WHERE class_id = $1", params: [id], label: "teacher assignment" },
                { sql: "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE class_id = $1", params: [id], label: "attendance session" }
            ]);
            if (blockers.length) {
                await client.query("ROLLBACK");
                return res.status(409).json({
                    message: `Cannot change this class's department, year or section because it is linked to ${blockers.join(", ")}.`
                });
            }
        }

        const updated = await client.query(
            "UPDATE class_sections SET department_id = $1, year = $2, section = $3 WHERE id = $4 RETURNING *",
            [v.department_id, v.year, v.section, id]
        );
        await client.query("COMMIT");
        res.json({ message: "Class updated successfully!", class: updated.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Class update error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This class already exists for the selected department, year and section" });
        res.status(500).json({ message: "Failed to update class" });
    } finally {
        client.release();
    }
});

app.delete("/classes/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid class ID" });

        const existing = await pool.query("SELECT * FROM class_sections WHERE id = $1", [id]);
        if (existing.rows.length === 0) return res.status(404).json({ message: "Class not found" });
        const c = existing.rows[0];

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM students WHERE department_id = $1 AND year = $2 AND section = $3", params: [c.department_id, c.year, c.section], label: "student" },
            { sql: "SELECT COUNT(*)::int AS n FROM teacher_assignments WHERE class_id = $1", params: [id], label: "teacher assignment" },
            { sql: "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE class_id = $1", params: [id], label: "attendance session" }
        ]);
        if (blockers.length) {
            return res.status(409).json({
                message: `Cannot delete this class because it is linked to ${blockers.join(", ")}.`
            });
        }

        await pool.query("DELETE FROM class_sections WHERE id = $1", [id]);
        res.json({ message: "Class deleted successfully!" });
    } catch (error) {
        console.error("Class delete error:", error.message);
        if (error.code === "23503") return res.status(409).json({ message: "Cannot delete this class because other records still use it." });
        res.status(500).json({ message: "Failed to delete class" });
    }
});

// ==========================================
// PHASE 6: SUBJECTS
// ==========================================
function validateSubject(body) {
    const departmentId = parseId(body.department_id);
    const code = cleanText(body.subject_code).toUpperCase();
    const name = cleanText(body.subject_name);

    if (!departmentId) return { error: "Please select a valid department" };
    if (!code) return { error: "Subject code is required" };
    if (!/^[A-Z0-9-]{1,20}$/.test(code)) return { error: "Subject code may use only letters, numbers and hyphens (max 20)" };
    if (!name) return { error: "Subject name is required" };
    if (name.length > 100) return { error: "Subject name must be 100 characters or fewer" };

    return { values: { department_id: departmentId, subject_code: code, subject_name: name } };
}

app.get("/subjects", async (req, res) => {
    try {
        const departmentId = req.query.department_id ? parseId(req.query.department_id) : null;
        const result = await pool.query(`
            SELECT s.id, s.department_id, d.name AS department_name, s.subject_code, s.subject_name
            FROM subjects s
            LEFT JOIN departments d ON d.id = s.department_id
            WHERE ($1::bigint IS NULL OR s.department_id = $1)
            ORDER BY d.name, s.subject_code`, [departmentId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Subject fetch error:", error.message);
        res.status(500).json({ message: "Failed to fetch subjects" });
    }
});

app.post("/subjects", async (req, res) => {
    try {
        const check = validateSubject(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        const result = await pool.query(
            "INSERT INTO subjects (department_id, subject_code, subject_name) VALUES ($1, $2, $3) RETURNING *",
            [v.department_id, v.subject_code, v.subject_name]
        );
        res.status(201).json({ message: "Subject added successfully!", subject: result.rows[0] });
    } catch (error) {
        console.error("Subject add error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This subject code is already used by another subject" });
        if (error.code === "23503") return res.status(400).json({ message: "Selected department does not exist" });
        res.status(500).json({ message: "Failed to add subject" });
    }
});

app.put("/subjects/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid subject ID" });

        const check = validateSubject(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        const result = await pool.query(
            "UPDATE subjects SET department_id = $1, subject_code = $2, subject_name = $3 WHERE id = $4 RETURNING *",
            [v.department_id, v.subject_code, v.subject_name, id]
        );
        if (result.rows.length === 0) return res.status(404).json({ message: "Subject not found" });
        res.json({ message: "Subject updated successfully!", subject: result.rows[0] });
    } catch (error) {
        console.error("Subject update error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This subject code is already used by another subject" });
        res.status(500).json({ message: "Failed to update subject" });
    }
});

app.delete("/subjects/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid subject ID" });

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM teacher_assignments WHERE subject_id = $1", params: [id], label: "teacher assignment" },
            { sql: "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE subject_id = $1", params: [id], label: "attendance session" }
        ]);
        if (blockers.length) {
            return res.status(409).json({ message: `Cannot delete this subject because it is linked to ${blockers.join(", ")}.` });
        }

        const result = await pool.query("DELETE FROM subjects WHERE id = $1 RETURNING id", [id]);
        if (result.rows.length === 0) return res.status(404).json({ message: "Subject not found" });
        res.json({ message: "Subject deleted successfully!" });
    } catch (error) {
        console.error("Subject delete error:", error.message);
        if (error.code === "23503") return res.status(409).json({ message: "Cannot delete this subject because other records still use it." });
        res.status(500).json({ message: "Failed to delete subject" });
    }
});

// ==========================================
// PHASE 7: TEACHERS (teachers + app_users with role 'teacher')
// Passwords are stored only as bcrypt hashes and are never returned by the API.
// ==========================================
function validateTeacher(body, { passwordRequired }) {
    const employeeId = cleanText(body.employee_id).toUpperCase();
    const fullName = cleanText(body.full_name);
    const departmentId = parseId(body.department_id);
    const email = cleanText(body.email).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";

    if (!employeeId) return { error: "Employee ID is required" };
    if (!/^[A-Z0-9\-\/]{1,20}$/.test(employeeId)) return { error: "Employee ID may use only letters, numbers, hyphens and slashes (max 20)" };
    if (!fullName) return { error: "Full name is required" };
    if (fullName.length > 100) return { error: "Full name must be 100 characters or fewer" };
    if (!departmentId) return { error: "Please select a department" };
    if (!email) return { error: "Login email is required" };
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Please enter a valid login email" };
    if (passwordRequired || password) {
        if (password.length < 8) return { error: "Password must be at least 8 characters" };
        if (Buffer.byteLength(password, "utf8") > 72) return { error: "Password must be 72 bytes or fewer" };
    }

    return { values: { employee_id: employeeId, full_name: fullName, department_id: departmentId, email, password } };
}

app.get("/teachers", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT t.id, t.employee_id, t.full_name, t.department_id, d.name AS department_name,
                   t.user_id, u.email,
                   (SELECT COUNT(*)::int FROM teacher_assignments ta WHERE ta.teacher_id = t.id) AS assignment_count
            FROM teachers t
            LEFT JOIN departments d ON d.id = t.department_id
            LEFT JOIN app_users u ON u.id = t.user_id
            ORDER BY t.employee_id`);
        res.json(result.rows);
    } catch (error) {
        console.error("Teacher fetch error:", error.message);
        res.status(500).json({ message: "Failed to fetch teachers" });
    }
});

function teacherConflictMessage(error) {
    if (error.code !== "23505") return null;
    if (error.constraint === "teachers_employee_id_key") return "This employee ID already exists";
    if (error.constraint === "app_users_email_key") return "This login email is already used by another account";
    if (error.constraint === "teachers_user_id_key") return "This teacher already has a login account";
    return "This teacher or login email already exists";
}

app.post("/teachers", async (req, res) => {
    const client = await pool.connect();
    try {
        const check = validateTeacher(req.body || {}, { passwordRequired: true });
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;
        const passwordHash = await bcrypt.hash(v.password, 12);

        await client.query("BEGIN");
        const user = await client.query(
            "INSERT INTO app_users (id, email, password_hash, role) VALUES (gen_random_uuid(), $1, $2, 'teacher') RETURNING id",
            [v.email, passwordHash]
        );
        const teacher = await client.query(
            `INSERT INTO teachers (user_id, department_id, employee_id, full_name)
             VALUES ($1, $2, $3, $4)
             RETURNING id, employee_id, full_name, department_id, user_id`,
            [user.rows[0].id, v.department_id, v.employee_id, v.full_name]
        );
        await client.query("COMMIT");

        res.status(201).json({
            message: "Teacher added successfully!",
            teacher: { ...teacher.rows[0], email: v.email }
        });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Teacher add error:", error.message);
        const conflict = teacherConflictMessage(error);
        if (conflict) return res.status(409).json({ message: conflict });
        if (error.code === "23503") return res.status(400).json({ message: "Selected department does not exist" });
        res.status(500).json({ message: "Failed to add teacher" });
    } finally {
        client.release();
    }
});

app.put("/teachers/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid teacher ID" });

        const existing = await pool.query("SELECT user_id FROM teachers WHERE id = $1", [id]);
        if (existing.rows.length === 0) return res.status(404).json({ message: "Teacher not found" });
        const hasAccount = existing.rows[0].user_id !== null;

        const check = validateTeacher(req.body || {}, { passwordRequired: !hasAccount });
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        await client.query("BEGIN");
        if (hasAccount) {
            const userUpdate = v.password
                ? await client.query(
                    "UPDATE app_users SET email = $1, password_hash = $2 WHERE id = $3 RETURNING id",
                    [v.email, await bcrypt.hash(v.password, 12), existing.rows[0].user_id])
                : await client.query(
                    "UPDATE app_users SET email = $1 WHERE id = $2 RETURNING id",
                    [v.email, existing.rows[0].user_id]);
            if (userUpdate.rows.length === 0) {
                await client.query("ROLLBACK");
                return res.status(404).json({ message: "Login account for this teacher was not found" });
            }
        }

        let userId = existing.rows[0].user_id;
        if (!hasAccount) {
            const user = await client.query(
                "INSERT INTO app_users (id, email, password_hash, role) VALUES (gen_random_uuid(), $1, $2, 'teacher') RETURNING id",
                [v.email, await bcrypt.hash(v.password, 12)]
            );
            userId = user.rows[0].id;
        }

        const teacher = await client.query(
            `UPDATE teachers SET employee_id = $1, full_name = $2, department_id = $3, user_id = $4
             WHERE id = $5
             RETURNING id, employee_id, full_name, department_id, user_id`,
            [v.employee_id, v.full_name, v.department_id, userId, id]
        );
        await client.query("COMMIT");

        res.json({ message: "Teacher updated successfully!", teacher: { ...teacher.rows[0], email: v.email } });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Teacher update error:", error.message);
        const conflict = teacherConflictMessage(error);
        if (conflict) return res.status(409).json({ message: conflict });
        res.status(500).json({ message: "Failed to update teacher" });
    } finally {
        client.release();
    }
});

app.delete("/teachers/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid teacher ID" });

        const existing = await pool.query("SELECT user_id FROM teachers WHERE id = $1", [id]);
        if (existing.rows.length === 0) return res.status(404).json({ message: "Teacher not found" });

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM teacher_assignments WHERE teacher_id = $1", params: [id], label: "teacher assignment" },
            { sql: "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE teacher_id = $1", params: [id], label: "attendance session" }
        ]);
        if (blockers.length) {
            return res.status(409).json({
                message: `Cannot delete this teacher because they are linked to ${blockers.join(", ")}. Remove the assignments first. Attendance history is kept.`
            });
        }

        await client.query("BEGIN");
        await client.query("DELETE FROM teachers WHERE id = $1", [id]);
        if (existing.rows[0].user_id) {
            await client.query("DELETE FROM app_users WHERE id = $1 AND role = 'teacher'", [existing.rows[0].user_id]);
        }
        await client.query("COMMIT");
        res.json({ message: "Teacher deleted successfully!" });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Teacher delete error:", error.message);
        if (error.code === "23503") return res.status(409).json({ message: "Cannot delete this teacher because other records still use them." });
        res.status(500).json({ message: "Failed to delete teacher" });
    } finally {
        client.release();
    }
});

// ==========================================
// PHASE 7: TEACHER ASSIGNMENTS (teacher_assignments)
// A teacher is assigned to a subject and a class (class = department + year + section).
// ==========================================
function validateAssignment(body) {
    const teacherId = parseId(body.teacher_id);
    const subjectId = parseId(body.subject_id);
    const classId = parseId(body.class_id);
    if (!teacherId) return { error: "Please select a teacher" };
    if (!subjectId) return { error: "Please select a subject" };
    if (!classId) return { error: "Please select a class" };
    return { values: { teacher_id: teacherId, subject_id: subjectId, class_id: classId } };
}

// Checks that all three records exist and that the subject belongs to the class's department
async function checkAssignmentRecords(client, v) {
    const subject = await client.query("SELECT department_id FROM subjects WHERE id = $1", [v.subject_id]);
    if (subject.rows.length === 0) return "Selected subject does not exist";

    const cls = await client.query("SELECT department_id FROM class_sections WHERE id = $1", [v.class_id]);
    if (cls.rows.length === 0) return "Selected class does not exist";

    const teacher = await client.query("SELECT id FROM teachers WHERE id = $1", [v.teacher_id]);
    if (teacher.rows.length === 0) return "Selected teacher does not exist";

    if (subject.rows[0].department_id !== cls.rows[0].department_id) {
        return "The subject and the class must belong to the same department";
    }
    return null;
}

app.get("/teacher-assignments", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT ta.id,
                   ta.teacher_id, t.full_name AS teacher_name, t.employee_id,
                   ta.subject_id, s.subject_code, s.subject_name,
                   ta.class_id, cs.year, cs.section,
                   cs.department_id, d.name AS department_name
            FROM teacher_assignments ta
            LEFT JOIN teachers t ON t.id = ta.teacher_id
            LEFT JOIN subjects s ON s.id = ta.subject_id
            LEFT JOIN class_sections cs ON cs.id = ta.class_id
            LEFT JOIN departments d ON d.id = cs.department_id
            ORDER BY t.full_name, s.subject_code, cs.year, cs.section`);
        res.json(result.rows);
    } catch (error) {
        console.error("Assignment fetch error:", error.message);
        res.status(500).json({ message: "Failed to fetch teacher assignments" });
    }
});

app.post("/teacher-assignments", async (req, res) => {
    const client = await pool.connect();
    try {
        const check = validateAssignment(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        const problem = await checkAssignmentRecords(client, v);
        if (problem) return res.status(400).json({ message: problem });

        const result = await client.query(
            "INSERT INTO teacher_assignments (teacher_id, subject_id, class_id) VALUES ($1, $2, $3) RETURNING *",
            [v.teacher_id, v.subject_id, v.class_id]
        );
        res.status(201).json({ message: "Assignment added successfully!", assignment: result.rows[0] });
    } catch (error) {
        console.error("Assignment add error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This teacher is already assigned to this subject and class" });
        res.status(500).json({ message: "Failed to add assignment" });
    } finally {
        client.release();
    }
});

app.put("/teacher-assignments/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid assignment ID" });

        const check = validateAssignment(req.body || {});
        if (check.error) return res.status(400).json({ message: check.error });
        const v = check.values;

        await client.query("BEGIN");
        const old = await client.query("SELECT * FROM teacher_assignments WHERE id = $1 FOR UPDATE", [id]);
        if (old.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Assignment not found" });
        }
        const o = old.rows[0];

        // Attendance history is recorded against teacher + subject + class; block changes that would orphan it
        const history = await client.query(
            "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3",
            [o.teacher_id, o.subject_id, o.class_id]
        );
        const changes = o.teacher_id !== v.teacher_id || o.subject_id !== v.subject_id || o.class_id !== v.class_id;
        if (changes && history.rows[0].n > 0) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: `Cannot change this assignment because ${history.rows[0].n} attendance session(s) were recorded under it. Create a new assignment instead; the history is kept.`
            });
        }

        const problem = await checkAssignmentRecords(client, v);
        if (problem) {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: problem });
        }

        const updated = await client.query(
            "UPDATE teacher_assignments SET teacher_id = $1, subject_id = $2, class_id = $3 WHERE id = $4 RETURNING *",
            [v.teacher_id, v.subject_id, v.class_id, id]
        );
        await client.query("COMMIT");
        res.json({ message: "Assignment updated successfully!", assignment: updated.rows[0] });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Assignment update error:", error.message);
        if (error.code === "23505") return res.status(409).json({ message: "This teacher is already assigned to this subject and class" });
        res.status(500).json({ message: "Failed to update assignment" });
    } finally {
        client.release();
    }
});

app.delete("/teacher-assignments/:id", async (req, res) => {
    try {
        const id = parseId(req.params.id);
        if (!id) return res.status(400).json({ message: "Invalid assignment ID" });

        const existing = await pool.query("SELECT * FROM teacher_assignments WHERE id = $1", [id]);
        if (existing.rows.length === 0) return res.status(404).json({ message: "Assignment not found" });
        const a = existing.rows[0];

        const blockers = await dependencyBlockers(pool, [
            { sql: "SELECT COUNT(*)::int AS n FROM attendance_sessions WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3",
              params: [a.teacher_id, a.subject_id, a.class_id], label: "attendance session" }
        ]);
        if (blockers.length) {
            return res.status(409).json({
                message: `Cannot remove this assignment because ${blockers.join(", ")} were recorded under it. Attendance history is kept.`
            });
        }

        await pool.query("DELETE FROM teacher_assignments WHERE id = $1", [id]);
        res.json({ message: "Assignment removed successfully!" });
    } catch (error) {
        console.error("Assignment delete error:", error.message);
        res.status(500).json({ message: "Failed to remove assignment" });
    }
});

// ==========================================
// PHASE 9: TEACHER ATTENDANCE
// A teacher may only use classes and subjects assigned to them.
// Every change to attendance is written to attendance_audit.
// ==========================================
const ATTENDANCE_STATUSES = ["present", "absent"];

function validateAttendanceDate(value) {
    const date = cleanText(value);
    if (!date) return { error: "Attendance date is required" };
    if (!isValidDateString(date)) return { error: "Attendance date must be a valid date" };
    if (date > todayAsString()) return { error: "Attendance cannot be marked for a future date" };
    return { value: date };
}

async function teacherOwnsAssignment(db, teacherId, classId, subjectId) {
    const result = await db.query(
        "SELECT 1 FROM teacher_assignments WHERE teacher_id = $1 AND class_id = $2 AND subject_id = $3",
        [teacherId, classId, subjectId]
    );
    return result.rows.length > 0;
}

// Students who belong to a class (department + year + section match)
async function classStudentIds(db, classId) {
    const result = await db.query(
        `SELECT s.id FROM students s
         JOIN class_sections cs ON cs.id = $1
         WHERE s.department_id = cs.department_id AND s.year = cs.year AND s.section = cs.section`,
        [classId]
    );
    return result.rows.map(row => String(row.id));
}

function validateRecordList(records) {
    if (!Array.isArray(records) || records.length === 0) {
        return { error: "Mark every student as Present or Absent before saving." };
    }
    const seen = new Set();
    for (const record of records) {
        const studentId = parseId(record && record.student_id);
        if (!studentId) return { error: "Invalid student in the attendance list" };
        if (seen.has(studentId)) return { error: "A student appears more than once in the attendance list" };
        seen.add(studentId);
        if (!ATTENDANCE_STATUSES.includes(record.status)) {
            return { error: "Each student must be marked Present or Absent" };
        }
    }
    return { values: records.map(record => ({ student_id: parseId(record.student_id), status: record.status })) };
}

app.get("/teacher/me", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT t.id, t.employee_id, t.full_name, d.name AS department_name
             FROM teachers t LEFT JOIN departments d ON d.id = t.department_id
             WHERE t.id = $1`, [req.user.teacherId]);
        res.json(result.rows[0]);
    } catch (error) {
        console.error("Teacher profile error:", error.message);
        res.status(500).json({ message: "Could not load your profile" });
    }
});

app.get("/teacher/assignments", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT ta.class_id, ta.subject_id, cs.year, cs.section,
                    cs.department_id, d.name AS department_name,
                    s.subject_code, s.subject_name
             FROM teacher_assignments ta
             JOIN class_sections cs ON cs.id = ta.class_id
             JOIN subjects s ON s.id = ta.subject_id
             LEFT JOIN departments d ON d.id = cs.department_id
             WHERE ta.teacher_id = $1
             ORDER BY d.name, cs.year, cs.section, s.subject_code`, [req.user.teacherId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Teacher assignments error:", error.message);
        res.status(500).json({ message: "Could not load your assignments" });
    }
});

// Students of one assigned class for one subject and date, plus any attendance already saved
app.get("/teacher/class-students", async (req, res) => {
    try {
        const classId = parseId(req.query.class_id);
        const subjectId = parseId(req.query.subject_id);
        const dateCheck = validateAttendanceDate(req.query.attendance_date);
        if (!classId || !subjectId) return res.status(400).json({ message: "Select a class and a subject" });
        if (dateCheck.error) return res.status(400).json({ message: dateCheck.error });

        if (!(await teacherOwnsAssignment(pool, req.user.teacherId, classId, subjectId))) {
            return res.status(403).json({ message: "You are not assigned to this class and subject." });
        }

        const students = await pool.query(
            `SELECT s.id, s.register_number, s.full_name
             FROM students s
             JOIN class_sections cs ON cs.id = $1
             WHERE s.department_id = cs.department_id AND s.year = cs.year AND s.section = cs.section
             ORDER BY s.register_number`, [classId]);

        const existing = await pool.query(
            `SELECT id, teacher_id FROM attendance_sessions
             WHERE class_id = $1 AND subject_id = $2 AND attendance_date = $3::date`,
            [classId, subjectId, dateCheck.value]);

        let statusByStudent = {};
        let session = null;
        if (existing.rows.length) {
            const records = await pool.query(
                "SELECT student_id, status FROM attendance_records WHERE session_id = $1", [existing.rows[0].id]);
            records.rows.forEach(row => { statusByStudent[String(row.student_id)] = row.status; });
            session = {
                id: existing.rows[0].id,
                can_edit: String(existing.rows[0].teacher_id) === String(req.user.teacherId),
                submitted_by_me: String(existing.rows[0].teacher_id) === String(req.user.teacherId)
            };
        }

        res.json({
            session,
            students: students.rows.map(student => ({
                id: student.id,
                register_number: student.register_number,
                full_name: student.full_name,
                status: statusByStudent[String(student.id)] || null
            }))
        });
    } catch (error) {
        console.error("Class students error:", error.message);
        res.status(500).json({ message: "Could not load the students" });
    }
});

// Saves a NEW attendance session: one session per class, subject and date, every student once
app.post("/teacher/attendance", async (req, res) => {
    const client = await pool.connect();
    try {
        const classId = parseId(req.body && req.body.class_id);
        const subjectId = parseId(req.body && req.body.subject_id);
        const dateCheck = validateAttendanceDate(req.body && req.body.attendance_date);
        if (!classId || !subjectId) return res.status(400).json({ message: "Select a class and a subject" });
        if (dateCheck.error) return res.status(400).json({ message: dateCheck.error });
        const list = validateRecordList(req.body && req.body.records);
        if (list.error) return res.status(400).json({ message: list.error });

        await client.query("BEGIN");

        if (!(await teacherOwnsAssignment(client, req.user.teacherId, classId, subjectId))) {
            await client.query("ROLLBACK");
            return res.status(403).json({ message: "You are not assigned to this class and subject." });
        }

        const duplicate = await client.query(
            "SELECT id FROM attendance_sessions WHERE class_id = $1 AND subject_id = $2 AND attendance_date = $3::date",
            [classId, subjectId, dateCheck.value]);
        if (duplicate.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "Attendance for this class, subject and date was already saved. Open it to edit."
            });
        }

        const enrolled = await classStudentIds(client, classId);
        const submitted = list.values.map(record => String(record.student_id));
        const sameStudents = enrolled.length === submitted.length && submitted.every(id => enrolled.includes(id));
        if (!sameStudents) {
            await client.query("ROLLBACK");
            return res.status(400).json({
                message: `The list must include every student in this class exactly once (${enrolled.length} students).`
            });
        }

        const session = await client.query(
            `INSERT INTO attendance_sessions (class_id, subject_id, teacher_id, attendance_date)
             VALUES ($1, $2, $3, $4::date) RETURNING id`,
            [classId, subjectId, req.user.teacherId, dateCheck.value]);
        const sessionId = session.rows[0].id;

        await client.query(
            `INSERT INTO attendance_records (session_id, student_id, status)
             SELECT $1, r.sid, r.st FROM unnest($2::bigint[], $3::text[]) AS r(sid, st)`,
            [sessionId, list.values.map(r => r.student_id), list.values.map(r => r.status)]);

        await client.query(
            `INSERT INTO attendance_audit (session_id, action, field_name, new_value, actor_user_id, actor_role)
             VALUES ($1, 'create', 'session', $2, $3, 'teacher')`,
            [sessionId, `${list.values.length} students`, req.user.id]);

        await client.query("COMMIT");
        res.status(201).json({ message: "Attendance saved successfully!", session_id: sessionId });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Attendance save error:", error.message);
        if (error.code === "23505") {
            return res.status(409).json({ message: "Attendance for this class, subject and date was already saved. Open it to edit." });
        }
        res.status(500).json({ message: "Attendance could not be saved. Nothing was changed." });
    } finally {
        client.release();
    }
});

// Edits statuses in an existing session. Only the teacher who submitted it can edit it.
app.put("/teacher/attendance/:sessionId", async (req, res) => {
    const client = await pool.connect();
    try {
        const sessionId = parseId(req.params.sessionId);
        if (!sessionId) return res.status(400).json({ message: "Invalid attendance session" });
        const list = validateRecordList(req.body && req.body.records);
        if (list.error) return res.status(400).json({ message: list.error });

        await client.query("BEGIN");
        const session = await client.query(
            "SELECT id, class_id, subject_id, teacher_id FROM attendance_sessions WHERE id = $1 FOR UPDATE", [sessionId]);
        if (session.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Attendance session not found" });
        }
        const s = session.rows[0];
        if (String(s.teacher_id) !== String(req.user.teacherId)) {
            await client.query("ROLLBACK");
            return res.status(403).json({ message: "You can only edit attendance that you submitted." });
        }
        if (!(await teacherOwnsAssignment(client, req.user.teacherId, s.class_id, s.subject_id))) {
            await client.query("ROLLBACK");
            return res.status(403).json({ message: "You are no longer assigned to this class and subject." });
        }

        const current = await client.query(
            "SELECT id, student_id, status FROM attendance_records WHERE session_id = $1", [sessionId]);
        const byStudent = new Map(current.rows.map(row => [String(row.student_id), row]));

        let changed = 0;
        for (const item of list.values) {
            const record = byStudent.get(String(item.student_id));
            if (!record) {
                await client.query("ROLLBACK");
                return res.status(400).json({ message: "A student in the list is not part of this attendance session." });
            }
            if (record.status === item.status) continue;

            await client.query("UPDATE attendance_records SET status = $1 WHERE id = $2", [item.status, record.id]);
            await client.query(
                `INSERT INTO attendance_audit (session_id, record_id, action, field_name, old_value, new_value, actor_user_id, actor_role)
                 VALUES ($1, $2, 'update', 'status', $3, $4, $5, 'teacher')`,
                [sessionId, record.id, record.status, item.status, req.user.id]);
            changed += 1;
        }

        await client.query("COMMIT");
        res.json({ message: changed ? `Attendance updated (${changed} change${changed === 1 ? "" : "s"}).` : "No changes were needed." });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Attendance edit error:", error.message);
        res.status(500).json({ message: "Attendance could not be updated. Nothing was changed." });
    } finally {
        client.release();
    }
});

// The teacher's own submitted sessions with present/absent totals
app.get("/teacher/sessions", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT s.id, to_char(s.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                    s.class_id, cs.year, cs.section, d.name AS department_name,
                    s.subject_id, sub.subject_code, sub.subject_name,
                    COUNT(r.id) FILTER (WHERE r.status = 'present')::int AS present,
                    COUNT(r.id) FILTER (WHERE r.status = 'absent')::int AS absent
             FROM attendance_sessions s
             JOIN class_sections cs ON cs.id = s.class_id
             JOIN subjects sub ON sub.id = s.subject_id
             LEFT JOIN departments d ON d.id = cs.department_id
             LEFT JOIN attendance_records r ON r.session_id = s.id
             WHERE s.teacher_id = $1
             GROUP BY s.id, cs.year, cs.section, d.name, sub.subject_code, sub.subject_name
             ORDER BY s.attendance_date DESC, s.id DESC`, [req.user.teacherId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Teacher sessions error:", error.message);
        res.status(500).json({ message: "Could not load attendance history" });
    }
});

// One session: records and its change history (only for the teacher who submitted it)
app.get("/teacher/sessions/:id", async (req, res) => {
    try {
        const sessionId = parseId(req.params.id);
        if (!sessionId) return res.status(400).json({ message: "Invalid attendance session" });

        const session = await pool.query(
            `SELECT s.id, to_char(s.attendance_date, 'YYYY-MM-DD') AS attendance_date, s.teacher_id,
                    cs.year, cs.section, d.name AS department_name, sub.subject_code, sub.subject_name
             FROM attendance_sessions s
             JOIN class_sections cs ON cs.id = s.class_id
             JOIN subjects sub ON sub.id = s.subject_id
             LEFT JOIN departments d ON d.id = cs.department_id
             WHERE s.id = $1 AND s.teacher_id = $2`, [sessionId, req.user.teacherId]);
        if (session.rows.length === 0) return res.status(404).json({ message: "Attendance session not found" });

        const records = await pool.query(
            `SELECT r.id, st.register_number, st.full_name, r.status
             FROM attendance_records r JOIN students st ON st.id = r.student_id
             WHERE r.session_id = $1 ORDER BY st.register_number`, [sessionId]);

        const history = await pool.query(
            `SELECT a.action, a.field_name, a.old_value, a.new_value, a.actor_role,
                    to_char(a.changed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS changed_at,
                    st.register_number
             FROM attendance_audit a
             LEFT JOIN attendance_records r ON r.id = a.record_id
             LEFT JOIN students st ON st.id = r.student_id
             WHERE a.session_id = $1 ORDER BY a.changed_at, a.id`, [sessionId]);

        res.json({
            session: { ...session.rows[0], can_edit: true },
            records: records.rows,
            history: history.rows
        });
    } catch (error) {
        console.error("Teacher session detail error:", error.message);
        res.status(500).json({ message: "Could not load this attendance session" });
    }
});

// ==========================================
// PHASE 10: STUDENT ATTENDANCE DASHBOARD
// Whole-number arithmetic is used so a percentage exactly at 60% is never misjudged.
// ==========================================
const MIN_ATTENDANCE_PERCENT = 60;
const GOOD_ATTENDANCE_PERCENT = 80;

// below_minimum (< 60%), minimum (60% to 80%), good (> 80%), or no_data
function attendanceBand(present, total) {
    if (total === 0) return "no_data";
    if (100 * present < MIN_ATTENDANCE_PERCENT * total) return "below_minimum";
    if (100 * present > GOOD_ATTENDANCE_PERCENT * total) return "good";
    return "minimum";
}

// Smallest x >= 0 such that (present + x) / (total + x) >= 60%, when every new session is attended
function sessionsNeededToReachMinimum(present, total) {
    const deficit = MIN_ATTENDANCE_PERCENT * total - 100 * present;
    if (total === 0 || deficit <= 0) return 0;
    const step = 100 - MIN_ATTENDANCE_PERCENT;
    return Math.floor((deficit + step - 1) / step);
}

// Largest m >= 0 such that present / (total + m) >= 60%: future sessions that can be missed
function sessionsCanMiss(present, total) {
    const surplus = 100 * present - MIN_ATTENDANCE_PERCENT * total;
    if (total === 0 || surplus < 0) return 0;
    return Math.floor(surplus / MIN_ATTENDANCE_PERCENT);
}

function summarise(rows) {
    const total = rows.length;
    const present = rows.filter(row => row.status === "present").length;
    const absent = rows.filter(row => row.status === "absent").length;
    return {
        total,
        present,
        absent,
        percentage: total ? Math.round((present * 1000) / total) / 10 : null,
        band: attendanceBand(present, total),
        sessions_needed: sessionsNeededToReachMinimum(present, total),
        sessions_can_miss: sessionsCanMiss(present, total)
    };
}

function shiftMonth(yyyyMm, delta) {
    const [year, month] = yyyyMm.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1 + delta, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

app.get("/student/dashboard", async (req, res) => {
    try {
        const profile = await pool.query(
            `SELECT st.register_number, st.full_name, st.academic_year, st.year, st.section,
                    d.name AS department_name
             FROM students st LEFT JOIN departments d ON d.id = st.department_id
             WHERE st.id = $1`, [req.user.id]);
        if (profile.rows.length === 0) return res.status(404).json({ message: "Student record not found" });

        const records = await pool.query(
            `SELECT r.status, to_char(s.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                    sub.subject_code, sub.subject_name
             FROM attendance_records r
             JOIN attendance_sessions s ON s.id = r.session_id
             JOIN subjects sub ON sub.id = s.subject_id
             WHERE r.student_id = $1
             ORDER BY s.attendance_date DESC, sub.subject_code`, [req.user.id]);
        const rows = records.rows;

        const overall = summarise(rows);

        const bySubject = new Map();
        rows.forEach(row => {
            const key = row.subject_code;
            if (!bySubject.has(key)) bySubject.set(key, { subject_code: row.subject_code, subject_name: row.subject_name, rows: [] });
            bySubject.get(key).rows.push(row);
        });
        const subjects = [...bySubject.values()].map(item => ({
            subject_code: item.subject_code, subject_name: item.subject_name, ...summarise(item.rows)
        }));

        const byMonth = new Map();
        rows.forEach(row => {
            const key = row.attendance_date.slice(0, 7);
            if (!byMonth.has(key)) byMonth.set(key, []);
            byMonth.get(key).push(row);
        });
        const thisMonth = todayAsString().slice(0, 7);
        const lastMonth = shiftMonth(thisMonth, -1);
        const monthSummary = key => (byMonth.has(key) ? { month: key, ...summarise(byMonth.get(key)) } : { month: key, ...summarise([]) });

        // Academic year: only sessions inside the configured academic-year dates
        const student = profile.rows[0];
        let academicYear = { name: student.academic_year, configured: false, message: "This student has no academic year set." };
        if (student.academic_year) {
            const ay = await pool.query(
                `SELECT to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
                 FROM academic_years WHERE name = $1`, [student.academic_year]);
            if (ay.rows[0] && ay.rows[0].start_date && ay.rows[0].end_date) {
                const inYear = rows.filter(row => row.attendance_date >= ay.rows[0].start_date && row.attendance_date <= ay.rows[0].end_date);
                academicYear = {
                    name: student.academic_year, configured: true,
                    start_date: ay.rows[0].start_date, end_date: ay.rows[0].end_date,
                    ...summarise(inYear)
                };
            } else {
                academicYear = { name: student.academic_year, configured: false, message: "The administrator has not set the dates for this academic year yet." };
            }
        }

        res.json({
            student: {
                register_number: student.register_number, full_name: student.full_name,
                department_name: student.department_name, academic_year: student.academic_year,
                year: student.year, section: student.section
            },
            overall,
            subjects,
            months: { current: monthSummary(thisMonth), previous: monthSummary(lastMonth) },
            academic_year: academicYear,
            daily: rows.map(row => ({ attendance_date: row.attendance_date, subject_code: row.subject_code, subject_name: row.subject_name, status: row.status })),
            thresholds: { minimum: MIN_ATTENDANCE_PERCENT, good: GOOD_ATTENDANCE_PERCENT }
        });
    } catch (error) {
        console.error("Student dashboard error:", error.message);
        res.status(500).json({ message: "Could not load your attendance. Please try again." });
    }
});

// ==========================================
// PHASE 11: ADMIN ATTENDANCE MANAGEMENT
// Administrators only. Every correction is written to attendance_audit with the reason.
// ==========================================
const ADMIN_RECORD_LIMIT = 500;

function escapeLikePattern(text) {
    return text.replace(/[\\%_]/g, character => "\\" + character);
}

// Builds the WHERE clause from the filter fields. Every value is a bound parameter.
function adminAttendanceFilters(query) {
    const conditions = [];
    const params = [];
    const add = (sql, value) => {
        params.push(value);
        conditions.push(sql.replace("?", `$${params.length}`));
    };

    if (query.department_id) {
        const id = parseId(query.department_id);
        if (!id) return { error: "Invalid department" };
        add("cs.department_id = ?", id);
    }
    if (query.class_id) {
        const id = parseId(query.class_id);
        if (!id) return { error: "Invalid class" };
        add("cs.id = ?", id);
    }
    if (query.year) {
        const year = Number(query.year);
        if (!Number.isInteger(year) || year < 1 || year > 6) return { error: "Year must be between 1 and 6" };
        add("cs.year = ?", year);
    }
    if (query.section) {
        const section = cleanText(query.section).toUpperCase();
        if (!/^[A-Z0-9]{1,5}$/.test(section)) return { error: "Section must be 1 to 5 letters or numbers" };
        add("cs.section = ?", section);
    }
    if (query.subject_id) {
        const id = parseId(query.subject_id);
        if (!id) return { error: "Invalid subject" };
        add("sess.subject_id = ?", id);
    }
    if (query.teacher_id) {
        const id = parseId(query.teacher_id);
        if (!id) return { error: "Invalid teacher" };
        add("sess.teacher_id = ?", id);
    }
    if (query.date_from) {
        if (!isValidDateString(cleanText(query.date_from))) return { error: "Start date must be a valid date" };
        add("sess.attendance_date >= ?::date", cleanText(query.date_from));
    }
    if (query.date_to) {
        if (!isValidDateString(cleanText(query.date_to))) return { error: "End date must be a valid date" };
        add("sess.attendance_date <= ?::date", cleanText(query.date_to));
    }
    if (query.date_from && query.date_to && cleanText(query.date_from) > cleanText(query.date_to)) {
        return { error: "The start date must be before the end date" };
    }
    if (query.status) {
        if (!ATTENDANCE_STATUSES.includes(query.status)) return { error: "Status must be present or absent" };
        add("ar.status = ?", query.status);
    }
    const search = cleanText(query.q).slice(0, 60);
    if (search) {
        params.push(`%${escapeLikePattern(search)}%`);
        const pattern = `$${params.length}`;
        conditions.push(`(st.full_name ILIKE ${pattern} ESCAPE '\\' OR st.register_number ILIKE ${pattern} ESCAPE '\\')`);
    }

    return { where: conditions.length ? "WHERE " + conditions.join(" AND ") : "", params };
}

const ATTENDANCE_FROM = `
    FROM attendance_records ar
    JOIN attendance_sessions sess ON sess.id = ar.session_id
    JOIN class_sections cs ON cs.id = sess.class_id
    JOIN subjects sub ON sub.id = sess.subject_id
    JOIN students st ON st.id = ar.student_id
    LEFT JOIN departments d ON d.id = cs.department_id
    LEFT JOIN teachers t ON t.id = sess.teacher_id`;

const TOTALS_SELECT = `
    COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
    COUNT(*) FILTER (WHERE ar.status = 'absent')::int AS absent,
    COUNT(*)::int AS total`;

function withPercentage(row) {
    return { ...row, percentage: row.total ? Math.round((row.present * 1000) / row.total) / 10 : null };
}

// Totals for the current filters (not limited, so the figures are exact)
app.get("/admin/attendance/summary", async (req, res) => {
    try {
        const filters = adminAttendanceFilters(req.query);
        if (filters.error) return res.status(400).json({ message: filters.error });
        const result = await pool.query(
            `SELECT ${TOTALS_SELECT} ${ATTENDANCE_FROM} ${filters.where}`, filters.params);
        res.json(withPercentage(result.rows[0]));
    } catch (error) {
        console.error("Admin attendance summary error:", error.message);
        res.status(500).json({ message: "Could not load the attendance totals" });
    }
});

// Individual records (newest first), limited for speed
app.get("/admin/attendance/records", async (req, res) => {
    try {
        const filters = adminAttendanceFilters(req.query);
        if (filters.error) return res.status(400).json({ message: filters.error });
        const result = await pool.query(
            `SELECT ar.id AS record_id, sess.id AS session_id,
                    to_char(sess.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                    cs.year, cs.section, d.name AS department_name,
                    sub.subject_code, sub.subject_name, t.full_name AS teacher_name,
                    st.id AS student_id, st.register_number, st.full_name AS student_name, ar.status
             ${ATTENDANCE_FROM} ${filters.where}
             ORDER BY sess.attendance_date DESC, st.register_number
             LIMIT ${ADMIN_RECORD_LIMIT + 1}`, filters.params);
        const truncated = result.rows.length > ADMIN_RECORD_LIMIT;
        res.json({ records: result.rows.slice(0, ADMIN_RECORD_LIMIT), truncated, limit: ADMIN_RECORD_LIMIT });
    } catch (error) {
        console.error("Admin attendance records error:", error.message);
        res.status(500).json({ message: "Could not load the attendance records" });
    }
});

// Student-wise totals for the current filters
app.get("/admin/attendance/students", async (req, res) => {
    try {
        const filters = adminAttendanceFilters(req.query);
        if (filters.error) return res.status(400).json({ message: filters.error });
        const result = await pool.query(
            `SELECT st.id AS student_id, st.register_number, st.full_name, d.name AS department_name,
                    cs.year, cs.section, ${TOTALS_SELECT}
             ${ATTENDANCE_FROM} ${filters.where}
             GROUP BY st.id, st.register_number, st.full_name, d.name, cs.year, cs.section
             ORDER BY st.register_number`, filters.params);
        res.json(result.rows.map(withPercentage));
    } catch (error) {
        console.error("Admin student attendance error:", error.message);
        res.status(500).json({ message: "Could not load the student-wise attendance" });
    }
});

// Sessions (one row per class, subject and date) with present and absent totals
app.get("/admin/attendance/sessions", async (req, res) => {
    try {
        const filters = adminAttendanceFilters(req.query);
        if (filters.error) return res.status(400).json({ message: filters.error });
        const result = await pool.query(
            `SELECT sess.id, to_char(sess.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                    cs.year, cs.section, d.name AS department_name,
                    sub.subject_code, sub.subject_name, t.full_name AS teacher_name, ${TOTALS_SELECT}
             ${ATTENDANCE_FROM} ${filters.where}
             GROUP BY sess.id, sess.attendance_date, cs.year, cs.section, d.name, sub.subject_code, sub.subject_name, t.full_name
             ORDER BY sess.attendance_date DESC, sess.id DESC
             LIMIT ${ADMIN_RECORD_LIMIT}`, filters.params);
        res.json(result.rows.map(withPercentage));
    } catch (error) {
        console.error("Admin sessions error:", error.message);
        res.status(500).json({ message: "Could not load the attendance sessions" });
    }
});

// One session: its records, and the full change history (who changed what, when, and why)
app.get("/admin/attendance/sessions/:id", async (req, res) => {
    try {
        const sessionId = parseId(req.params.id);
        if (!sessionId) return res.status(400).json({ message: "Invalid attendance session" });

        const header = await pool.query(
            `SELECT sess.id, to_char(sess.attendance_date, 'YYYY-MM-DD') AS attendance_date,
                    cs.year, cs.section, d.name AS department_name,
                    sub.subject_code, sub.subject_name, t.full_name AS teacher_name
             FROM attendance_sessions sess
             JOIN class_sections cs ON cs.id = sess.class_id
             JOIN subjects sub ON sub.id = sess.subject_id
             LEFT JOIN departments d ON d.id = cs.department_id
             LEFT JOIN teachers t ON t.id = sess.teacher_id
             WHERE sess.id = $1`, [sessionId]);
        if (header.rows.length === 0) return res.status(404).json({ message: "Attendance session not found" });

        const records = await pool.query(
            `SELECT ar.id AS record_id, st.register_number, st.full_name, ar.status
             FROM attendance_records ar JOIN students st ON st.id = ar.student_id
             WHERE ar.session_id = $1 ORDER BY st.register_number`, [sessionId]);

        const history = await pool.query(
            `SELECT a.record_id, a.action, a.field_name, a.old_value, a.new_value, a.reason, a.actor_role,
                    to_char(a.changed_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') AS changed_at,
                    st.register_number, st.full_name
             FROM attendance_audit a
             LEFT JOIN attendance_records ar ON ar.id = a.record_id
             LEFT JOIN students st ON st.id = ar.student_id
             WHERE a.session_id = $1 ORDER BY a.changed_at, a.id`, [sessionId]);

        res.json({ session: header.rows[0], records: records.rows, history: history.rows });
    } catch (error) {
        console.error("Admin session detail error:", error.message);
        res.status(500).json({ message: "Could not load this attendance session" });
    }
});

// Corrects one record. A reason is required. The change and reason are written to the audit log.
app.put("/admin/attendance/records/:id", async (req, res) => {
    const client = await pool.connect();
    try {
        const recordId = parseId(req.params.id);
        if (!recordId) return res.status(400).json({ message: "Invalid attendance record" });
        const status = req.body && req.body.status;
        const reason = cleanText(req.body && req.body.reason);

        if (!ATTENDANCE_STATUSES.includes(status)) {
            return res.status(400).json({ message: "Status must be present or absent" });
        }
        if (reason.length < 5) {
            return res.status(400).json({ message: "Please give a reason for the correction (at least 5 characters)" });
        }
        if (reason.length > 200) {
            return res.status(400).json({ message: "The reason must be 200 characters or fewer" });
        }

        await client.query("BEGIN");
        const current = await client.query(
            "SELECT id, session_id, status FROM attendance_records WHERE id = $1 FOR UPDATE", [recordId]);
        if (current.rows.length === 0) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Attendance record not found" });
        }
        const record = current.rows[0];
        if (record.status === status) {
            await client.query("ROLLBACK");
            return res.json({ message: "No change: the record already has this status." });
        }

        await client.query("UPDATE attendance_records SET status = $1 WHERE id = $2", [status, recordId]);
        await client.query(
            `INSERT INTO attendance_audit (session_id, record_id, action, field_name, old_value, new_value, reason, actor_user_id, actor_role)
             VALUES ($1, $2, 'update', 'status', $3, $4, $5, $6, 'admin')`,
            [record.session_id, recordId, record.status, status, reason, req.user.id]);
        await client.query("COMMIT");

        res.json({ message: `Correction saved: ${record.status} changed to ${status}.` });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Admin correction error:", error.message);
        res.status(500).json({ message: "The correction could not be saved. Nothing was changed." });
    } finally {
        client.release();
    }
});

// ==========================================
// PHASE 12: ADMIN DASHBOARD, ANALYTICS AND REPORTS (administrators only)
// Every report is built by ONE function, so the screen, PDF and Excel always agree.
// ==========================================
const REPORT_TYPES = ["student", "class", "subject", "monthly", "academic-year"];
const REPORT_TITLES = {
    student: "Student-wise attendance",
    class: "Class-wise attendance",
    subject: "Subject-wise attendance",
    monthly: "Monthly attendance",
    "academic-year": "Academic-year attendance"
};

// Students whose attendance is below the 60% minimum (whole-number comparison)
const BELOW_MINIMUM_HAVING = `100 * COUNT(*) FILTER (WHERE ar.status = 'present') < ${MIN_ATTENDANCE_PERCENT} * COUNT(*)`;

function plainPercent(present, total) {
    return total ? Math.round((present * 1000) / total) / 10 : null;
}

// Human-readable description of the filters, with names instead of numbers
async function describeAttendanceFilters(query) {
    const lines = [];
    const lookup = async (sql, id) => { const r = await pool.query(sql, [id]); return r.rows[0] ? r.rows[0].label : `#${id}`; };
    if (query.department_id) lines.push("Department: " + await lookup("SELECT name AS label FROM departments WHERE id = $1", parseId(query.department_id)));
    if (query.class_id) lines.push("Class: " + await lookup(
        "SELECT d.name || ' Year ' || cs.year || ' Section ' || cs.section AS label FROM class_sections cs LEFT JOIN departments d ON d.id = cs.department_id WHERE cs.id = $1",
        parseId(query.class_id)));
    if (query.year) lines.push("Year of study: " + query.year);
    if (query.section) lines.push("Section: " + cleanText(query.section).toUpperCase());
    if (query.subject_id) lines.push("Subject: " + await lookup("SELECT subject_code || ' ' || subject_name AS label FROM subjects WHERE id = $1", parseId(query.subject_id)));
    if (query.teacher_id) lines.push("Teacher: " + await lookup("SELECT full_name AS label FROM teachers WHERE id = $1", parseId(query.teacher_id)));
    if (query.date_from || query.date_to) lines.push(`Dates: ${query.date_from || "start"} to ${query.date_to || "today"}`);
    if (query.status) lines.push("Status shown: " + query.status);
    if (query.q) lines.push("Search: " + cleanText(query.q).slice(0, 60));
    return lines.length ? lines : ["Filters: all records"];
}

// Builds one report. Returns { title, columns, rows, totals, filters, note } or throws { status, message }.
async function buildAttendanceReport(type, query) {
    if (!REPORT_TYPES.includes(type)) throw { status: 404, message: "Unknown report" };

    const reportQuery = { ...query };
    let title = REPORT_TITLES[type];
    let note = null;

    if (type === "academic-year") {
        const name = cleanText(query.academic_year);
        if (!name) throw { status: 400, message: "Choose an academic year for this report" };
        const ay = await pool.query(
            `SELECT name, to_char(start_date, 'YYYY-MM-DD') AS start_date, to_char(end_date, 'YYYY-MM-DD') AS end_date
             FROM academic_years WHERE name = $1`, [name]);
        if (ay.rows.length === 0) throw { status: 404, message: "Academic year not found" };
        if (!ay.rows[0].start_date || !ay.rows[0].end_date) {
            throw { status: 400, message: `The dates for ${name} have not been set. Set them on the Academic Years page first.` };
        }
        reportQuery.date_from = ay.rows[0].start_date;
        reportQuery.date_to = ay.rows[0].end_date;
        title = `Academic year ${name} (${ay.rows[0].start_date} to ${ay.rows[0].end_date})`;
    }

    const filters = adminAttendanceFilters(reportQuery);
    if (filters.error) throw { status: 400, message: filters.error };
    const where = filters.where;
    const params = filters.params;
    let columns, rows;

    if (type === "student" || type === "academic-year") {
        const below = query.below_minimum === "1";
        const result = await pool.query(
            `SELECT st.register_number, st.full_name, d.name AS department_name, cs.year, cs.section,
                    COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
                    COUNT(*) FILTER (WHERE ar.status = 'absent')::int AS absent,
                    COUNT(*)::int AS total
             ${ATTENDANCE_FROM} ${where}
             GROUP BY st.id, st.register_number, st.full_name, d.name, cs.year, cs.section
             ${below ? "HAVING " + BELOW_MINIMUM_HAVING : ""}
             ORDER BY st.register_number`, params);
        rows = result.rows.map(row => ({
            register_number: row.register_number, student: row.full_name,
            department: row.department_name || "", year: row.year, section: row.section,
            present: row.present, absent: row.absent, total: row.total,
            percentage: plainPercent(row.present, row.total),
            status: { below_minimum: "Below 60%", minimum: "60% to 80%", good: "Above 80%", no_data: "No data" }[attendanceBand(row.present, row.total)]
        }));
        columns = [
            { key: "register_number", label: "Register number" }, { key: "student", label: "Student" },
            { key: "department", label: "Department" }, { key: "year", label: "Year" }, { key: "section", label: "Section" },
            { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "total", label: "Total" },
            { key: "percentage", label: "Attendance %" }, { key: "status", label: "Status" }
        ];
        note = "Only students with attendance records in the selected filters are listed.";
    } else if (type === "class") {
        const result = await pool.query(
            `SELECT d.name AS department_name, cs.year, cs.section,
                    COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
                    COUNT(*) FILTER (WHERE ar.status = 'absent')::int AS absent,
                    COUNT(*)::int AS total
             ${ATTENDANCE_FROM} ${where}
             GROUP BY d.name, cs.id, cs.year, cs.section
             ORDER BY d.name, cs.year, cs.section`, params);
        rows = result.rows.map(row => ({
            department: row.department_name || "", year: row.year, section: row.section,
            present: row.present, absent: row.absent, total: row.total,
            percentage: plainPercent(row.present, row.total)
        }));
        columns = [
            { key: "department", label: "Department" }, { key: "year", label: "Year" }, { key: "section", label: "Section" },
            { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "total", label: "Total" },
            { key: "percentage", label: "Attendance %" }
        ];
    } else if (type === "subject") {
        const result = await pool.query(
            `SELECT sub.subject_code, sub.subject_name, d.name AS department_name,
                    COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
                    COUNT(*) FILTER (WHERE ar.status = 'absent')::int AS absent,
                    COUNT(*)::int AS total
             ${ATTENDANCE_FROM} ${where}
             GROUP BY sub.id, sub.subject_code, sub.subject_name, d.name
             ORDER BY sub.subject_code`, params);
        rows = result.rows.map(row => ({
            subject_code: row.subject_code, subject: row.subject_name, department: row.department_name || "",
            present: row.present, absent: row.absent, total: row.total,
            percentage: plainPercent(row.present, row.total)
        }));
        columns = [
            { key: "subject_code", label: "Code" }, { key: "subject", label: "Subject" }, { key: "department", label: "Department" },
            { key: "present", label: "Present" }, { key: "absent", label: "Absent" }, { key: "total", label: "Total" },
            { key: "percentage", label: "Attendance %" }
        ];
    } else { // monthly
        const result = await pool.query(
            `SELECT to_char(sess.attendance_date, 'YYYY-MM') AS month,
                    COUNT(*) FILTER (WHERE ar.status = 'present')::int AS present,
                    COUNT(*) FILTER (WHERE ar.status = 'absent')::int AS absent,
                    COUNT(*)::int AS total
             ${ATTENDANCE_FROM} ${where}
             GROUP BY to_char(sess.attendance_date, 'YYYY-MM')
             ORDER BY month`, params);
        rows = result.rows.map(row => ({
            month: row.month, present: row.present, absent: row.absent, total: row.total,
            percentage: plainPercent(row.present, row.total)
        }));
        columns = [
            { key: "month", label: "Month" }, { key: "present", label: "Present" }, { key: "absent", label: "Absent" },
            { key: "total", label: "Total" }, { key: "percentage", label: "Attendance %" }
        ];
    }

    // Totals: when the "below 60%" option is on, the totals cover only the students listed.
    // Otherwise they come straight from the filters, and are checked against the rows.
    let totals;
    if (type === "student" && query.below_minimum === "1") {
        const present = rows.reduce((sum, row) => sum + row.present, 0);
        const absent = rows.reduce((sum, row) => sum + row.absent, 0);
        totals = { present, absent, total: present + absent, percentage: plainPercent(present, present + absent) };
        note = "Only students below the 60% minimum are listed. The totals cover those students only.";
    } else {
        const totalsResult = await pool.query(`SELECT ${TOTALS_SELECT} ${ATTENDANCE_FROM} ${where}`, params);
        const t = totalsResult.rows[0];
        totals = { present: t.present, absent: t.absent, total: t.total, percentage: plainPercent(t.present, t.total) };
        const rowSum = rows.reduce((sum, row) => sum + row.total, 0);
        if (rowSum !== t.total) throw { status: 500, message: "Report totals did not match the rows. Nothing was exported." };
    }

    return { type, title, columns, rows, totals, filters: await describeAttendanceFilters(query), note };
}

// ----- Dashboard -----
app.get("/admin/dashboard/overview", async (req, res) => {
    try {
        const counts = await pool.query(`
            SELECT (SELECT COUNT(*) FROM students)::int AS students,
                   (SELECT COUNT(*) FROM teachers)::int AS teachers,
                   (SELECT COUNT(*) FROM departments)::int AS departments,
                   (SELECT COUNT(*) FROM subjects)::int AS subjects,
                   (SELECT COUNT(*) FROM class_sections)::int AS classes`);
        const overall = await pool.query(`SELECT ${TOTALS_SELECT} ${ATTENDANCE_FROM}`);
        const low = await pool.query(`
            SELECT COUNT(*)::int AS below, (SELECT COUNT(*) FROM students)::int AS total_students FROM (
              SELECT st.id FROM students st JOIN attendance_records ar ON ar.student_id = st.id
              GROUP BY st.id HAVING 100 * COUNT(ar.id) FILTER (WHERE ar.status = 'present') < ${MIN_ATTENDANCE_PERCENT} * COUNT(ar.id)
            ) x`);
        const departments = await pool.query(`
            SELECT d.id, d.name,
                   (SELECT COUNT(*) FROM students s WHERE s.department_id = d.id)::int AS students,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'present')::int AS present,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'absent')::int AS absent,
                   COUNT(ar.id)::int AS total
            FROM departments d
            LEFT JOIN class_sections cs ON cs.department_id = d.id
            LEFT JOIN attendance_sessions sess ON sess.class_id = cs.id
            LEFT JOIN attendance_records ar ON ar.session_id = sess.id
            GROUP BY d.id, d.name ORDER BY d.name`);
        const classes = await pool.query(`
            SELECT cs.id, d.name AS department_name, cs.year, cs.section,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'present')::int AS present,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'absent')::int AS absent,
                   COUNT(ar.id)::int AS total
            FROM class_sections cs
            LEFT JOIN departments d ON d.id = cs.department_id
            LEFT JOIN attendance_sessions sess ON sess.class_id = cs.id
            LEFT JOIN attendance_records ar ON ar.session_id = sess.id
            GROUP BY cs.id, d.name, cs.year, cs.section
            ORDER BY d.name, cs.year, cs.section`);

        const o = overall.rows[0];
        res.json({
            counts: counts.rows[0],
            overall: { present: o.present, absent: o.absent, total: o.total, percentage: plainPercent(o.present, o.total) },
            low_attendance_students: low.rows[0].below,
            departments: departments.rows.map(r => ({ ...r, percentage: plainPercent(r.present, r.total) })),
            classes: classes.rows.map(r => ({ ...r, percentage: plainPercent(r.present, r.total) })),
            minimum_percent: MIN_ATTENDANCE_PERCENT
        });
    } catch (error) {
        console.error("Admin overview error:", error.message);
        res.status(500).json({ message: "Could not load the dashboard" });
    }
});

// ----- Analytics (filters from the Attendance page apply) -----
app.get("/admin/dashboard/analytics", async (req, res) => {
    try {
        const filters = adminAttendanceFilters(req.query);
        if (filters.error) return res.status(400).json({ message: filters.error });
        const { where, params } = filters;

        const monthly = await pool.query(`
            SELECT to_char(sess.attendance_date, 'YYYY-MM') AS month, ${TOTALS_SELECT}
            ${ATTENDANCE_FROM} ${where} GROUP BY 1 ORDER BY 1`, params);
        const subjects = await pool.query(`
            SELECT sub.id, sub.subject_code, sub.subject_name, ${TOTALS_SELECT}
            ${ATTENDANCE_FROM} ${where} GROUP BY sub.id, sub.subject_code, sub.subject_name ORDER BY sub.subject_code`, params);
        const departments = await pool.query(`
            SELECT d.id, d.name, ${TOTALS_SELECT}
            ${ATTENDANCE_FROM} ${where} GROUP BY d.id, d.name ORDER BY d.name`, params);
        const belowList = await pool.query(`
            SELECT st.id, st.register_number, st.full_name, d.name AS department_name, cs.year, cs.section, ${TOTALS_SELECT}
            ${ATTENDANCE_FROM} ${where}
            GROUP BY st.id, st.register_number, st.full_name, d.name, cs.year, cs.section
            HAVING ${BELOW_MINIMUM_HAVING}
            ORDER BY st.register_number LIMIT 200`, params);
        const totals = await pool.query(`SELECT ${TOTALS_SELECT} ${ATTENDANCE_FROM} ${where}`, params);

        const withPct = rows => rows.map(withPercentage);
        res.json({
            totals: withPercentage(totals.rows[0]),
            monthly: withPct(monthly.rows),
            subjects: withPct(subjects.rows),
            departments: withPct(departments.rows),
            below_minimum: withPct(belowList.rows),
            minimum_percent: MIN_ATTENDANCE_PERCENT
        });
    } catch (error) {
        console.error("Admin analytics error:", error.message);
        res.status(500).json({ message: "Could not load the analytics" });
    }
});

// Academic years: totals between each year's configured dates (years without dates are shown as not set)
app.get("/admin/dashboard/academic-years", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT ay.name, to_char(ay.start_date, 'YYYY-MM-DD') AS start_date, to_char(ay.end_date, 'YYYY-MM-DD') AS end_date,
                   ay.is_current,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'present')::int AS present,
                   COUNT(ar.id) FILTER (WHERE ar.status = 'absent')::int AS absent,
                   COUNT(ar.id)::int AS total
            FROM academic_years ay
            LEFT JOIN attendance_sessions sess ON ay.start_date IS NOT NULL AND ay.end_date IS NOT NULL
                 AND sess.attendance_date BETWEEN ay.start_date AND ay.end_date
            LEFT JOIN attendance_records ar ON ar.session_id = sess.id
            GROUP BY ay.id, ay.name, ay.start_date, ay.end_date, ay.is_current
            ORDER BY ay.start_date DESC NULLS LAST, ay.name`);
        res.json(result.rows.map(withPercentage));
    } catch (error) {
        console.error("Admin academic-year stats error:", error.message);
        res.status(500).json({ message: "Could not load the academic-year statistics" });
    }
});

// ----- Reports on screen (JSON) -----
app.get("/admin/reports/:type", async (req, res) => {
    try {
        res.json(await buildAttendanceReport(req.params.type, req.query));
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error("Report error:", error.message);
        res.status(500).json({ message: "The report could not be created" });
    }
});

// ----- PDF export -----
app.get("/admin/reports/:type/pdf", async (req, res) => {
    try {
        const report = await buildAttendanceReport(req.params.type, req.query);
        const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 36, bufferPages: true });
        const chunks = [];
        doc.on("data", chunk => chunks.push(chunk));
        doc.on("end", () => {
            const buffer = Buffer.concat(chunks);
            res.set({
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="attendance-${report.type}-${todayAsString()}.pdf"`,
                "Content-Length": buffer.length
            });
            res.send(buffer);
        });

        const pageWidth = doc.page.width - 72;
        const colWidth = pageWidth / report.columns.length;
        const bottom = doc.page.height - 60;
        let y = 40;

        doc.font("Helvetica-Bold").fontSize(15).text(report.title, 36, y, { width: pageWidth });
        y = doc.y + 4;
        doc.font("Helvetica").fontSize(9).fillColor("#444444");
        doc.text(`Generated ${todayAsString()} by the administrator`, 36, y, { width: pageWidth });
        y = doc.y + 2;
        report.filters.forEach(line => { doc.text(line, 36, y, { width: pageWidth }); y = doc.y + 1; });
        if (report.note) { doc.text(report.note, 36, y, { width: pageWidth }); y = doc.y + 1; }
        y += 8;

        const drawRow = (values, bold) => {
            doc.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9).fillColor("#000000");
            values.forEach((value, index) => {
                doc.text(String(value === null || value === undefined ? "" : value), 36 + index * colWidth + 3, y + 4,
                    { width: colWidth - 6, height: 14, ellipsis: true, lineBreak: false });
            });
            y += 18;
            doc.moveTo(36, y).lineTo(36 + pageWidth, y).strokeColor("#cccccc").stroke();
        };

        const formatValue = (row, column) => {
            if (column.key === "percentage") return row.percentage === null ? "No data" : `${row.percentage}%`;
            return row[column.key];
        };

        drawRow(report.columns.map(c => c.label), true);
        report.rows.forEach(row => {
            if (y > bottom) { doc.addPage(); y = 40; drawRow(report.columns.map(c => c.label), true); }
            drawRow(report.columns.map(c => formatValue(row, c)), false);
        });
        if (y > bottom - 30) { doc.addPage(); y = 40; }
        // The totals line spans the full page width, so it is never cut short
        const t = report.totals;
        const totalsLine = `Totals: present ${t.present}, absent ${t.absent}, total ${t.total}, attendance ${t.percentage === null ? "No data" : t.percentage + "%"}`;
        doc.font("Helvetica-Bold").fontSize(10).fillColor("#000000").text(totalsLine, 36, y + 4, { width: pageWidth, lineBreak: false });

        doc.end();
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error("PDF report error:", error.message);
        res.status(500).json({ message: "The PDF could not be created" });
    }
});

// ----- Excel export -----
app.get("/admin/reports/:type/xlsx", async (req, res) => {
    try {
        const report = await buildAttendanceReport(req.params.type, req.query);
        const workbook = new ExcelJS.Workbook();
        workbook.created = new Date();
        const sheet = workbook.addWorksheet("Report");

        sheet.addRow([report.title]).font = { bold: true, size: 14 };
        report.filters.forEach(line => sheet.addRow([line]));
        if (report.note) sheet.addRow([report.note]);
        sheet.addRow([]);

        const header = sheet.addRow(report.columns.map(c => c.label));
        header.font = { bold: true };
        report.rows.forEach(row => {
            sheet.addRow(report.columns.map(c => (c.key === "percentage" ? row.percentage : row[c.key])));
        });
        const t = report.totals;
        // Totals sit under the matching column headings, whichever report it is
        const totalsByKey = { present: t.present, absent: t.absent, total: t.total, percentage: t.percentage };
        const totalsRow = sheet.addRow(report.columns.map((c, i) => (i === 0 ? "Totals" : (c.key in totalsByKey ? totalsByKey[c.key] : ""))));
        totalsRow.font = { bold: true };

        sheet.columns = report.columns.map(c => ({ width: Math.max(12, c.label.length + 4) }));

        const buffer = await workbook.xlsx.writeBuffer();
        res.set({
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="attendance-${report.type}-${todayAsString()}.xlsx"`,
            "Content-Length": Buffer.byteLength(buffer)
        });
        res.send(Buffer.from(buffer));
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error("Excel report error:", error.message);
        res.status(500).json({ message: "The Excel file could not be created" });
    }
});

// ==========================================
// PREVIEW MODE: starts a read-only preview with the fictional demo accounts (no sign-in needed).
// The accounts exist only in the demo database. Nothing here reads the real database.
// ==========================================
const PREVIEW_ACCOUNTS = {
    admin: { sql: "SELECT id, role FROM app_users WHERE email = $1 AND role = 'admin'", value: "demo.admin@example.com" },
    teacher: { sql: "SELECT u.id, u.role FROM app_users u JOIN teachers t ON t.user_id = u.id WHERE u.email = $1 AND u.role = 'teacher'", value: "demo.teacher@example.com" },
    student: { sql: "SELECT id FROM students WHERE register_number = $1", value: "DEMO26CS001" }
};

app.post("/preview/start", async (req, res) => {
    try {
        const role = String(req.body && req.body.role || "");
        const account = PREVIEW_ACCOUNTS[role];
        if (!account) return res.status(400).json({ message: "Choose the Admin, Teacher or Student preview." });
        if (!demoPool) return res.status(503).json({ message: "Preview is not available right now." });

        const found = await demoPool.query(account.sql, [account.value]);
        if (!found.rows[0]) return res.status(503).json({ message: "The preview sample data is not set up yet." });

        const token = jwt.sign({ sub: String(found.rows[0].id), role, preview: true }, JWT_SECRET,
            { algorithm: "HS256", expiresIn: `${PREVIEW_HOURS}h` });
        const maxAge = PREVIEW_HOURS * 60 * 60 * 1000;
        res.cookie(PREVIEW_COOKIE, token, { ...COOKIE_BASE, httpOnly: true, maxAge });
        res.cookie(CSRF_COOKIE, crypto.randomBytes(32).toString("hex"), { ...COOKIE_BASE, httpOnly: false, maxAge });
        res.json({ message: "Preview started.", role });
    } catch (error) {
        console.error("Preview start error:", error.message);
        res.status(500).json({ message: "The preview could not be started. Please try again." });
    }
});

// Health check: shows which settings are present (never their values) and whether databases answer
app.get("/health-check", async (req, res) => {
    const databases = {};
    for (const [name, db] of [["real database", realPool], ["demo database", demoPool]]) {
        if (!db) { databases[name] = "not configured"; continue; }
        try {
            await db.query("SELECT 1");
            databases[name] = "connected";
        } catch (error) {
            console.error(`Health check: ${name} failed:`, error.code || error.message);
            databases[name] = "connection failed (" + (error.code || "error") + ")";
        }
    }
    res.json({
        ok: CONFIG_PROBLEMS.length === 0 && Object.values(databases).every(value => value === "connected" || value === "not configured"),
        settings: {
            DATABASE_URL: Boolean(process.env.DATABASE_URL),
            DEMO_DATABASE_URL: Boolean(process.env.DEMO_DATABASE_URL),
            JWT_SECRET: JWT_SECRET.length >= 32,
            DATABASE_CA_PEM: Boolean(process.env.DATABASE_CA_PEM),
            DATABASE_CA_FILE: Boolean(process.env.DATABASE_CA_FILE),
            NODE_ENV: process.env.NODE_ENV || "not set"
        },
        problems: CONFIG_PROBLEMS,
        databases
    });
});

// Backend homepage
app.get("/", (req, res) => {
    res.send("College Attendance Backend is running!");
});

// Test Supabase connection
app.get("/test-db", async (req, res) => {
    console.log("TEST DATABASE ROUTE REACHED");
    
    try {
        const result = await pool.query("SELECT NOW()");

        res.json({
            message: "Supabase database connected successfully!",
            time: result.rows[0].now
        });

    } catch (error) {
        console.error("Database error:", error.message);

        res.status(500).json({
            message: "Database connection failed"
        });
    }
});

// Start the server
const PORT = process.env.PORT || 5000;

if (require.main === module && !process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
        verifyServedFrontend(PORT);
    });
}

// Unknown API address: a JSON answer, not a plain-text page
app.use((req, res, next) => {
    if (API_PATH.test(req.path)) return res.status(404).json({ message: "This address does not exist." });
    next();
});

// Any unexpected error: a JSON answer, never a plain-text server error page
app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error && error.status >= 400 && error.status < 500 ? error.status : 500;
    if (status >= 500) console.error("Unexpected error:", error && error.message);
    res.status(status).json({
        message: status >= 500 ? "Something went wrong on the server. Please try again in a moment." : "The request could not be read."
    });
});

// Vercel imports this module and serves the exported app as a serverless function
module.exports = app;
