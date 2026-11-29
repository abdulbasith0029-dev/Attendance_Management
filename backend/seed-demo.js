// DEMO DATABASE ONLY. Fills a SEPARATE, empty database with fictional sample data.
// It deletes all existing data in the database it connects to, so:
//   * point DATABASE_URL at a dedicated demo database, NEVER at a real college database;
//   * you must also set DEMO_SEED_CONFIRM=I-UNDERSTAND-THIS-ERASES-THE-DATABASE
// Usage (from the backend folder):  node seed-demo.js
require("dotenv").config();
const { Pool } = require("pg");
const bcrypt = require("bcrypt");

if (process.env.DEMO_SEED_CONFIRM !== "I-UNDERSTAND-THIS-ERASES-THE-DATABASE") {
    console.error("Refused: this script erases the database it connects to.");
    console.error("Set DEMO_SEED_CONFIRM=I-UNDERSTAND-THIS-ERASES-THE-DATABASE only for a dedicated demo database.");
    process.exit(1);
}
if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
}

// Public demo credentials (also written in the README). They are fictional and stored only as bcrypt hashes.
const DEMO = {
    adminEmail: "demo.admin@example.com", adminPassword: "Demo-Admin-2026",
    teacherEmail: "demo.teacher@example.com", teacherPassword: "Demo-Teacher-2026",
    student: { register: "DEMO26CS001", dob: "2006-01-15" }
};

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_CA_FILE
    ? { ca: require("fs").readFileSync(process.env.DATABASE_CA_FILE, "utf8"), rejectUnauthorized: true }
    : { rejectUnauthorized: false } });

const iso = (daysAgo) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); return d.toISOString().slice(0, 10); };

(async () => {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        await client.query(`TRUNCATE attendance_audit, attendance_records, attendance_sessions, teacher_assignments, teachers,
                            subjects, class_sections, students, academic_years, departments, app_users RESTART IDENTITY CASCADE`);

        const dept = await client.query("INSERT INTO departments (name) VALUES ('Computer Science'), ('Mechanical Engineering') RETURNING id, name");
        const cs = dept.rows[0].id, me = dept.rows[1].id;

        const cls = await client.query(`INSERT INTO class_sections (department_id, year, section) VALUES
            ($1, 1, 'A'), ($1, 1, 'B'), ($2, 2, 'A') RETURNING id, department_id, year, section`, [cs, me]);
        const classA = cls.rows[0].id, classB = cls.rows[1].id, classMe = cls.rows[2].id;

        const subj = await client.query(`INSERT INTO subjects (department_id, subject_code, subject_name) VALUES
            ($1, 'CS101', 'Programming Fundamentals'), ($1, 'CS102', 'Data Structures'), ($2, 'ME201', 'Thermodynamics')
            RETURNING id, subject_code`, [cs, me]);
        const sCS101 = subj.rows[0].id, sCS102 = subj.rows[1].id, sME201 = subj.rows[2].id;

        await client.query(`INSERT INTO academic_years (name, start_date, end_date, is_current) VALUES
            ('2026-2027', $1, $2, true)`, [iso(200), iso(-120)]);

        const adminHash = await bcrypt.hash(DEMO.adminPassword, 12);
        const teacherHash = await bcrypt.hash(DEMO.teacherPassword, 12);
        await client.query("INSERT INTO app_users (id, email, password_hash, role) VALUES (gen_random_uuid(), $1, $2, 'admin')", [DEMO.adminEmail, adminHash]);
        const tUser = await client.query("INSERT INTO app_users (id, email, password_hash, role) VALUES (gen_random_uuid(), $1, $2, 'teacher') RETURNING id", [DEMO.teacherEmail, teacherHash]);
        const teacher = await client.query(`INSERT INTO teachers (user_id, department_id, employee_id, full_name)
            VALUES ($1, $2, 'DEMO-T-01', 'Demo Teacher') RETURNING id`, [tUser.rows[0].id, cs]);
        const teacherId = teacher.rows[0].id;

        await client.query("INSERT INTO teacher_assignments (teacher_id, subject_id, class_id) VALUES ($1,$2,$3), ($1,$4,$3)", [teacherId, sCS101, classA, sCS102]);

        const students = [
            ["DEMO26CS001", "Asha Demo", cs, 1, "A", "2006-01-15", [1,1,1,0,1,1,1,0,1,1]],
            ["DEMO26CS002", "Ravi Sample", cs, 1, "A", "2006-02-20", [1,0,0,1,0,0,1,0,0,1]],
            ["DEMO26CS003", "Meena Example", cs, 1, "A", "2006-03-03", [1,1,1,1,1,1,1,1,1,0]],
            ["DEMO26CS004", "Kiran Sample", cs, 1, "B", "2006-04-14", [1,1,0,1,1,0,1,1,1,0]],
            ["DEMO26ME001", "Lata Example", me, 2, "A", "2005-05-05", [0,1,0,1,0,1,0,1,0,1]]
        ];
        for (const [reg, name, dept, year, section, dob, _] of students) {
            await client.query(`INSERT INTO students (register_number, full_name, department_id, year, section, date_of_birth, academic_year)
                VALUES ($1, $2, $3, $4, $5, $6, '2026-2027')`, [reg, name, dept, year, section, dob]);
        }
        const ids = Object.fromEntries((await client.query("SELECT id, register_number FROM students")).rows.map(r => [r.register_number, r.id]));

        // Ten fictional sessions for the CS classes, five for Mechanical; each student gets one mark per session
        const plan = [
            { cls: classA, subj: sCS101, days: [5, 12, 19, 26, 33, 40, 47, 54, 61, 68], students: ["DEMO26CS001","DEMO26CS002","DEMO26CS003"], marks: null },
            { cls: classB, subj: sCS102, days: [3, 10, 17, 24, 31], students: ["DEMO26CS004"], marks: null },
            { cls: classMe, subj: sME201, days: [4, 11, 18, 25, 32], students: ["DEMO26ME001"], marks: null }
        ];
        for (const p of plan) {
            for (let i = 0; i < p.days.length; i++) {
                const s = await client.query(`INSERT INTO attendance_sessions (class_id, subject_id, teacher_id, attendance_date)
                    VALUES ($1, $2, $3, $4) RETURNING id`, [p.cls, p.subj, teacherId, iso(p.days[i])]);
                for (const reg of p.students) {
                    const stu = students.find(x => x[0] === reg);
                    const mark = stu[6][i];
                    await client.query("INSERT INTO attendance_records (session_id, student_id, status) VALUES ($1, $2, $3)",
                        [s.rows[0].id, ids[reg], mark ? "present" : "absent"]);
                }
            }
        }

        await client.query("COMMIT");
        console.log("Demo database filled with fictional sample data.");
        console.log("Admin demo:   " + DEMO.adminEmail + " / " + DEMO.adminPassword);
        console.log("Teacher demo: " + DEMO.teacherEmail + " / " + DEMO.teacherPassword);
        console.log("Student demo: register " + DEMO.student.register + " / date of birth " + DEMO.student.dob);
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Demo seed failed, nothing was changed:", error.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
})();
