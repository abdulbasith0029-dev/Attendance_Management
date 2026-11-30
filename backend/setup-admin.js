// ONE-TIME SETUP: creates the first administrator account.
// Usage: npm run setup-admin
// It reads ADMIN_SETUP_EMAIL and ADMIN_SETUP_PASSWORD from .env.
// It does nothing if an administrator already exists.
require("dotenv").config();
const { Pool } = require("pg");
const bcrypt = require("bcrypt");

const email = String(process.env.ADMIN_SETUP_EMAIL || "").trim().toLowerCase();
const password = String(process.env.ADMIN_SETUP_PASSWORD || "");

function fail(message) {
    console.error(message);
    process.exit(1);
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    fail("Set a valid ADMIN_SETUP_EMAIL in your .env file, then run this again.");
}
if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    fail("Set ADMIN_SETUP_PASSWORD in your .env file (12 to 72 characters), then run this again.");
}
if (!process.env.DATABASE_URL) {
    fail("DATABASE_URL is missing from your .env file.");
}

const fs = require("fs");
const databaseSsl = process.env.DATABASE_CA_FILE
    ? { ca: fs.readFileSync(process.env.DATABASE_CA_FILE, "utf8"), rejectUnauthorized: true }
    : { rejectUnauthorized: false };
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: databaseSsl });

(async () => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        // Lock so two setup runs cannot both create an administrator
        await client.query("SELECT pg_advisory_xact_lock(884422)");

        const existing = await client.query("SELECT COUNT(*)::int AS n FROM app_users WHERE role = 'admin'");
        if (existing.rows[0].n > 0) {
            await client.query("ROLLBACK");
            console.log("An administrator already exists. Setup was already completed, so nothing was changed.");
            console.log("Remove ADMIN_SETUP_PASSWORD from your .env file.");
            return;
        }

        const passwordHash = await bcrypt.hash(password, 12);
        await client.query(
            "INSERT INTO app_users (id, email, password_hash, role) VALUES (gen_random_uuid(), $1, $2, 'admin')",
            [email, passwordHash]
        );
        await client.query("COMMIT");

        console.log(`Administrator account created for ${email}.`);
        console.log("Now remove ADMIN_SETUP_PASSWORD from your .env file. The password is stored only as a hash.");
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        if (error.code === "23505") {
            fail("An account with this email already exists. Choose a different ADMIN_SETUP_EMAIL.");
        }
        fail("Setup failed: " + error.message);
    } finally {
        client.release();
        await pool.end();
    }
})();
