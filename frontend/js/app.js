
// ============================================================
// SMART COLLEGE ATTENDANCE SYSTEM
// PHASE 1 + PHASE 2
// Frontend with Department and Student Backend Integration
// ============================================================

const app = document.getElementById('app');

// ---------- Navigation menus for each role ----------

const menus = {
  student: [
    { href: '#/student', label: 'My Dashboard' },
    { href: '#/calendar', label: 'Monthly Calendar' },
    { href: '#/calculator', label: 'Attendance Calculator' },
  ],

  teacher: [
    { href: '#/teacher', label: 'Dashboard' },
  ],

  admin: [
    { href: '#/admin', label: 'Dashboard' },
    { href: '#/management', label: 'Departments & Students' },
    { href: '#/academic-years', label: 'Academic Years' },
    { href: '#/departments', label: 'Departments' },
    { href: '#/classes', label: 'Classes & Sections' },
    { href: '#/subjects', label: 'Subjects' },
    { href: '#/teachers', label: 'Teachers' },
    { href: '#/teacher-assignments', label: 'Teacher Assignments' },
    { href: '#/attendance', label: 'Attendance' },
    { href: '#/reports', label: 'Reports' },
  ],
};

// ---------- Common layout ----------

function shell(role, roleName, currentRoute, content) {

  const links = menus[role]
    .map(m => `
      <a href="${m.href}"
         class="${m.href === '#' + currentRoute ? 'active' : ''}">
         ${m.label}
      </a>
    `)
    .join('');

  return `
    <div class="layout">

      <aside class="sidebar">
        <div class="brand">Smart Attendance</div>
        <nav>
          ${links}
          <a href="#/" data-action="logout">Log out</a>
        </nav>
      </aside>

      <main class="main">

        <div class="topbar">
          <div><h1>${roleName}</h1></div>
          <div class="who"></div>
        </div>

        ${content}

      </main>
    </div>
  `;
}

// ---------- Landing page ----------

function landingPage() {

  return `
    <div class="center-page">

      <div class="hero">

        <div class="brand-mark">SA</div>

        <h1>Smart College Attendance</h1>

        <p>
          Track attendance, see your percentage early,
          and plan how many classes you can safely miss.
        </p>

        <div class="role-grid">

          <a class="role-card" href="#/student-login">
            <strong>Student</strong>
            <span>View my attendance</span>
          </a>

          <a class="role-card" href="#/teacher-login">
            <strong>Teacher</strong>
            <span>Mark daily attendance</span>
          </a>

          <a class="role-card" href="#/admin-login">
            <strong>Admin</strong>
            <span>Manage departments and users</span>
          </a>

        </div>

        <div class="preview-cta">
          <a class="btn btn-light" href="#/preview">Preview the dashboards</a>
          <p class="hint">Sample data only. No sign-in is needed, and nothing can be changed.</p>
        </div>

      </div>
    </div>
  `;
}

// ---------- Login pages ----------

function loginPage(title, fields, previewRoute) {

  const inputs = fields.map(f => `
    <div class="field">

      <label for="${f.id}">${f.label}</label>

      ${f.type === 'password' ? `
      <div class="password-wrap">
        <input
          id="${f.id}"
          type="password"
          placeholder="${f.placeholder}"
          required
          autocomplete="current-password"
        />
        <button
          type="button"
          class="pw-toggle"
          data-toggle-password="${f.id}"
          aria-controls="${f.id}"
          aria-pressed="false"
          aria-label="Show password">Show</button>
      </div>` : `
      <input
        id="${f.id}"
        type="${f.type}"
        placeholder="${f.placeholder}"
        required
      />`}

    </div>
  `).join('');

  return `
    <div class="center-page">

      <div class="login-card">

        <div class="brand-mark">SA</div>

        <h1>${title}</h1>

        <p>Sign in to continue.</p>

        <div class="note">
          Sign in with your details. Your session is kept in a secure cookie.
        </div>

        <form id="login-form">

          ${inputs}

          <button class="btn" type="submit" style="width:100%">
            Sign in
          </button>

        </form>

        <div
          id="login-msg"
          class="note"
          style="display:none;margin-top:14px">
        </div>

        <a class="back-link" href="${previewRoute}">
          Preview this dashboard &rarr;
        </a>

        <br/>

        <a class="back-link" href="#/">
          &larr; Back to home
        </a>

      </div>
    </div>
  `;
}

// ---------- Student dashboard ----------

function studentDashboard() {
  return shell('student', 'My Attendance', '/student', `

    <div class="card">
      <h2 id="s-name">Loading your details...</h2>
      <p id="s-profile"></p>
    </div>

    <div class="grid grid-4" id="s-stats"></div>

    <div class="card" id="s-band-card">
      <h2>Attendance status</h2>
      <div id="s-band"></div>
      <div id="s-targets" style="margin-top:12px"></div>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2>Subject-wise attendance</h2>
        <div id="s-subjects" class="empty">Loading...</div>
      </div>
      <div class="card">
        <h2>Monthly attendance</h2>
        <div id="s-months" class="empty">Loading...</div>
      </div>
    </div>

    <div class="card">
      <h2>Academic year attendance</h2>
      <div id="s-year" class="empty">Loading...</div>
    </div>

    <div class="card">
      <h2>Daily attendance</h2>
      <div id="s-daily" class="empty">Loading...</div>
    </div>
  `);
}

function escapeHtml(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function studentPercentText(summary) {
  return summary.percentage === null ? 'No sessions yet' : `${summary.percentage}%`;
}

function studentMonthName(yyyyMm) {
  const [year, month] = yyyyMm.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function wireStudent() {
  const base = '';
  const el = id => document.getElementById(id);

  function bandBadge(band) {
    const map = {
      below_minimum: ['zone-danger', 'Below 60% - minimum not met'],
      minimum: ['zone-normal', 'Minimum met (60% to 80%)'],
      good: ['zone-good', 'Good attendance (above 80%)'],
      no_data: ['zone-none', 'No attendance recorded yet']
    };
    const [cls, text] = map[band] || map.no_data;
    return `<span class="zone ${cls}">${escapeHtml(text)}</span>`;
  }

  function summaryTable(items, labelOf) {
    if (!items.length) return '<p>No attendance has been recorded yet.</p>';
    return `<div class="table-wrap"><table>
      <tr><th>${labelOf.head}</th><th>Present</th><th>Absent</th><th>Total</th><th>Attendance</th></tr>
      ${items.map(item => `<tr>
        <td>${escapeHtml(labelOf.value(item))}</td>
        <td>${item.present}</td><td>${item.absent}</td><td>${item.total}</td>
        <td>${escapeHtml(studentPercentText(item))}</td></tr>`).join('')}
    </table></div>`;
  }

  function renderTargets(overall) {
    if (overall.total === 0) {
      return '<p>Not enough data yet. Your targets will appear after your first attendance record.</p>';
    }
    if (overall.band === 'below_minimum') {
      return `<p>You need to attend the next <strong>${overall.sessions_needed}</strong> session(s) in a row to reach 60%. ` +
        `Until then, you cannot miss any further sessions without falling below 60%.</p>`;
    }
    return `<p>You can miss up to <strong>${overall.sessions_can_miss}</strong> more session(s) and still be at or above 60%.</p>` +
      `<p class="hint">This assumes the sessions you miss are in the future and that the total number of sessions stays as it is now.</p>`;
  }

  async function initialize() {
    try {
      const response = await fetch(`${base}/student/dashboard`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load your attendance');

      const nameBox = el('s-name');
      if (!nameBox) return; // the user has left this page
      const s = data.student;
      nameBox.textContent = s.full_name;
      el('s-profile').innerHTML = `Register number <strong>${escapeHtml(s.register_number)}</strong> &middot; ` +
        `${escapeHtml(s.department_name || 'No department')} &middot; Year ${escapeHtml(s.year)} Section ${escapeHtml(s.section)} &middot; ` +
        `Academic year ${escapeHtml(s.academic_year || 'not set')}`;

      const o = data.overall;
      el('s-stats').innerHTML = `
        <div class="card stat"><div class="label">Overall attendance</div><div class="value">${escapeHtml(studentPercentText(o))}</div><div class="hint">Present sessions / total sessions</div></div>
        <div class="card stat"><div class="label">Present</div><div class="value">${o.present}</div><div class="hint">Sessions</div></div>
        <div class="card stat"><div class="label">Absent</div><div class="value">${o.absent}</div><div class="hint">Sessions</div></div>
        <div class="card stat"><div class="label">Total sessions</div><div class="value">${o.total}</div><div class="hint">Sessions marked for you</div></div>`;

      el('s-band').innerHTML = bandBadge(o.band);
      el('s-targets').innerHTML = renderTargets(o);

      el('s-subjects').className = '';
      el('s-subjects').innerHTML = summaryTable(data.subjects, {
        head: 'Subject', value: item => `${item.subject_code} ${item.subject_name}`
      });

      const cur = data.months.current, prev = data.months.previous;
      el('s-months').className = '';
      el('s-months').innerHTML = summaryTable([
        { ...cur, label: studentMonthName(cur.month) },
        { ...prev, label: studentMonthName(prev.month) }
      ], { head: 'Month', value: item => item.label });

      const ay = data.academic_year;
      el('s-year').className = '';
      el('s-year').innerHTML = ay.configured
        ? `<p>${escapeHtml(ay.name)} (${escapeHtml(ay.start_date)} to ${escapeHtml(ay.end_date)})</p>` +
          `<p>Present ${ay.present}, absent ${ay.absent}, total ${ay.total}. Attendance: <strong>${escapeHtml(studentPercentText(ay))}</strong></p>` +
          bandBadge(ay.band)
        : `<p>${escapeHtml(ay.message)}</p>`;

      el('s-daily').className = '';
      el('s-daily').innerHTML = data.daily.length
        ? `<div class="table-wrap"><table>
            <tr><th>Date</th><th>Subject</th><th>Status</th></tr>
            ${data.daily.map(row => `<tr><td>${escapeHtml(row.attendance_date)}</td>
              <td>${escapeHtml(row.subject_code)} ${escapeHtml(row.subject_name)}</td>
              <td>${row.status === 'present' ? 'Present' : 'Absent'}</td></tr>`).join('')}
          </table></div>`
        : '<p>No daily records yet.</p>';
    } catch (error) {
      const nameBox = el('s-name');
      if (nameBox) nameBox.textContent = 'Could not load your attendance';
      console.error('Student dashboard error: ' + error.message);
    }
  }

  initialize();
}

function teacherDashboard() {
  return shell('teacher', 'Teacher Dashboard', '/teacher', `

    <div class="card">
      <h2 id="t-name">Loading your profile...</h2>
      <p id="t-meta"></p>
    </div>

    <div class="card">
      <h2>My assigned classes and subjects</h2>
      <div id="t-assignments" class="empty">Loading...</div>
    </div>

    <div class="card">
      <h2>Mark attendance</h2>
      <p>Choose one of your classes and subjects, then the date. Mark every student Present or Absent.</p>

      <div class="grid grid-4" style="margin-bottom:14px">
        <div class="field">
          <label for="t-class">Class (year and section)</label>
          <select id="t-class"><option value="">Select class</option></select>
        </div>
        <div class="field">
          <label for="t-subject">Subject</label>
          <select id="t-subject"><option value="">Select subject</option></select>
        </div>
        <div class="field">
          <label for="t-date">Attendance date</label>
          <input id="t-date" type="date" />
        </div>
        <div class="field">
          <label>&nbsp;</label>
          <button class="btn" id="t-load" type="button">Load students</button>
        </div>
      </div>

      <div id="t-session-note" class="note" style="display:none"></div>
      <div id="t-students" class="empty">Choose a class, subject and date to see the students.</div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
        <button class="btn btn-light" id="t-all-present" type="button" style="display:none">Mark all present</button>
        <button class="btn" id="t-save" type="button" style="display:none">Save attendance</button>
      </div>
      <div id="t-msg" class="note" style="display:none;margin-top:14px"></div>
    </div>

    <div class="card">
      <h2>Attendance history</h2>
      <div id="t-history" class="empty">Loading...</div>
    </div>

    <div class="card" id="t-detail-card" style="display:none">
      <h2 id="t-detail-title">Attendance session</h2>
      <div id="t-detail"></div>
    </div>
  `);
}

function wireTeacher() {
  const base = '';
  const el = id => document.getElementById(id);
  const classSelect = el('t-class');
  const subjectSelect = el('t-subject');
  const dateInput = el('t-date');
  const studentsBox = el('t-students');
  const saveBtn = el('t-save');
  const allPresentBtn = el('t-all-present');
  const msg = el('t-msg');
  const sessionNote = el('t-session-note');
  if (!classSelect || !subjectSelect || !dateInput || !studentsBox || !saveBtn) return;

  let assignments = [];
  let loaded = null;   // { class_id, subject_id, attendance_date, students, session }

  const todayText = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  dateInput.value = todayText();
  dateInput.max = todayText();

  function showMsg(text, isError) {
    msg.textContent = text;
    msg.style.display = 'block';
    msg.style.color = isError ? 'var(--danger)' : '';
  }

  function fillSelect(select, firstLabel, options) {
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = ''; first.textContent = firstLabel;
    select.appendChild(first);
    options.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value; option.textContent = item.label;
      select.appendChild(option);
    });
  }

  function classLabel(a) {
    return `${a.department_name || ''} Year ${a.year} Section ${a.section}`.trim();
  }

  function refreshClassOptions() {
    const seen = new Map();
    assignments.forEach(a => { if (!seen.has(a.class_id)) seen.set(a.class_id, a); });
    fillSelect(classSelect, 'Select class', [...seen.values()].map(a => ({ value: String(a.class_id), label: classLabel(a) })));
    refreshSubjectOptions();
  }

  function refreshSubjectOptions() {
    const classId = classSelect.value;
    const subjects = assignments.filter(a => String(a.class_id) === classId);
    fillSelect(subjectSelect, 'Select subject', subjects.map(a => ({
      value: String(a.subject_id), label: `${a.subject_code} ${a.subject_name}`
    })));
  }

  function clearStudents() {
    loaded = null;
    studentsBox.className = 'empty';
    studentsBox.textContent = 'Choose a class, subject and date to see the students.';
    saveBtn.style.display = 'none';
    allPresentBtn.style.display = 'none';
    sessionNote.style.display = 'none';
  }

  function renderStudents(data) {
    loaded = data;
    studentsBox.replaceChildren();
    studentsBox.className = '';

    const canEdit = !data.session || data.session.can_edit;
    if (data.session) {
      sessionNote.style.display = 'block';
      sessionNote.textContent = canEdit
        ? 'Attendance for this class, subject and date is already saved. You can correct it below.'
        : 'Attendance for this class, subject and date was saved by another teacher. It is shown for reference only.';
    } else {
      sessionNote.style.display = 'none';
    }

    if (data.students.length === 0) {
      studentsBox.className = 'empty';
      studentsBox.textContent = 'No students are registered in this class yet.';
      return;
    }

    const table = document.createElement('table');
    table.style.width = '100%';
    const head = document.createElement('tr');
    ['Register number', 'Name', 'Status'].forEach(text => {
      const th = document.createElement('th'); th.textContent = text; th.style.textAlign = 'left'; th.style.padding = '10px';
      head.appendChild(th);
    });
    const thead = document.createElement('thead'); thead.appendChild(head);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    data.students.forEach(student => {
      const tr = document.createElement('tr');
      const reg = document.createElement('td'); reg.textContent = student.register_number; reg.style.padding = '10px';
      const name = document.createElement('td'); name.textContent = student.full_name; name.style.padding = '10px';
      const status = document.createElement('td'); status.style.padding = '10px';

      ['present', 'absent'].forEach(value => {
        const label = document.createElement('label');
        label.style.marginRight = '16px';
        label.style.whiteSpace = 'nowrap';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = `t-status-${student.id}`;
        input.value = value;
        input.checked = student.status === value;
        input.disabled = !canEdit;
        label.appendChild(input);
        label.appendChild(document.createTextNode(' ' + (value === 'present' ? 'Present' : 'Absent')));
        status.appendChild(label);
      });

      tr.appendChild(reg); tr.appendChild(name); tr.appendChild(status);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    const wrapper = document.createElement('div');
    wrapper.style.overflowX = 'auto';
    wrapper.appendChild(table);
    studentsBox.appendChild(wrapper);

    saveBtn.style.display = canEdit ? 'inline-block' : 'none';
    allPresentBtn.style.display = canEdit ? 'inline-block' : 'none';
    saveBtn.textContent = data.session ? 'Save corrections' : 'Save attendance';
  }

  function currentChoices() {
    const records = [];
    const missing = [];
    loaded.students.forEach(student => {
      const checked = document.querySelector(`input[name="t-status-${student.id}"]:checked`);
      if (checked) records.push({ student_id: student.id, status: checked.value });
      else missing.push(student.register_number);
    });
    return { records, missing };
  }

  async function loadStudents() {
    msg.style.display = 'none';
    if (!classSelect.value || !subjectSelect.value || !dateInput.value) {
      showMsg('Please choose a class, a subject and a date.', true);
      return;
    }
    studentsBox.className = 'empty';
    studentsBox.textContent = 'Loading students...';
    try {
      const params = new URLSearchParams({
        class_id: classSelect.value, subject_id: subjectSelect.value, attendance_date: dateInput.value
      });
      const response = await fetch(`${base}/teacher/class-students?${params}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load students');
      renderStudents({
        class_id: classSelect.value, subject_id: subjectSelect.value,
        attendance_date: dateInput.value, students: data.students, session: data.session
      });
    } catch (error) {
      clearStudents();
      showMsg(error.message, true);
    }
  }

  async function save() {
    if (!loaded) return;
    const { records, missing } = currentChoices();
    const isNew = !loaded.session;

    if (isNew && missing.length) {
      showMsg(`Please mark every student. Not marked yet: ${missing.length}.`, true);
      return;
    }
    if (!isNew && records.length === 0) return;

    const count = records.length;
    if (!confirm(isNew
      ? `Save attendance for ${count} student(s) on ${loaded.attendance_date}? This creates a record.`
      : `Save these corrections for ${loaded.attendance_date}?`)) return;

    saveBtn.disabled = true;
    showMsg('Saving...', false);
    try {
      const body = { class_id: loaded.class_id, subject_id: loaded.subject_id, attendance_date: loaded.attendance_date, records };
      const response = isNew
        ? await fetch(`${base}/teacher/attendance`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        : await fetch(`${base}/teacher/attendance/${loaded.session.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ records }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Attendance could not be saved');
      showMsg(data.message, false);
      await loadStudents();
      await loadHistory();
    } catch (error) {
      showMsg(error.message, true);
      console.error('Attendance save error:', error);
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function loadHistory() {
    const box = el('t-history');
    if (!box) return; // the user has left this page
    try {
      const response = await fetch(`${base}/teacher/sessions`);
      const rows = await response.json();
      if (!response.ok) throw new Error(rows.message || 'Could not load history');
      box.replaceChildren();
      box.className = '';
      if (rows.length === 0) {
        box.className = 'empty';
        box.textContent = 'No attendance has been saved yet.';
        return;
      }
      const table = document.createElement('table');
      table.style.width = '100%';
      const head = document.createElement('tr');
      ['Date', 'Class', 'Subject', 'Present', 'Absent', ''].forEach(text => {
        const th = document.createElement('th'); th.textContent = text; th.style.textAlign = 'left'; th.style.padding = '10px';
        head.appendChild(th);
      });
      const thead = document.createElement('thead'); thead.appendChild(head); table.appendChild(thead);
      const tbody = document.createElement('tbody');
      rows.forEach(row => {
        const tr = document.createElement('tr');
        [row.attendance_date, `${row.department_name || ''} Year ${row.year} ${row.section}`, `${row.subject_code} ${row.subject_name}`, row.present, row.absent].forEach(value => {
          const td = document.createElement('td'); td.textContent = String(value); td.style.padding = '10px'; tr.appendChild(td);
        });
        const actionTd = document.createElement('td'); actionTd.style.padding = '10px';
        const view = document.createElement('button');
        view.type = 'button'; view.className = 'btn-light'; view.textContent = 'View';
        view.addEventListener('click', () => showDetail(row.id));
        actionTd.appendChild(view);
        tr.appendChild(actionTd);
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      const wrapper = document.createElement('div'); wrapper.style.overflowX = 'auto'; wrapper.appendChild(table);
      box.appendChild(wrapper);
    } catch (error) {
      box.className = 'empty';
      box.textContent = 'Unable to load attendance history.';
      console.error('History error:', error);
    }
  }

  async function showDetail(sessionId) {
    const card = el('t-detail-card');
    const box = el('t-detail');
    if (!card || !box) return;
    card.style.display = 'block';
    box.textContent = 'Loading...';
    try {
      const response = await fetch(`${base}/teacher/sessions/${sessionId}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Could not load this session');
      el('t-detail-title').textContent =
        `Attendance on ${data.session.attendance_date} - ${data.session.subject_code} ${data.session.subject_name}`;
      box.replaceChildren();

      const list = document.createElement('table');
      list.style.width = '100%';
      data.records.forEach(record => {
        const tr = document.createElement('tr');
        [record.register_number, record.full_name, record.status === 'present' ? 'Present' : 'Absent'].forEach(value => {
          const td = document.createElement('td'); td.textContent = value; td.style.padding = '8px'; tr.appendChild(td);
        });
        list.appendChild(tr);
      });
      box.appendChild(list);

      const heading = document.createElement('h3');
      heading.textContent = 'Change history';
      heading.style.marginTop = '18px';
      box.appendChild(heading);

      if (data.history.length <= 1) {
        const p = document.createElement('p');
        p.textContent = 'No corrections have been made since the attendance was saved.';
        box.appendChild(p);
      } else {
        const ul = document.createElement('ul');
        data.history.forEach(item => {
          const li = document.createElement('li');
          li.textContent = item.action === 'create'
            ? `${item.changed_at}: attendance saved by ${item.actor_role} (${item.new_value})`
            : `${item.changed_at}: ${item.register_number} changed from ${item.old_value} to ${item.new_value} by ${item.actor_role}`;
          ul.appendChild(li);
        });
        box.appendChild(ul);
      }
      card.scrollIntoView && card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      box.textContent = error.message;
    }
  }

  classSelect.addEventListener('change', () => { refreshSubjectOptions(); clearStudents(); });
  subjectSelect.addEventListener('change', clearStudents);
  dateInput.addEventListener('change', clearStudents);
  el('t-load').addEventListener('click', loadStudents);
  saveBtn.addEventListener('click', save);
  allPresentBtn.addEventListener('click', () => {
    if (!loaded) return;
    loaded.students.forEach(student => {
      const radio = document.querySelector(`input[name="t-status-${student.id}"][value="present"]`);
      if (radio && !radio.disabled) radio.checked = true;
    });
  });

  async function initialize() {
    try {
      const [meResponse, rowsResponse] = await Promise.all([
        fetch(`${base}/teacher/me`),
        fetch(`${base}/teacher/assignments`)
      ]);
      // Not signed in as a teacher: the access check shows the sign-in page instead
      if (!meResponse.ok || !rowsResponse.ok) return;
      const me = await meResponse.json();
      const rows = await rowsResponse.json();
      const nameBox = el('t-name');
      if (!nameBox) return; // the user has left this page
      nameBox.textContent = me.full_name || 'Teacher';
      el('t-meta').textContent = `Employee ID ${me.employee_id || ''} - ${me.department_name || 'No department'}`;

      assignments = rows;
      const box = el('t-assignments');
      if (!box) return; // the user has left this page
      box.replaceChildren();
      if (rows.length === 0) {
        box.className = 'empty';
        box.textContent = 'No classes or subjects are assigned to you yet. Ask the administrator.';
      } else {
        box.className = '';
        const table = document.createElement('table');
        table.style.width = '100%';
        const head = document.createElement('tr');
        ['Class', 'Subject'].forEach(text => {
          const th = document.createElement('th'); th.textContent = text; th.style.textAlign = 'left'; th.style.padding = '10px'; head.appendChild(th);
        });
        const thead = document.createElement('thead'); thead.appendChild(head); table.appendChild(thead);
        const tbody = document.createElement('tbody');
        rows.forEach(row => {
          const tr = document.createElement('tr');
          [classLabel(row), `${row.subject_code} ${row.subject_name}`].forEach(value => {
            const td = document.createElement('td'); td.textContent = value; td.style.padding = '10px'; tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        box.appendChild(table);
      }
      refreshClassOptions();
    } catch (error) {
      const nameBox = el('t-name');
      if (nameBox) nameBox.textContent = 'Could not load your profile';
      console.error('Teacher load error: ' + (error && error.message ? error.message : error));
    }
    loadHistory();
  }

  initialize();
}

function adminDashboard() {
  return shell('admin', 'Admin Dashboard', '/admin', `

    <div class="grid grid-4" id="ad-stats"><div class="card"><p>Loading...</p></div></div>

    <div class="grid grid-4" id="ad-attendance" style="margin-top:18px"></div>

    <div class="grid grid-2" style="margin-top:18px">
      <div class="card">
        <h2>Department-wise attendance</h2>
        <div id="ad-departments" class="empty">Loading...</div>
      </div>
      <div class="card">
        <h2>Class-wise attendance</h2>
        <div id="ad-classes" class="empty">Loading...</div>
      </div>
    </div>

    <div class="grid grid-2" style="margin-top:18px">
      <div class="card">
        <h2>Monthly attendance</h2>
        <div id="ad-monthly" class="empty">Loading...</div>
      </div>
      <div class="card">
        <h2>Subject-wise attendance</h2>
        <div id="ad-subjects" class="empty">Loading...</div>
      </div>
    </div>

    <div class="card" style="margin-top:18px">
      <h2>Academic-year attendance</h2>
      <div id="ad-years" class="empty">Loading...</div>
    </div>

    <div class="card" style="margin-top:18px">
      <h2 id="ad-low-title">Students below 60% attendance</h2>
      <div id="ad-low" class="empty">Loading...</div>
    </div>
  `);
}

// Shared table builder for the dashboard and reports (values are escaped)
function adminTable(headers, rowsHtml) {
  return `<div class="table-wrap"><table><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr>${rowsHtml}</table></div>`;
}

function pctText(value) {
  return value === null || value === undefined ? 'No data' : `${value}%`;
}

function wireAdminDashboard() {
  const base = '';
  const el = id => document.getElementById(id);

  async function getJson(path) {
    const response = await fetch(base + path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Request failed');
    return data;
  }

  function statCard(label, value, hint) {
    return `<div class="card stat"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value)}</div><div class="hint">${escapeHtml(hint || '')}</div></div>`;
  }

  async function initialize() {
    try {
      const [o, an, years] = await Promise.all([
        getJson('/admin/dashboard/overview'),
        getJson('/admin/dashboard/analytics'),
        getJson('/admin/dashboard/academic-years')
      ]);
      if (!el('ad-stats')) return; // the user has left this page

      el('ad-stats').innerHTML =
        statCard('Students', o.counts.students, 'Registered') +
        statCard('Teachers', o.counts.teachers, 'Teacher accounts') +
        statCard('Departments', o.counts.departments, 'Departments') +
        statCard('Subjects', o.counts.subjects, 'Subjects');

      el('ad-attendance').innerHTML =
        statCard('Overall attendance', pctText(o.overall.percentage), `${o.overall.total} records`) +
        statCard('Present', o.overall.present, 'Records') +
        statCard('Absent', o.overall.absent, 'Records') +
        statCard('Below 60%', o.low_attendance_students, 'Students with attendance under 60%');

      el('ad-departments').className = '';
      el('ad-departments').innerHTML = o.departments.length
        ? adminTable(['Department', 'Students', 'Present', 'Absent', 'Attendance'],
            o.departments.map(d => `<tr><td>${escapeHtml(d.name)}</td><td>${d.students}</td><td>${d.present}</td><td>${d.absent}</td><td>${escapeHtml(pctText(d.percentage))}</td></tr>`).join(''))
        : '<p>No departments yet.</p>';

      el('ad-classes').className = '';
      el('ad-classes').innerHTML = o.classes.length
        ? adminTable(['Class', 'Present', 'Absent', 'Attendance'],
            o.classes.map(c => `<tr><td>${escapeHtml(c.department_name || '')} Year ${escapeHtml(c.year)} ${escapeHtml(c.section)}</td><td>${c.present}</td><td>${c.absent}</td><td>${escapeHtml(pctText(c.percentage))}</td></tr>`).join(''))
        : '<p>No classes yet.</p>';

      el('ad-monthly').className = '';
      el('ad-monthly').innerHTML = an.monthly.length
        ? adminTable(['Month', 'Present', 'Absent', 'Attendance'],
            an.monthly.map(m => `<tr><td>${escapeHtml(m.month)}</td><td>${m.present}</td><td>${m.absent}</td><td>${escapeHtml(pctText(m.percentage))}</td></tr>`).join(''))
        : '<p>No attendance has been recorded yet.</p>';

      el('ad-subjects').className = '';
      el('ad-subjects').innerHTML = an.subjects.length
        ? adminTable(['Subject', 'Present', 'Absent', 'Attendance'],
            an.subjects.map(s => `<tr><td>${escapeHtml(s.subject_code)} ${escapeHtml(s.subject_name)}</td><td>${s.present}</td><td>${s.absent}</td><td>${escapeHtml(pctText(s.percentage))}</td></tr>`).join(''))
        : '<p>No attendance has been recorded yet.</p>';

      el('ad-years').className = '';
      el('ad-years').innerHTML = years.length
        ? adminTable(['Academic year', 'Dates', 'Present', 'Absent', 'Attendance'],
            years.map(y => `<tr><td>${escapeHtml(y.name)}${y.is_current ? ' (current)' : ''}</td>
              <td>${y.start_date ? escapeHtml(y.start_date) + ' to ' + escapeHtml(y.end_date) : 'Not set'}</td>
              <td>${y.present}</td><td>${y.absent}</td><td>${escapeHtml(pctText(y.percentage))}</td></tr>`).join(''))
        : '<p>No academic years yet.</p>';

      el('ad-low-title').textContent = `Students below ${an.minimum_percent}% attendance`;
      el('ad-low').className = '';
      el('ad-low').innerHTML = an.below_minimum.length
        ? adminTable(['Register number', 'Student', 'Class', 'Present', 'Total', 'Attendance'],
            an.below_minimum.map(s => `<tr><td>${escapeHtml(s.register_number)}</td><td>${escapeHtml(s.full_name)}</td>
              <td>${escapeHtml(s.department_name || '')} Year ${escapeHtml(s.year)} ${escapeHtml(s.section)}</td>
              <td>${s.present}</td><td>${s.total}</td><td>${escapeHtml(pctText(s.percentage))}</td></tr>`).join(''))
          + `<p class="hint" style="margin-top:10px">Full list and totals: <a href="#/reports">open Reports</a> and choose "Student-wise" with "Only students below 60%".</p>`
        : '<p>No students are below the 60% minimum.</p>';
    } catch (error) {
      const stats = el('ad-stats');
      if (stats) stats.innerHTML = `<div class="card"><p>${escapeHtml(error.message)}</p></div>`;
      console.error('Dashboard error: ' + error.message);
    }
  }

  initialize();
}

// ============================================================
// PHASE 12: REPORTS (screen and PDF / Excel download)
// ============================================================
function reportsPage() {
  return shell('admin', 'Reports', '/reports', `

    <div class="card">
      <h2>Attendance reports</h2>
      <p>Choose a report and the filters, then show it on screen or download it as PDF or Excel. The download always uses the same filters as the screen.</p>
    </div>

    <div class="card">
      <div class="grid grid-4">
        <div class="field"><label for="rp-type">Report</label>
          <select id="rp-type">
            <option value="student">Student-wise attendance</option>
            <option value="class">Class-wise attendance</option>
            <option value="subject">Subject-wise attendance</option>
            <option value="monthly">Monthly attendance</option>
            <option value="academic-year">Academic-year attendance</option>
          </select></div>
        <div class="field"><label for="rp-year">Academic year (academic-year report)</label><select id="rp-year"><option value="">Choose a year</option></select></div>
        <div class="field"><label for="rp-department">Department</label><select id="rp-department"><option value="">All departments</option></select></div>
        <div class="field"><label for="rp-class">Class</label><select id="rp-class"><option value="">All classes</option></select></div>
        <div class="field"><label for="rp-year-of-study">Year of study</label>
          <select id="rp-year-of-study"><option value="">All years</option>
            <option value="1">Year 1</option><option value="2">Year 2</option><option value="3">Year 3</option>
            <option value="4">Year 4</option><option value="5">Year 5</option><option value="6">Year 6</option></select></div>
        <div class="field"><label for="rp-section">Section</label><input id="rp-section" type="text" maxlength="5" placeholder="e.g. A" /></div>
        <div class="field"><label for="rp-subject">Subject</label><select id="rp-subject"><option value="">All subjects</option></select></div>
        <div class="field"><label for="rp-teacher">Teacher</label><select id="rp-teacher"><option value="">All teachers</option></select></div>
        <div class="field"><label for="rp-from">From date</label><input id="rp-from" type="date" /></div>
        <div class="field"><label for="rp-to">To date</label><input id="rp-to" type="date" /></div>
        <div class="field"><label for="rp-q">Search student</label><input id="rp-q" type="text" maxlength="60" placeholder="Name or register number" /></div>
        <div class="field"><label style="display:flex;gap:8px;align-items:center;color:var(--text)">
          <input id="rp-below" type="checkbox" /> Only students below 60% (student-wise report)</label></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn" id="rp-show" type="button">Show report</button>
        <button class="btn btn-light" id="rp-pdf" type="button">Download PDF</button>
        <button class="btn btn-light" id="rp-xlsx" type="button">Download Excel</button>
        <button class="btn btn-light" id="rp-clear" type="button">Clear filters</button>
      </div>
      <div id="rp-msg" class="note" style="display:none;margin-top:14px"></div>
    </div>

    <div class="card">
      <h2 id="rp-title">Report</h2>
      <div id="rp-filters" class="hint"></div>
      <div class="grid grid-4" id="rp-totals" style="margin:14px 0"></div>
      <div id="rp-results" class="empty">Choose a report and press Show report.</div>
    </div>
  `);
}

function wireReports() {
  const base = '';
  const el = id => document.getElementById(id);
  if (!el('rp-show')) return;

  function showMsg(text, isError) {
    const box = el('rp-msg');
    if (!box) return; // the user has left this page
    box.textContent = text;
    box.style.display = 'block';
    box.style.color = isError ? 'var(--danger)' : '';
  }

  // Same filter fields as the Attendance page, plus the report type and academic year
  function reportQuery() {
    const params = new URLSearchParams();
    const map = {
      department_id: 'rp-department', class_id: 'rp-class', year: 'rp-year-of-study', section: 'rp-section',
      subject_id: 'rp-subject', teacher_id: 'rp-teacher', date_from: 'rp-from', date_to: 'rp-to', q: 'rp-q'
    };
    Object.entries(map).forEach(([key, id]) => {
      const value = el(id).value.trim();
      if (value) params.set(key, value);
    });
    if (el('rp-below').checked) params.set('below_minimum', '1');
    if (el('rp-type').value === 'academic-year') params.set('academic_year', el('rp-year').value);
    return params.toString();
  }

  function fill(select, firstLabel, items) {
    const previous = select.value;
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = ''; first.textContent = firstLabel;
    select.appendChild(first);
    items.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value; option.textContent = item.label;
      select.appendChild(option);
    });
    select.value = items.some(item => item.value === previous) ? previous : '';
  }

  async function getJson(path) {
    const response = await fetch(base + path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Request failed');
    return data;
  }

  async function loadOptions() {
    if (!el('rp-department')) return; // the user has left this page
    const [departments, classes, subjects, teachers, years] = await Promise.all([
      getJson('/departments'), getJson('/classes'), getJson('/subjects'), getJson('/teachers'), getJson('/academic-years')
    ]);
    fill(el('rp-department'), 'All departments', departments.map(d => ({ value: String(d.id), label: d.name })));
    fill(el('rp-class'), 'All classes', classes.map(c => ({ value: String(c.id), label: `${c.department_name || ''} Year ${c.year} Section ${c.section}`.trim() })));
    fill(el('rp-subject'), 'All subjects', subjects.map(s => ({ value: String(s.id), label: `${s.subject_code} ${s.subject_name}` })));
    fill(el('rp-teacher'), 'All teachers', teachers.map(t => ({ value: String(t.id), label: `${t.employee_id} ${t.full_name}` })));
    fill(el('rp-year'), 'Choose a year', years.map(y => ({ value: y.name, label: y.name + (y.start_date ? '' : ' (dates not set)') })));
  }

  function renderReport(report) {
    el('rp-title').textContent = report.title;
    el('rp-filters').innerHTML = report.filters.map(line => escapeHtml(line)).join('<br>') + (report.note ? `<br><em>${escapeHtml(report.note)}</em>` : '');
    const t = report.totals;
    el('rp-totals').innerHTML =
      statCardHtml('Present', t.present) + statCardHtml('Absent', t.absent) +
      statCardHtml('Total', t.total) + statCardHtml('Attendance', pctText(t.percentage));

    const results = el('rp-results');
    results.className = '';
    if (report.rows.length === 0) {
      results.className = 'empty';
      results.textContent = 'No attendance records match these filters.';
      return;
    }
    results.innerHTML = adminTable(report.columns.map(c => c.label), report.rows.map(row =>
      `<tr>${report.columns.map(c => {
        const value = c.key === 'percentage' ? pctText(row.percentage) : row[c.key];
        return `<td>${escapeHtml(value === null || value === undefined ? '' : value)}</td>`;
      }).join('')}</tr>`).join(''));
  }

  function statCardHtml(label, value) {
    return `<div class="card stat"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value)}</div></div>`;
  }

  async function show() {
    const type = el('rp-type').value;
    showMsg('', false);
    try {
      const report = await getJson(`/admin/reports/${type}?${reportQuery()}`);
      renderReport(report);
    } catch (error) {
      showMsg(error.message, true);
    }
  }

  // Checks the report first (so a clear message shows if it cannot be made), then downloads the same report
  async function download(format) {
    const type = el('rp-type').value;
    const query = reportQuery();
    showMsg('Preparing the download...', false);
    try {
      await getJson(`/admin/reports/${type}?${query}`);
      const link = document.createElement('a');
      link.href = `${base}/admin/reports/${type}/${format}?${query}`;
      link.download = '';
      document.body.appendChild(link);
      link.click();
      link.remove();
      showMsg(`Your ${format === 'pdf' ? 'PDF' : 'Excel'} file is downloading.`, false);
    } catch (error) {
      showMsg(error.message, true);
    }
  }

  el('rp-show').addEventListener('click', show);
  el('rp-pdf').addEventListener('click', () => download('pdf'));
  el('rp-xlsx').addEventListener('click', () => download('xlsx'));
  el('rp-clear').addEventListener('click', () => {
    ['rp-department', 'rp-class', 'rp-year-of-study', 'rp-subject', 'rp-teacher'].forEach(id => { el(id).value = ''; });
    ['rp-section', 'rp-from', 'rp-to', 'rp-q'].forEach(id => { el(id).value = ''; });
    el('rp-below').checked = false;
  });

  loadOptions().catch(error => showMsg('Could not load the filter lists: ' + error.message, true));
}

function calendarPage() {

  const now = new Date();

  const year = now.getFullYear();
  const month = now.getMonth();

  const monthName = now.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  const firstWeekday = new Date(year, month, 1).getDay();

  const daysInMonth = new Date(year, month + 1, 0).getDate();

  let cells = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    .map(d => `<div class="cal-head">${d}</div>`)
    .join('');

  for (let i = 0; i < firstWeekday; i++) {
    cells += '<div></div>';
  }

  for (let d = 1; d <= daysInMonth; d++) {

    cells += `
      <button class="day" data-day="${d}">
        ${d}
      </button>
    `;

  }

  return shell('student', 'Monthly Attendance Calendar', '/calendar', `

    <div class="card">

      <h2>${monthName}</h2>

      <div class="legend">

        <span class="lg-present">Present</span>
        <span class="lg-absent">Absent</span>
        <span class="lg-holiday">Holiday</span>
        <span class="lg-unmarked">Not yet marked</span>

      </div>

      <div class="cal-grid">
        ${cells}
      </div>

      <div
        id="day-detail"
        class="result-box"
        style="display:none">
      </div>

    </div>

  `);
}

// ---------- Calendar click handler ----------

function wireCalendar() {

  const detail = document.getElementById('day-detail');

  if (!detail) return;

  document.querySelectorAll('.day').forEach(btn => {

    btn.addEventListener('click', () => {

      detail.style.display = 'block';

      detail.innerHTML = `
        <p><strong>Day ${btn.dataset.day}</strong></p>

        <p>
          No attendance has been marked for this date yet.
          Records appear here once the database is connected.
        </p>
      `;

    });

  });

}

// ---------- Smart attendance calculator ----------

function calculatorPage() {

  return shell('student', 'Smart Attendance Calculator', '/calculator', `

    <div class="grid grid-2">

      <div class="card">

        <h2>Your current numbers</h2>

        <p>
          Type your numbers here.
          They are not saved and do not change official records.
        </p>

        <div class="field">

          <label for="c-attended">
            Classes attended so far
          </label>

          <input
            id="c-attended"
            type="number"
            min="0"
            placeholder="e.g. 85"
          />

        </div>

        <div class="field">

          <label for="c-conducted">
            Total working classes so far
          </label>

          <input
            id="c-conducted"
            type="number"
            min="0"
            placeholder="e.g. 100"
          />

        </div>

        <div class="field">

          <label for="c-target">
            Target attendance
          </label>

          <select id="c-target">

            <option value="60">60% (minimum)</option>

            <option value="75" selected>
              75% (good)
            </option>

            <option value="85">
              85% (excellent)
            </option>

          </select>

        </div>

        <button class="btn" id="c-calc">
          Calculate
        </button>

        <div id="c-result"></div>

      </div>

      <div class="card">

        <h2>Live simulator</h2>

        <p>
          Plan future classes.
          Predictions assume they are future working classes.
        </p>

        <div class="field">

          <label for="s-attend">
            Classes I plan to attend
          </label>

          <input
            id="s-attend"
            type="number"
            min="0"
            value="0"
          />

        </div>

        <div class="field">

          <label for="s-miss">
            Classes I might miss
          </label>

          <input
            id="s-miss"
            type="number"
            min="0"
            value="0"
          />

        </div>

        <button class="btn btn-light" id="s-calc">
          Predict
        </button>

        <div id="s-result"></div>

      </div>

    </div>

  `);
}

// ---------- Calculator behaviour ----------

function wireCalculator() {

  const calc = window.AttendanceCalc;

  if (!calc) {
    console.error('AttendanceCalc is not loaded.');
    return;
  }

  const readInt = id => {

    const v = document.getElementById(id).value;

    return v === '' ? null : Number(v);

  };

  document.getElementById('c-calc').addEventListener('click', () => {

    const attended = readInt('c-attended');

    const conducted = readInt('c-conducted');

    const target = Number(document.getElementById('c-target').value);

    const out = document.getElementById('c-result');

    if (attended === null || conducted === null) {

      out.innerHTML = `
        <div class="result-box">
          <p>Please enter both numbers.</p>
        </div>
      `;

      return;
    }

    if (
      !Number.isInteger(attended) ||
      !Number.isInteger(conducted) ||
      attended > conducted ||
      attended < 0 ||
      conducted <= 0
    ) {

      out.innerHTML = `
        <div class="result-box">
          <p>
            Enter valid whole numbers.
            Attended classes cannot be more than total classes,
            and total must be above zero.
          </p>
        </div>
      `;

      return;
    }

    const s = calc.targetSummary(attended, conducted, target);

    const pctText = s.currentPct === null
      ? '—'
      : s.currentPct.toFixed(2) + '%';

    let advice;

    if (s.meets) {

      advice = `
        <p>
          You can miss about
          <strong>${s.maxMissable}</strong>
          upcoming classes and still stay at or above ${target}%.
        </p>
      `;

    } else {

      advice = `
        <p>
          You need to attend the next
          <strong>${s.classesNeeded}</strong>
          consecutive classes without absence
          to reach ${target}%.
        </p>
      `;

    }

    out.innerHTML = `
      <div class="result-box">

        <p>
          Your current attendance is
          <strong>${pctText}</strong>.
        </p>

        ${advice}

      </div>
    `;

  });

  document.getElementById('s-calc').addEventListener('click', () => {

    const attended = readInt('c-attended');

    const conducted = readInt('c-conducted');

    const plannedAttend = Number(
      document.getElementById('s-attend').value
    );

    const plannedMiss = Number(
      document.getElementById('s-miss').value
    );

    const out = document.getElementById('s-result');

    if (
      attended === null ||
      conducted === null
    ) {

      out.innerHTML = `
        <div class="result-box">
          <p>Enter your current numbers on the left first.</p>
        </div>
      `;

      return;
    }

    if (
      !Number.isInteger(attended) ||
      !Number.isInteger(conducted) ||
      attended < 0 ||
      conducted <= 0 ||
      attended > conducted ||
      !Number.isInteger(plannedAttend) ||
      !Number.isInteger(plannedMiss) ||
      plannedAttend < 0 ||
      plannedMiss < 0
    ) {

      out.innerHTML = `
        <div class="result-box">
          <p>Please enter valid whole numbers.</p>
        </div>
      `;

      return;
    }

    const predicted = calc.predict(
      attended,
      conducted,
      plannedAttend,
      plannedMiss
    );

    const text = predicted === null
      ? '—'
      : predicted.toFixed(2) + '%';

    out.innerHTML = `
      <div class="result-box">

        <p>
          Predicted attendance:
          <strong>${text}</strong>
        </p>

        <p>
          Assumes your planned classes are future working classes.
          Official records are not changed.
        </p>

      </div>
    `;

  });

}

// ============================================================
// ADMIN MANAGEMENT
// DEPARTMENTS AND STUDENTS
// ============================================================

// ---------- Management page ----------


function managementPage() {

  return shell('admin', 'Department and Student Management', '/management', `

    <div class="grid grid-2">

      <div class="card">

        <h2>Add department</h2>

        <div class="field">
          <label for="d-name">Department name</label>
          <input id="d-name" type="text"
            placeholder="e.g. Computer Science" />
        </div>

        <button class="btn" id="d-save">Save department</button>

        <div id="d-msg" class="note"
          style="display:none;margin-top:14px"></div>

      </div>

      <div class="card">

        <h2>Add student</h2>

        <div class="field">
          <label for="st-reg">Register number</label>
          <input id="st-reg" type="text"
            placeholder="Enter register number" />
        </div>

        <div class="field">
          <label for="st-name">Student name</label>
          <input id="st-name" type="text"
            placeholder="Enter student name" />
        </div>

        <div class="field">
          <label for="st-dob">Date of birth</label>
          <input id="st-dob" type="date" />
        </div>

        <div class="field">
          <label for="st-department">Department</label>
          <select id="st-department">
            <option value="">Loading departments...</option>
          </select>
        </div>

        <div class="field">
          <label for="st-academic-year">Academic year</label>
          <select id="st-academic-year">
            <option value="">Select academic year</option>
            
            
            
          </select>
        </div>

        <div class="field">
          <label for="st-year">Year of study</label>
          <select id="st-year">
            <option value="">Select year</option>
            <option value="1">1st Year</option>
            <option value="2">2nd Year</option>
            <option value="3">3rd Year</option>
          </select>
        </div>

         <div class="field">
  <label for="st-section">Section</label>
          <select id="st-section">
            <option value="">Select section</option>
            <option value="A">Section A</option>
            <option value="B">Section B</option>
            <option value="C">Section C</option>
          </select>
        </div>

        <button class="btn" id="st-save">Save student</button>

        <div id="st-msg" class="note"
          style="display:none;margin-top:14px"></div>

      </div>

    </div>

    <div class="card">
      <h2>Departments</h2>
      <div id="departments-list" class="empty">
        Loading departments...
      </div>
    </div>

    <div class="card">
      <h2>Students</h2>

      <div class="grid grid-4">
        <div class="field">
          <label for="st-search">Search by name or register number</label>
          <input id="st-search" type="text"
            placeholder="Type a name or register number" />
        </div>

        <div class="field">
          <label for="st-filter-department">Department</label>
          <select id="st-filter-department">
            <option value="">All departments</option>
          </select>
        </div>

        <div class="field">
          <label for="st-filter-academic-year">Academic year</label>
          <select id="st-filter-academic-year">
            <option value="">All academic years</option>
          </select>
        </div>

        <div class="field">
          <label for="st-filter-year">Year of study</label>
          <select id="st-filter-year">
            <option value="">All years</option>
            <option value="1">Year 1</option>
            <option value="2">Year 2</option>
            <option value="3">Year 3</option>
            <option value="4">Year 4</option>
            <option value="5">Year 5</option>
            <option value="6">Year 6</option>
          </select>
        </div>

        <div class="field">
          <label for="st-filter-section">Section</label>
          <select id="st-filter-section">
            <option value="">All sections</option>
          </select>
        </div>
      </div>

      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px">
        <button class="btn btn-light" id="st-filter-clear" type="button">Clear filters</button>
        <span id="st-filter-count" style="font-size:14px;color:var(--muted)"></span>
      </div>

      <div id="students-list" class="empty">
        Loading students...
      </div>
    </div>

<!-- EDIT STUDENT MODAL -->
<div id="edit-student-modal" class="modal" style="display:none;">
  <div class="modal-content">
    <h2>Edit Student Details</h2>

    <form id="edit-student-form">
      <label>Register Number</label>
      <input type="text" id="edit-register-number" required>

      <label>Student Name</label>
      <input type="text" id="edit-full-name" required>

      <label>Date of Birth</label>
      <input type="date" id="edit-dob">

      <div class="field">
    <label for="edit-academic-year">Academic Year</label>
    <select id="edit-academic-year" required>
        <option value="">Select academic year</option>
        
        
        
    </select>
</div>

<div class="field">
    <label for="edit-year">Year of Study</label>
    <select id="edit-year" required>
        <option value="">Select year</option>
        <option value="1">Year 1</option>
        <option value="2">Year 2</option>
        <option value="3">Year 3</option>
    </select>
</div>
      <label>Section</label>
      <select id="edit-section" required>
        <option value="">Select section</option>
        <option value="A">Section A</option>
        <option value="B">Section B</option>
        <option value="C">Section C</option>
      </select>

      <label>Department</label>
      <select id="edit-department" required></select>

      <div id="edit-msg" class="note"
        style="display:none;margin-top:14px"></div>

      <div class="edit-actions">
        <button type="submit">Update Student</button>
        <button type="button" id="edit-cancel-btn">Cancel</button>
      </div>
    </form>
  </div>
</div>

  `);
  
}


// ============================================================
// MANAGEMENT FUNCTIONALITY
// ============================================================


function wireManagement() {

  // Department elements
  const departmentSaveBtn = document.getElementById('d-save');
  const departmentInput = document.getElementById('d-name');
  const departmentMsg = document.getElementById('d-msg');
  const departmentList = document.getElementById('departments-list');

  // Student elements
  const studentSaveBtn = document.getElementById('st-save');
  const studentRegInput = document.getElementById('st-reg');
  const studentNameInput = document.getElementById('st-name');
  const studentDobInput = document.getElementById('st-dob');
  const studentDepartment = document.getElementById('st-department');
  const studentAcademicYear = document.getElementById('st-academic-year');
  const studentYear = document.getElementById('st-year');
  const studentSection = document.getElementById('st-section');
  const studentMsg = document.getElementById('st-msg');
  const studentList = document.getElementById('students-list');

  // Search and filter elements
  const searchInput = document.getElementById('st-search');
  const filterDepartment = document.getElementById('st-filter-department');
  const filterAcademicYear = document.getElementById('st-filter-academic-year');
  const filterYear = document.getElementById('st-filter-year');
  const filterSection = document.getElementById('st-filter-section');
  const filterClearBtn = document.getElementById('st-filter-clear');
  const filterCount = document.getElementById('st-filter-count');

  // Check required elements
  if (
    !departmentSaveBtn || !departmentInput ||
    !departmentMsg || !departmentList ||
    !studentSaveBtn || !studentRegInput ||
    !studentNameInput || !studentDobInput ||
    !studentDepartment || !studentAcademicYear ||
    !studentYear || !studentSection ||
    !studentMsg || !studentList ||
    !searchInput || !filterDepartment || !filterAcademicYear ||
    !filterYear || !filterSection || !filterClearBtn || !filterCount
  ) {
    console.error('Management page elements are missing.');
    return;
  }

  let departmentsData = [];
  let allStudents = [];

  // Display message
  function showMessage(element, message) {
    element.textContent = message;
    element.style.display = 'block';
  }

  // ---------- Student form validation (used by Add and Edit) ----------

  function getTodayString() {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${month}-${day}`;
  }

  // Accepts only a real calendar date in YYYY-MM-DD format
  function isValidDateString(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
  }

  // Returns an error message, or null when every field is valid
  function validateStudentFields(fields) {
    if (!fields.register_number) return 'Please enter the register number.';
    if (!fields.full_name) return 'Please enter the student name.';
    if (!fields.date_of_birth) return 'Please enter the date of birth.';
    if (!isValidDateString(fields.date_of_birth)) return 'Date of birth must be a valid date.';
    if (fields.date_of_birth > getTodayString()) return 'Date of birth cannot be in the future.';
    if (!fields.department_id) return 'Please select a department.';
    if (!fields.academic_year) return 'Please select an academic year.';
    if (!fields.year) return 'Please select the year of study.';
    if (!fields.section) return 'Please select a section.';
    return null;
  }
async function loadDepartments() {
    try {
        const response = await fetch('/departments');

        if (!response.ok) {
            throw new Error('Could not load departments');
        }

        departmentsData = await response.json();
        populateStudentFilterOptions();

        departmentList.replaceChildren();
        studentDepartment.replaceChildren();

        const defaultOption = document.createElement('option');
        defaultOption.value = '';
        defaultOption.textContent = 'Select department';
        studentDepartment.appendChild(defaultOption);

        departmentsData.forEach(department => {
            const option = document.createElement('option');
            option.value = department.id;
            option.textContent = department.name;
            studentDepartment.appendChild(option);
        });

        const ul = document.createElement('ul');

        departmentsData.forEach(department => {
            const li = document.createElement('li');
            li.textContent = department.name;
            ul.appendChild(li);
        });

        departmentList.appendChild(ul);

    } catch (error) {
        departmentList.textContent = 'Unable to load departments.';
        console.error('Department loading error:', error);
    }
}

  // SAVE DEPARTMENT
  departmentSaveBtn.addEventListener('click', async () => {

    const name = departmentInput.value.trim();

    if (!name) {
      showMessage(departmentMsg, 'Please enter a department name.');
      return;
    }

    departmentSaveBtn.disabled = true;
    showMessage(departmentMsg, 'Saving department...');

    try {
      const response = await fetch(
        '/departments',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ name })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to save department');
      }

      showMessage(departmentMsg, 'Department saved successfully!');
      departmentInput.value = '';

      await loadDepartments();

    } catch (error) {
      showMessage(departmentMsg, error.message);
      console.error('Department saving error:', error);

    } finally {
      departmentSaveBtn.disabled = false;
    }
  });



// SAVE NEW STUDENT (Add Student form)
  studentSaveBtn.addEventListener('click', async () => {

    const fields = {
      register_number: studentRegInput.value.trim(),
      full_name: studentNameInput.value.trim(),
      date_of_birth: studentDobInput.value,
      department_id: studentDepartment.value,
      academic_year: studentAcademicYear.value,
      year: studentYear.value,
      section: studentSection.value
    };

    const validationError = validateStudentFields(fields);

    if (validationError) {
      showMessage(studentMsg, validationError);
      return;
    }

    const { register_number, full_name, date_of_birth, department_id,
      academic_year, year, section } = fields;

    studentSaveBtn.disabled = true;
    showMessage(studentMsg, 'Saving student...');

    try {
      const response = await fetch(
        '/students',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            register_number,
            full_name,
            date_of_birth,
            department_id: Number(department_id),
            academic_year,
            year: Number(year),
            section
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Failed to add student');
      }

      showMessage(studentMsg, 'Student added successfully!');

      studentRegInput.value = '';
      studentNameInput.value = '';
      studentDobInput.value = '';
      studentDepartment.value = '';
      studentAcademicYear.value = '';
      studentYear.value = '';
      studentSection.value = '';

      await loadStudents();

    } catch (error) {
      showMessage(studentMsg, error.message);
      console.error('Student saving error:', error);

    } finally {
      studentSaveBtn.disabled = false;
    }
  });

let editingStudentId = null;

function editStudent(student) {
    editingStudentId = student.id;

    document.getElementById('edit-msg').style.display = 'none';

    document.getElementById('edit-register-number').value =
        student.register_number || '';

    document.getElementById('edit-full-name').value =
        student.full_name || '';

    document.getElementById('edit-dob').value =
        student.date_of_birth
            ? student.date_of_birth.substring(0, 10)
            : '';

    document.getElementById('edit-academic-year').value =
        student.academic_year || '';

    document.getElementById('edit-year').value =
        student.year || '';

    document.getElementById('edit-section').value =
        student.section || '';

    const departmentSelect =
        document.getElementById('edit-department');

    departmentSelect.innerHTML = '';

    departmentsData.forEach(department => {
        const option = document.createElement('option');
        option.value = department.id;
        option.textContent = department.name;

        departmentSelect.appendChild(option);
    });

    departmentSelect.value = student.department_id;

    document.getElementById('edit-student-modal').style.display =
        'flex';
}

// Close edit form
document.getElementById('edit-cancel-btn')
    .addEventListener('click', () => {
        document.getElementById('edit-student-modal')
            .style.display = 'none';
    });

// Save edited student
document.getElementById('edit-student-form')
    .addEventListener('submit', async function(event) {
        event.preventDefault();

        const editMsg = document.getElementById('edit-msg');

        const editFields = {
            register_number:
                document.getElementById('edit-register-number').value.trim(),
            full_name:
                document.getElementById('edit-full-name').value.trim(),
            date_of_birth:
                document.getElementById('edit-dob').value,
            academic_year:
                document.getElementById('edit-academic-year').value,
            year:
                document.getElementById('edit-year').value,
            section:
                document.getElementById('edit-section').value,
            department_id:
                document.getElementById('edit-department').value
        };

        const editError = validateStudentFields(editFields);

        if (editError) {
            showMessage(editMsg, editError);
            return;
        }

        editMsg.style.display = 'none';

        try {
            const response = await fetch(
                `/students/${editingStudentId}`,
                {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        register_number:
                            document.getElementById('edit-register-number').value.trim(),

                        full_name:
                            document.getElementById('edit-full-name').value.trim(),

                        date_of_birth:
                            editFields.date_of_birth,

                        academic_year:
                            document.getElementById('edit-academic-year').value.trim(),

                        year: Number(
                            document.getElementById('edit-year').value
                        ),

                        section:
                            document.getElementById('edit-section').value,

                        department_id: Number(
                            document.getElementById('edit-department').value
                        )
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.message || 'Student update failed'
                );
            }

            alert('Student updated successfully!');

            document.getElementById('edit-student-modal')
                .style.display = 'none';

            await loadStudents();

        } catch (error) {
            alert(error.message);
            console.error('Student update error:', error);
        }
    });


  // ---------- SEARCH AND FILTERS ----------

  // Fill a dropdown while keeping the current choice if it still exists
  function fillFilterSelect(select, allLabel, options) {
    const previous = select.value;
    select.replaceChildren();

    const allOption = document.createElement('option');
    allOption.value = '';
    allOption.textContent = allLabel;
    select.appendChild(allOption);

    options.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    });

    select.value = options.some(item => item.value === previous)
      ? previous
      : '';
  }

  function populateStudentFilterOptions() {
    fillFilterSelect(
      filterDepartment,
      'All departments',
      departmentsData.map(department => ({
        value: String(department.id),
        label: department.name
      }))
    );

    const academicYears = [
      ...new Set(allStudents.map(s => s.academic_year).filter(Boolean))
    ].sort();

    fillFilterSelect(
      filterAcademicYear,
      'All academic years',
      academicYears.map(year => ({ value: year, label: year }))
    );

    const sections = [
      ...new Set(allStudents.map(s => s.section).filter(Boolean))
    ].sort();

    fillFilterSelect(
      filterSection,
      'All sections',
      sections.map(section => ({ value: section, label: section }))
    );
  }

  // Returns only the students that match every active search and filter
  function getFilteredStudents() {
    const searchText = searchInput.value.trim().toLowerCase();
    const department = filterDepartment.value;
    const academicYear = filterAcademicYear.value;
    const year = filterYear.value;
    const section = filterSection.value;

    return allStudents.filter(student => {
      if (searchText) {
        const name = String(student.full_name || '').toLowerCase();
        const registerNumber = String(student.register_number || '').toLowerCase();

        if (!name.includes(searchText) && !registerNumber.includes(searchText)) {
          return false;
        }
      }

      if (department && String(student.department_id) !== department) {
        return false;
      }

      if (academicYear && student.academic_year !== academicYear) {
        return false;
      }

      if (year && String(student.year) !== year) {
        return false;
      }

      if (section && student.section !== section) {
        return false;
      }

      return true;
    });
  }

  function updateFilterCount(shownCount) {
    const total = allStudents.length;
    filterCount.textContent = total === 0
      ? ''
      : `Showing ${shownCount} of ${total} students`;
  }

  // Attach search and filter listeners once per page load
  function wireStudentFilters() {
    searchInput.addEventListener('input', () => renderStudents());

    [filterDepartment, filterAcademicYear, filterYear, filterSection]
      .forEach(select => {
        select.addEventListener('change', () => renderStudents());
      });

    filterClearBtn.addEventListener('click', () => {
      searchInput.value = '';
      filterDepartment.value = '';
      filterAcademicYear.value = '';
      filterYear.value = '';
      filterSection.value = '';
      renderStudents();
    });
  }

  // LOAD STUDENTS (fetches from the database, then shows them with the current filters)
  async function loadStudents() {
    try {
      const response = await fetch('/students');

      if (!response.ok) {
        throw new Error('Could not load students');
      }

      allStudents = await response.json();
      populateStudentFilterOptions();
      renderStudents();

    } catch (error) {
      studentList.textContent = 'Unable to load students. Check your backend.';
      console.error('Student loading error:', error);
    }
  }

  // RENDER STUDENTS (table built from the filtered list)
  function renderStudents() {
    try {
      const students = getFilteredStudents();
      studentList.replaceChildren();
      updateFilterCount(students.length);

      if (allStudents.length === 0) {
        studentList.textContent = 'No students added yet.';
        return;
      }

      if (students.length === 0) {
        studentList.textContent = 'No students found.';
        return;
      }

      const table = document.createElement('table');
      table.style.width = '100%';
      table.style.borderCollapse = 'collapse';

      const headers = [
        'Register Number',
        'Student Name',
        'Department',
        'Academic Year',
        'Year',
        'Section',
        'DOB',
        'Actions'
      ];

      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');

      headers.forEach(header => {
        const th = document.createElement('th');
        th.textContent = header;
        th.style.padding = '10px';
        th.style.textAlign = 'left';
        headerRow.appendChild(th);
      });

      thead.appendChild(headerRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');

      students.forEach(student => {
        const row = document.createElement('tr');

        const department = departmentsData.find(
          item => Number(item.id) === Number(student.department_id)
        );

        const values = [
          student.register_number,
          student.full_name,
          department ? department.name : 'Not assigned',
          student.academic_year || 'Not assigned',
          student.year ? student.year + ' Year' : 'Not assigned',
          student.section || 'Not assigned',
          student.date_of_birth || 'Not provided'
        ];

        values.forEach(value => {
          const td = document.createElement('td');
          td.textContent = value;
          td.style.padding = '10px';
          row.appendChild(td);
        });

        // ACTION BUTTONS
        const actionCell = document.createElement('td');
        actionCell.style.padding = '10px';

        const editBtn = document.createElement('button');
        editBtn.textContent = 'Edit';
        editBtn.style.marginRight = '8px';

        editBtn.addEventListener('click', () => {
          editStudent(student);
        });

        const deleteBtn = document.createElement('button');
        deleteBtn.textContent = 'Delete';

        deleteBtn.addEventListener('click', async () => {
          const confirmed = confirm(
            `Are you sure you want to delete ${student.full_name}?`
          );

          if (!confirmed) return;

          try {
            const deleteResponse = await fetch(
              `/students/${student.id}`,
              { method: 'DELETE' }
            );

            const result = await deleteResponse.json();

            if (!deleteResponse.ok) {
              throw new Error(result.message || 'Delete failed');
            }

            alert('Student deleted successfully!');
            await loadStudents();

          } catch (error) {
            alert(error.message);
            console.error('Delete error:', error);
          }
        });

        actionCell.appendChild(editBtn);
        actionCell.appendChild(deleteBtn);
        row.appendChild(actionCell);

        tbody.appendChild(row);
      });

      table.appendChild(tbody);

      const wrapper = document.createElement('div');
      wrapper.style.overflowX = 'auto';
      wrapper.appendChild(table);

      studentList.appendChild(wrapper);

   } catch (error) {
    studentList.textContent =
      'Unable to load students. Check your backend.';

    console.error('Student loading error:', error);
  }
}
  

  // ACADEMIC YEAR OPTIONS (loaded from the database; current year is pre-selected)
  async function loadAcademicYearOptions() {
    const selects = [studentAcademicYear, document.getElementById('edit-academic-year')];

    try {
      const response = await fetch('/academic-years');
      if (!response.ok) throw new Error('Could not load academic years');
      const years = await response.json();
      const current = years.find(year => year.is_current);

      selects.forEach(select => {
        if (!select) return;
        const previous = select.value;
        select.replaceChildren();

        const first = document.createElement('option');
        first.value = '';
        first.textContent = years.length
          ? 'Select academic year'
          : 'No academic years yet - add one on the Academic Years page';
        select.appendChild(first);

        years.forEach(year => {
          const option = document.createElement('option');
          option.value = year.name;
          option.textContent = year.is_current ? `${year.name} (current)` : year.name;
          select.appendChild(option);
        });

        select.value = previous || (current ? current.name : '');
      });
    } catch (error) {
      console.error('Academic year options error:', error);
    }
  }

  // INITIAL LOADING
  async function initializeManagement() {
    await loadDepartments();
    await loadAcademicYearOptions();
    await loadStudents();
  }

  wireStudentFilters();
  initializeManagement();
    
}



// ============================================================
// ROUTING
// ============================================================

const routes = {

  '/': () => landingPage(),
  '/preview': () => previewPage(),

  '/student-login': () => loginPage(
    'Student Login',
    [
      {
        id: 'reg',
        label: 'Register number',
        type: 'text',
        placeholder: 'e.g. 21CS001'
      },
      {
        id: 'dob',
        label: 'Date of birth',
        type: 'date',
        placeholder: ''
      }
    ],
    '#/student'
  ),

  '/teacher-login': () => loginPage(
    'Teacher Login',
    [
      {
        id: 'tid',
        label: 'Login email',
        type: 'text',
        placeholder: 'name@example.com'
      },
      {
        id: 'pw',
        label: 'Password',
        type: 'password',
        placeholder: ''
      }
    ],
    '#/teacher'
  ),

  '/admin-login': () => loginPage(
    'Admin Login',
    [
      {
        id: 'email',
        label: 'Admin email',
        type: 'email',
        placeholder: 'admin@example.com'
      },
      {
        id: 'pw',
        label: 'Password',
        type: 'password',
        placeholder: ''
      }
    ],
    '#/admin'
  ),

  '/student': () => studentDashboard(),

  '/teacher': () => teacherDashboard(),

  '/admin': () => adminDashboard(),

  '/calendar': () => calendarPage(),

  '/calculator': () => calculatorPage(),

  '/management': () => managementPage(),

  '/academic-years': () => crudPage('/academic-years'),
  '/departments': () => crudPage('/departments'),
  '/classes': () => crudPage('/classes'),
  '/subjects': () => crudPage('/subjects'),
  '/teachers': () => crudPage('/teachers'),
  '/teacher-assignments': () => crudPage('/teacher-assignments'),
  '/attendance': () => attendancePage(),
  '/reports': () => reportsPage()

};


// ============================================================
// PHASES 3-7: MANAGEMENT PAGES (academic years, departments,
// classes, subjects, teachers, teacher assignments)
// One shared page builder is driven by the configuration below.
// ============================================================

const crudYearOptions = [1, 2, 3, 4, 5, 6].map(number => ({
  value: String(number),
  label: `Year ${number}`
}));

const crudPages = {

  '/academic-years': {
    title: 'Academic Years',
    intro: 'Enter the start and end date of each academic year. Choose one as current: new student registrations use the current year by default.',
    endpoint: '/academic-years',
    itemName: 'academic year',
    pluralName: 'academic years',
    label: row => row.name,
    fields: [
      { name: 'name', label: 'Name (for example 2026-2027)', type: 'text', required: true, maxLength: 50 },
      { name: 'start_date', label: 'Start date', type: 'date', required: true },
      { name: 'end_date', label: 'End date', type: 'date', required: true }
    ],
    columns: [
      { label: 'Name', get: row => row.name },
      { label: 'Start date', get: row => row.start_date || 'Not set' },
      { label: 'End date', get: row => row.end_date || 'Not set' },
      { label: 'Students', get: row => row.student_count },
      { label: 'Status', get: row => (row.is_current ? 'Current' : '') }
    ],
    rowActions: [
      {
        label: 'Set as current',
        visible: row => !row.is_current,
        request: row => ({ method: 'PUT', url: `/academic-years/${row.id}/current` })
      }
    ]
  },

  '/departments': {
    title: 'Departments',
    intro: 'Departments are used by students, teachers, subjects and classes. A department that is still in use cannot be deleted.',
    endpoint: '/departments',
    itemName: 'department',
    pluralName: 'departments',
    label: row => row.name,
    fields: [
      { name: 'name', label: 'Department name', type: 'text', required: true, maxLength: 100, placeholder: 'e.g. Computer Science' }
    ],
    columns: [
      { label: 'Name', get: row => row.name }
    ]
  },

  '/classes': {
    title: 'Classes and Sections',
    intro: 'A class is a department, a year of study and a section. Students belong to a class when their department, year and section match it.',
    endpoint: '/classes',
    itemName: 'class',
    pluralName: 'classes',
    label: row => `${row.department_name} Year ${row.year} Section ${row.section}`,
    filters: [
      { name: 'department_id', label: 'Department', type: 'select', source: '/departments', value: 'id', text: 'name', allLabel: 'All departments' },
      { name: 'year', label: 'Year', type: 'select', options: crudYearOptions, allLabel: 'All years' },
      { name: 'section', label: 'Section', type: 'text', placeholder: 'e.g. A' }
    ],
    fields: [
      { name: 'department_id', label: 'Department', type: 'select', required: true, source: '/departments', value: 'id', text: 'name', placeholder: 'Select department' },
      { name: 'year', label: 'Year of study', type: 'select', required: true, options: crudYearOptions, placeholder: 'Select year' },
      { name: 'section', label: 'Section (for example A, B or C)', type: 'text', required: true, maxLength: 5, placeholder: 'e.g. A' }
    ],
    columns: [
      { label: 'Department', get: row => row.department_name || 'Not set' },
      { label: 'Year', get: row => `Year ${row.year}` },
      { label: 'Section', get: row => row.section },
      { label: 'Students', get: row => row.student_count }
    ]
  },

  '/subjects': {
    title: 'Subjects',
    intro: 'Each subject belongs to one department. The subject code must be unique within its department.',
    endpoint: '/subjects',
    itemName: 'subject',
    pluralName: 'subjects',
    label: row => `${row.subject_code} ${row.subject_name}`,
    filters: [
      { name: 'department_id', label: 'Department', type: 'select', source: '/departments', value: 'id', text: 'name', allLabel: 'All departments' }
    ],
    fields: [
      { name: 'department_id', label: 'Department', type: 'select', required: true, source: '/departments', value: 'id', text: 'name', placeholder: 'Select department' },
      { name: 'subject_code', label: 'Subject code', type: 'text', required: true, maxLength: 20, placeholder: 'e.g. CS101' },
      { name: 'subject_name', label: 'Subject name', type: 'text', required: true, maxLength: 100, placeholder: 'e.g. Programming Basics' }
    ],
    columns: [
      { label: 'Department', get: row => row.department_name || 'Not set' },
      { label: 'Code', get: row => row.subject_code },
      { label: 'Name', get: row => row.subject_name }
    ]
  },

  '/teachers': {
    title: 'Teachers',
    intro: 'Create a teacher with a login account. Passwords are stored only as secure hashes. When editing, leave the password blank to keep the current one.',
    endpoint: '/teachers',
    itemName: 'teacher',
    pluralName: 'teachers',
    label: row => `${row.employee_id} ${row.full_name}`,
    fields: [
      { name: 'employee_id', label: 'Employee ID', type: 'text', required: true, maxLength: 20, placeholder: 'e.g. T-101' },
      { name: 'full_name', label: 'Full name', type: 'text', required: true, maxLength: 100 },
      { name: 'department_id', label: 'Department', type: 'select', required: true, source: '/departments', value: 'id', text: 'name', placeholder: 'Select department' },
      { name: 'email', label: 'Login email', type: 'email', required: true, maxLength: 254 },
      { name: 'password', label: 'Login password (at least 8 characters)', type: 'password', required: 'create', maxLength: 72 }
    ],
    columns: [
      { label: 'Employee ID', get: row => row.employee_id },
      { label: 'Name', get: row => row.full_name },
      { label: 'Department', get: row => row.department_name || 'Not set' },
      { label: 'Login email', get: row => row.email || 'No account' },
      { label: 'Assignments', get: row => row.assignment_count }
    ]
  },

  '/teacher-assignments': {
    title: 'Teacher Assignments',
    intro: 'Assign a teacher to a subject for a class. The subject and the class must belong to the same department. One teacher can have many assignments.',
    endpoint: '/teacher-assignments',
    itemName: 'assignment',
    pluralName: 'assignments',
    label: row => `${row.teacher_name} - ${row.subject_code} - Year ${row.year} ${row.section}`,
    fields: [
      { name: 'teacher_id', label: 'Teacher', type: 'select', required: true, source: '/teachers', value: 'id', text: row => `${row.employee_id} - ${row.full_name}`, placeholder: 'Select teacher' },
      { name: 'subject_id', label: 'Subject', type: 'select', required: true, source: '/subjects', value: 'id', text: row => `${row.subject_code} - ${row.subject_name} (${row.department_name || 'no department'})`, placeholder: 'Select subject' },
      { name: 'class_id', label: 'Class', type: 'select', required: true, source: '/classes', value: 'id', text: row => `${row.department_name} Year ${row.year} Section ${row.section}`, placeholder: 'Select class' }
    ],
    columns: [
      { label: 'Teacher', get: row => `${row.employee_id} ${row.teacher_name}` },
      { label: 'Subject', get: row => `${row.subject_code} ${row.subject_name}` },
      { label: 'Class', get: row => `${row.department_name} Year ${row.year} Section ${row.section}` }
    ]
  }
};

function crudTextOf(text, row) {
  return typeof text === 'function' ? text(row) : row[text];
}

function crudPage(routeKey) {
  const cfg = crudPages[routeKey];

  const filtersHtml = (cfg.filters || []).map(filter => `
      <div class="field">
        <label for="crud-filter-${filter.name}">${filter.label}</label>
        ${filter.type === 'text'
          ? `<input id="crud-filter-${filter.name}" type="text" placeholder="${filter.placeholder || ''}" />`
          : `<select id="crud-filter-${filter.name}"><option value="">${filter.allLabel || 'All'}</option></select>`}
      </div>`).join('');

  const fieldsHtml = cfg.fields.map(field => {
    const attrs = `id="crud-field-${field.name}"`;
    const control = field.type === 'select'
      ? `<select ${attrs}><option value="">${field.placeholder || 'Select'}</option></select>`
      : `<input ${attrs} type="${field.type}" ${field.maxLength ? `maxlength="${field.maxLength}"` : ''} placeholder="${field.placeholder || ''}" autocomplete="off" />`;
    return `
        <div class="field">
          <label for="crud-field-${field.name}">${field.label}</label>
          ${control}
        </div>`;
  }).join('');

  return shell('admin', cfg.title, routeKey, `

    <div class="card">
      <h2>${cfg.title}</h2>
      <p>${cfg.intro}</p>
    </div>

    <div class="card">
      <h2 id="crud-form-title">Add ${cfg.itemName}</h2>

      <form id="crud-form" novalidate>
        ${fieldsHtml}

        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" id="crud-save" type="submit">Save ${cfg.itemName}</button>
          <button class="btn btn-light" id="crud-cancel" type="button" style="display:none">Cancel edit</button>
        </div>
      </form>

      <div id="crud-message" class="note" style="display:none;margin-top:14px"></div>
    </div>

    <div class="card">
      <h2>${cfg.title} list</h2>
      ${filtersHtml ? `<div class="grid grid-4" style="margin-bottom:14px">${filtersHtml}</div>` : ''}
      <div id="crud-list" class="empty">Loading ${cfg.pluralName}...</div>
    </div>
  `);
}

function wireCrud(routeKey) {
  const cfg = crudPages[routeKey];
  const form = document.getElementById('crud-form');
  const list = document.getElementById('crud-list');
  const message = document.getElementById('crud-message');
  const saveBtn = document.getElementById('crud-save');
  const cancelBtn = document.getElementById('crud-cancel');
  const formTitle = document.getElementById('crud-form-title');

  if (!form || !list || !message || !saveBtn || !cancelBtn || !formTitle) {
    console.error('Management page elements are missing.');
    return;
  }

  const base = '';
  let editingId = null;
  let rows = [];

  function showCrudMessage(text, isError) {
    message.textContent = text;
    message.style.display = 'block';
    message.style.color = isError ? 'var(--danger)' : '';
  }

  function fieldEl(field) {
    return document.getElementById(`crud-field-${field.name}`);
  }

  async function fetchJson(path) {
    const response = await fetch(base + path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Request failed');
    return data;
  }

  function fillSelect(select, firstLabel, options) {
    const previous = select.value;
    select.replaceChildren();

    const first = document.createElement('option');
    first.value = '';
    first.textContent = firstLabel;
    select.appendChild(first);

    options.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value;
      option.textContent = item.label;
      select.appendChild(option);
    });

    select.value = options.some(item => item.value === previous) ? previous : '';
  }

  // Dropdowns come from the database (or a fixed list for year numbers)
  async function loadOptions() {
    for (const field of cfg.fields) {
      if (field.type !== 'select') continue;
      const el = fieldEl(field);
      if (field.options) {
        fillSelect(el, field.placeholder || 'Select', field.options);
      } else {
        const data = await fetchJson(field.source);
        fillSelect(el, field.placeholder || 'Select', data.map(item => ({
          value: String(item[field.value]),
          label: String(crudTextOf(field.text, item))
        })));
      }
    }

    for (const filter of cfg.filters || []) {
      if (filter.type !== 'select') continue;
      const el = document.getElementById(`crud-filter-${filter.name}`);
      if (filter.options) {
        fillSelect(el, filter.allLabel, filter.options);
      } else {
        const data = await fetchJson(filter.source);
        fillSelect(el, filter.allLabel, data.map(item => ({
          value: String(item[filter.value]),
          label: String(crudTextOf(filter.text, item))
        })));
      }
    }
  }

  function resetForm() {
    editingId = null;
    cfg.fields.forEach(field => { fieldEl(field).value = ''; });
    formTitle.textContent = `Add ${cfg.itemName}`;
    saveBtn.textContent = `Save ${cfg.itemName}`;
    cancelBtn.style.display = 'none';
  }

  function startEditing(row) {
    editingId = row.id;
    cfg.fields.forEach(field => {
      const el = fieldEl(field);
      // Passwords are never sent back to the page, so the password box starts empty
      el.value = field.type === 'password' ? '' : String(row[field.name] ?? '');
    });
    formTitle.textContent = `Edit ${cfg.itemName}`;
    saveBtn.textContent = `Update ${cfg.itemName}`;
    cancelBtn.style.display = 'inline-block';
    showCrudMessage(`Editing: ${cfg.label(row)}`, false);
  }

  async function loadList() {
    list.textContent = `Loading ${cfg.pluralName}...`;
    try {
      const params = new URLSearchParams();
      (cfg.filters || []).forEach(filter => {
        const value = document.getElementById(`crud-filter-${filter.name}`).value.trim();
        if (value) params.set(filter.name, value);
      });
      const query = params.toString();
      rows = await fetchJson(`${cfg.endpoint}${query ? '?' + query : ''}`);
      renderTable();
    } catch (error) {
      list.textContent = `Unable to load ${cfg.pluralName}. Check that the backend is running.`;
      console.error(`${cfg.itemName} loading error:`, error);
    }
  }

  function renderTable() {
    list.replaceChildren();

    if (rows.length === 0) {
      list.textContent = `No ${cfg.pluralName} found.`;
      return;
    }

    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');

    [...cfg.columns.map(column => column.label), 'Actions'].forEach(text => {
      const th = document.createElement('th');
      th.textContent = text;
      th.style.padding = '10px';
      th.style.textAlign = 'left';
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');

    rows.forEach(row => {
      const tr = document.createElement('tr');

      cfg.columns.forEach(column => {
        const td = document.createElement('td');
        td.textContent = String(column.get(row) ?? '');
        td.style.padding = '10px';
        tr.appendChild(td);
      });

      const actionCell = document.createElement('td');
      actionCell.style.padding = '10px';

      (cfg.rowActions || []).forEach(action => {
        if (action.visible && !action.visible(row)) return;
        const btn = document.createElement('button');
        btn.textContent = action.label;
        btn.style.marginRight = '8px';
        btn.addEventListener('click', () => runRowAction(action, row));
        actionCell.appendChild(btn);
      });

      const editBtn = document.createElement('button');
      editBtn.textContent = 'Edit';
      editBtn.style.marginRight = '8px';
      editBtn.addEventListener('click', () => startEditing(row));

      const deleteBtn = document.createElement('button');
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => deleteRow(row));

      actionCell.appendChild(editBtn);
      actionCell.appendChild(deleteBtn);
      tr.appendChild(actionCell);
      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    table.style.width = '100%';
    table.style.borderCollapse = 'collapse';

    const wrapper = document.createElement('div');
    wrapper.style.overflowX = 'auto';
    wrapper.appendChild(table);
    list.appendChild(wrapper);
  }

  async function runRowAction(action, row) {
    try {
      const request = action.request(row);
      const response = await fetch(base + request.url, { method: request.method });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Action failed');
      showCrudMessage(data.message, false);
      await loadList();
    } catch (error) {
      showCrudMessage(error.message, true);
      console.error(`${cfg.itemName} action error:`, error);
    }
  }

  async function deleteRow(row) {
    const confirmed = confirm(`Delete this ${cfg.itemName}: ${cfg.label(row)}? This cannot be undone.`);
    if (!confirmed) return;

    try {
      const response = await fetch(`${base}${cfg.endpoint}/${row.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Delete failed');
      if (editingId === row.id) resetForm();
      showCrudMessage(data.message, false);
      await loadList();
    } catch (error) {
      showCrudMessage(error.message, true);
      console.error(`${cfg.itemName} delete error:`, error);
    }
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();

    const body = {};
    for (const field of cfg.fields) {
      const raw = fieldEl(field).value;
      // Blank password while editing means "keep the current password"
      if (field.type === 'password' && editingId && raw === '') continue;
      body[field.name] = field.type === 'password' ? raw : raw.trim();
    }

    for (const field of cfg.fields) {
      const requiredNow = field.required === true || (field.required === 'create' && !editingId);
      if (requiredNow && !String(body[field.name] ?? '').trim()) {
        showCrudMessage(`Please fill in: ${field.label}.`, true);
        return;
      }
    }

    saveBtn.disabled = true;
    showCrudMessage('Saving...', false);

    try {
      const url = editingId ? `${base}${cfg.endpoint}/${editingId}` : `${base}${cfg.endpoint}`;
      const response = await fetch(url, {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Save failed');

      resetForm();
      showCrudMessage(data.message, false);
      await loadList();
    } catch (error) {
      showCrudMessage(error.message, true);
      console.error(`${cfg.itemName} save error:`, error);
    } finally {
      saveBtn.disabled = false;
    }
  });

  cancelBtn.addEventListener('click', () => {
    resetForm();
    message.style.display = 'none';
  });

  (cfg.filters || []).forEach(filter => {
    const el = document.getElementById(`crud-filter-${filter.name}`);
    el.addEventListener(filter.type === 'text' ? 'input' : 'change', () => loadList());
  });

  async function initialize() {
    if (!form.isConnected) return; // the access check replaced this page
    try {
      await loadOptions();
    } catch (error) {
      showCrudMessage(`Could not load dropdown options: ${error.message}`, true);
    }
    await loadList();
  }

  initialize();
}

// ============================================================
// PHASE 8: SIGN-IN, PAGE ACCESS AND SECURITY TOKEN
// ============================================================

// Adds the security token (CSRF) to every change request sent to this server
const phase8NativeFetch = window.fetch.bind(window);

function readCookie(name) {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : '';
}

window.fetch = function (url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const isOwnApi = String(url).startsWith('/');

  if (isOwnApi && method !== 'GET') {
    options = {
      ...options,
      headers: { ...(options.headers || {}), 'X-CSRF-Token': readCookie('csrf') }
    };
  }

  return phase8NativeFetch(url, { credentials: 'same-origin', ...options });
};

// Which sign-in is needed for each page
const protectedRoutes = {
  '/admin': 'admin',
  '/management': 'admin',
  '/academic-years': 'admin',
  '/departments': 'admin',
  '/classes': 'admin',
  '/subjects': 'admin',
  '/teachers': 'admin',
  '/teacher-assignments': 'admin',
  '/attendance': 'admin',
  '/reports': 'admin',
  '/teacher': 'teacher',
  '/student': 'student',
  '/calendar': 'student',
  '/calculator': 'student'
};

// Sign-in endpoints and the fields each one sends (form input id -> request field)
const loginTargets = {
  '/admin-login': {
    endpoint: '/auth/admin/login',
    redirect: '#/admin',
    fields: { email: 'email', password: 'pw' }
  },
  '/teacher-login': {
    endpoint: '/auth/teacher/login',
    redirect: '#/teacher',
    fields: { email: 'tid', password: 'pw' }
  },
  '/student-login': {
    endpoint: '/auth/student/login',
    redirect: '#/student',
    fields: { register_number: 'reg', date_of_birth: 'dob' }
  }
};

function collectLoginFields(fieldMap) {
  const body = {};
  for (const [name, id] of Object.entries(fieldMap)) {
    const raw = document.getElementById(id).value;
    const value = name === 'password' ? raw : raw.trim();
    if (!value) return null;
    body[name] = value;
  }
  return body;
}

async function signIn(route) {
  const target = loginTargets[route];
  const msg = document.getElementById('login-msg');
  const button = document.querySelector('#login-form button[type="submit"]');
  const body = collectLoginFields(target.fields);

  msg.style.display = 'block';

  if (!body) {
    msg.textContent = 'Please fill in every field.';
    return;
  }

  button.disabled = true;
  msg.textContent = 'Signing in...';

  try {
    const response = await fetch(`${target.endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await readJsonSafely(response);

    if (!response.ok) {
      throw new Error(data.message || 'Sign-in failed. Please try again.');
    }

    location.hash = target.redirect;

  } catch (error) {
    msg.textContent = error.message;
    msg.style.display = 'block';
    console.error('Sign-in error:', error);
  } finally {
    button.disabled = false;
  }
}

function previewPage() {
  return `
    <div class="center-page">
      <div class="hero">
        <div class="brand-mark">SA</div>
        <h1>Dashboard preview</h1>
        <p>Explore each dashboard with fictional sample data. No sign-in is needed, and nothing can be changed.</p>

        <div class="role-grid">
          <button class="role-card" type="button" data-preview="admin">
            <strong>Admin Dashboard Preview</strong>
            <span>Departments, attendance reports and students</span>
          </button>
          <button class="role-card" type="button" data-preview="teacher">
            <strong>Teacher Dashboard Preview</strong>
            <span>Assigned classes and attendance history</span>
          </button>
          <button class="role-card" type="button" data-preview="student">
            <strong>Student Dashboard Preview</strong>
            <span>Attendance percentage and targets</span>
          </button>
        </div>

        <p id="preview-msg" class="hint" style="margin-top:16px"></p>
        <a class="back-link" href="#/">&larr; Back to home</a>
      </div>
    </div>`;
}

// Reads a server answer safely: if the server sends plain text (for example an error page), show a clear message
async function readJsonSafely(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`The server could not complete this request (error ${response.status}). Please try again in a moment.`);
  }
}

// Starts a read-only preview for the chosen dashboard, then opens it
document.addEventListener('click', async event => {
  const card = event.target.closest && event.target.closest('[data-preview]');
  if (!card) return;
  event.preventDefault();

  const role = card.dataset.preview;
  const msg = document.getElementById('preview-msg');
  if (msg) msg.textContent = 'Opening the preview...';

  try {
    const response = await fetch('/preview/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    });
    const data = await readJsonSafely(response);
    if (!response.ok) throw new Error(data.message || 'The preview is not available.');
    location.hash = { admin: '#/admin', teacher: '#/teacher', student: '#/student' }[role];
  } catch (error) {
    if (msg) msg.textContent = error.message;
    console.error('Preview error:', error);
  }
});

function showPreviewBanner() {
  if (document.getElementById('preview-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'preview-banner';
  banner.className = 'preview-banner';
  banner.textContent = 'PREVIEW MODE: sample data only. Nothing can be changed, and no real records are shown.';
  const layout = app.querySelector('.layout');
  if (layout) app.insertBefore(banner, layout);
  else app.prepend(banner);
}

function accessDeniedPage(requiredRole) {
  const loginRoute = { admin: '#/admin-login', teacher: '#/teacher-login', student: '#/student-login' }[requiredRole];
  const roleName = { admin: 'administrator', teacher: 'teacher', student: 'student' }[requiredRole];

  return `
    <div class="center-page">
      <div class="login-card">
        <div class="brand-mark">SA</div>
        <h1>Sign in required</h1>
        <p>This page is only for ${roleName} accounts. Please sign in first.</p>
        <p>If you are signed in with a different account, log out and sign in again.</p>
        <a class="btn" href="${loginRoute}" style="display:inline-block;margin-top:10px">Go to sign in</a>
        <p style="margin-top:14px">Or explore this dashboard with sample data: <a href="#/preview">Open the dashboard preview</a></p>
      </div>
    </div>`;
}

async function enforceRouteAccess(route, requiredRole) {
  try {
    const response = await fetch('/auth/me');
    if (response.ok) {
      const data = await response.json();
      if (data.user && data.user.role === requiredRole) {
        if (data.user.preview) showPreviewBanner();
        return;
      }
    }
  } catch (error) {
    console.error('Access check error:', error);
  }

  // Only replace the page if the user is still on this page
  if (location.hash.replace(/^#/, '') === route) {
    app.innerHTML = accessDeniedPage(requiredRole);
  }
}

// Show / Hide password (login pages): switches the field between hidden and visible text
document.addEventListener('click', event => {
  const button = event.target.closest && event.target.closest('[data-toggle-password]');
  if (!button) return;

  const input = document.getElementById(button.dataset.togglePassword);
  if (!input) return;

  const isVisible = input.type === 'text';
  input.type = isVisible ? 'password' : 'text';
  button.textContent = isVisible ? 'Show' : 'Hide';
  button.setAttribute('aria-pressed', String(!isVisible));
  button.setAttribute('aria-label', isVisible ? 'Show password' : 'Hide password');
});

// Log out: ends the session on the server, then returns to the home page
document.addEventListener('click', async event => {
  const link = event.target.closest && event.target.closest('[data-action="logout"]');
  if (!link) return;

  event.preventDefault();
  try {
    await fetch('/auth/logout', { method: 'POST' });
  } catch (error) {
    console.error('Logout error:', error);
  }
  location.hash = '#/';
});

// ============================================================
// PHASE 11: ADMIN ATTENDANCE MANAGEMENT
// ============================================================
function attendancePage() {
  return shell('admin', 'Attendance', '/attendance', `

    <div class="card">
      <h2>Attendance records</h2>
      <p>Filter attendance by department, class, subject, teacher or date. Corrections need a reason and are recorded in the history.</p>
    </div>

    <div class="card">
      <h2>Filters</h2>
      <div class="grid grid-4">
        <div class="field"><label for="att-f-department">Department</label><select id="att-f-department"><option value="">All departments</option></select></div>
        <div class="field"><label for="att-f-class">Class</label><select id="att-f-class"><option value="">All classes</option></select></div>
        <div class="field"><label for="att-f-year">Year of study</label>
          <select id="att-f-year"><option value="">All years</option>
            <option value="1">Year 1</option><option value="2">Year 2</option><option value="3">Year 3</option>
            <option value="4">Year 4</option><option value="5">Year 5</option><option value="6">Year 6</option></select></div>
        <div class="field"><label for="att-f-section">Section</label><input id="att-f-section" type="text" maxlength="5" placeholder="e.g. A" /></div>
        <div class="field"><label for="att-f-subject">Subject</label><select id="att-f-subject"><option value="">All subjects</option></select></div>
        <div class="field"><label for="att-f-teacher">Teacher</label><select id="att-f-teacher"><option value="">All teachers</option></select></div>
        <div class="field"><label for="att-f-from">From date</label><input id="att-f-from" type="date" /></div>
        <div class="field"><label for="att-f-to">To date</label><input id="att-f-to" type="date" /></div>
        <div class="field"><label for="att-f-status">Status</label>
          <select id="att-f-status"><option value="">Present and absent</option><option value="present">Present only</option><option value="absent">Absent only</option></select></div>
        <div class="field"><label for="att-f-q">Search student (name or register number)</label><input id="att-f-q" type="text" maxlength="60" placeholder="Type a name or number" /></div>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn" id="att-apply" type="button">Apply filters</button>
        <button class="btn btn-light" id="att-clear" type="button">Clear filters</button>
      </div>
      <div id="att-msg" class="note" style="display:none;margin-top:14px"></div>
    </div>

    <div class="grid grid-4" id="att-summary"></div>

    <div class="card">
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <button class="btn" type="button" data-view="records">Records</button>
        <button class="btn btn-light" type="button" data-view="students">Student-wise</button>
        <button class="btn btn-light" type="button" data-view="sessions">Sessions</button>
      </div>
      <div id="att-body">
        <div id="att-results" class="empty">Loading...</div>
        <div id="att-detail-card" style="display:none;margin-top:18px"></div>
        <div id="att-correct-card" style="display:none;margin-top:18px"></div>
      </div>
    </div>
  `);
}

function wireAttendance() {
  const base = '';
  const el = id => document.getElementById(id);
  const results = el('att-results');
  const body = el('att-body');
  if (!results || !body) return;

  let view = 'records';
  let openSessionId = null;

  function showMsg(text, isError) {
    const box = el('att-msg');
    if (!box) return; // the user has left this page
    box.textContent = text;
    box.style.display = 'block';
    box.style.color = isError ? 'var(--danger)' : '';
  }

  function filtersQuery() {
    const params = new URLSearchParams();
    const map = {
      department_id: 'att-f-department', class_id: 'att-f-class', year: 'att-f-year', section: 'att-f-section',
      subject_id: 'att-f-subject', teacher_id: 'att-f-teacher', date_from: 'att-f-from', date_to: 'att-f-to',
      status: 'att-f-status', q: 'att-f-q'
    };
    Object.entries(map).forEach(([key, id]) => {
      const value = el(id).value.trim();
      if (value) params.set(key, value);
    });
    return params.toString();
  }

  async function getJson(path) {
    const response = await fetch(base + path);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Request failed');
    return data;
  }

  function fill(select, firstLabel, items) {
    const previous = select.value;
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = ''; first.textContent = firstLabel;
    select.appendChild(first);
    items.forEach(item => {
      const option = document.createElement('option');
      option.value = item.value; option.textContent = item.label;
      select.appendChild(option);
    });
    select.value = items.some(item => item.value === previous) ? previous : '';
  }

  async function loadOptions() {
    const [departments, classes, subjects, teachers] = await Promise.all([
      getJson('/departments'), getJson('/classes'), getJson('/subjects'), getJson('/teachers')
    ]);
    fill(el('att-f-department'), 'All departments', departments.map(d => ({ value: String(d.id), label: d.name })));
    fill(el('att-f-class'), 'All classes', classes.map(c => ({
      value: String(c.id), label: `${c.department_name || ''} Year ${c.year} Section ${c.section}`.trim()
    })));
    fill(el('att-f-subject'), 'All subjects', subjects.map(s => ({ value: String(s.id), label: `${s.subject_code} ${s.subject_name}` })));
    fill(el('att-f-teacher'), 'All teachers', teachers.map(t => ({ value: String(t.id), label: `${t.employee_id} ${t.full_name}` })));
  }

  function statusLabel(status) {
    return status === 'present' ? 'Present' : 'Absent';
  }

  function renderSummary(s) {
    el('att-summary').innerHTML = `
      <div class="card stat"><div class="label">Records</div><div class="value">${s.total}</div><div class="hint">Matching the filters</div></div>
      <div class="card stat"><div class="label">Present</div><div class="value">${s.present}</div><div class="hint">Records</div></div>
      <div class="card stat"><div class="label">Absent</div><div class="value">${s.absent}</div><div class="hint">Records</div></div>
      <div class="card stat"><div class="label">Attendance</div><div class="value">${s.percentage === null ? 'No data' : s.percentage + '%'}</div><div class="hint">Present / total</div></div>`;
  }

  function table(headers, rowsHtml) {
    return `<div class="table-wrap"><table><tr>${headers.map(h => `<th>${escapeHtml(h)}</th>`).join('')}</tr>${rowsHtml}</table></div>`;
  }

  async function renderView(query) {
    results.className = '';
    results.textContent = 'Loading...';
    try {
      if (view === 'records') {
        const data = await getJson('/admin/attendance/records?' + query);
        if (data.records.length === 0) { results.className = 'empty'; results.textContent = 'No records match these filters.'; return; }
        results.innerHTML = table(['Date', 'Student', 'Class', 'Subject', 'Teacher', 'Status', ''],
          data.records.map(r => `<tr>
            <td>${escapeHtml(r.attendance_date)}</td>
            <td>${escapeHtml(r.register_number)} ${escapeHtml(r.student_name)}</td>
            <td>${escapeHtml(r.department_name || '')} Year ${escapeHtml(r.year)} ${escapeHtml(r.section)}</td>
            <td>${escapeHtml(r.subject_code)}</td>
            <td>${escapeHtml(r.teacher_name || '')}</td>
            <td>${statusLabel(r.status)}</td>
            <td><button class="btn-light" type="button" data-correct="${r.record_id}" data-session="${r.session_id}">Correct</button></td></tr>`).join(''))
          + (data.truncated ? `<p class="hint">Only the first ${data.limit} records are shown. Narrow the filters to see the rest.</p>` : '');
      } else if (view === 'students') {
        const rows = await getJson('/admin/attendance/students?' + query);
        if (rows.length === 0) { results.className = 'empty'; results.textContent = 'No students match these filters.'; return; }
        results.innerHTML = table(['Register number', 'Student', 'Class', 'Present', 'Absent', 'Total', 'Attendance'],
          rows.map(r => `<tr>
            <td>${escapeHtml(r.register_number)}</td><td>${escapeHtml(r.full_name)}</td>
            <td>${escapeHtml(r.department_name || '')} Year ${escapeHtml(r.year)} ${escapeHtml(r.section)}</td>
            <td>${r.present}</td><td>${r.absent}</td><td>${r.total}</td>
            <td>${r.percentage === null ? 'No data' : r.percentage + '%'}</td></tr>`).join(''));
      } else {
        const rows = await getJson('/admin/attendance/sessions?' + query);
        if (rows.length === 0) { results.className = 'empty'; results.textContent = 'No sessions match these filters.'; return; }
        results.innerHTML = table(['Date', 'Class', 'Subject', 'Teacher', 'Present', 'Absent', ''],
          rows.map(r => `<tr>
            <td>${escapeHtml(r.attendance_date)}</td>
            <td>${escapeHtml(r.department_name || '')} Year ${escapeHtml(r.year)} ${escapeHtml(r.section)}</td>
            <td>${escapeHtml(r.subject_code)} ${escapeHtml(r.subject_name)}</td>
            <td>${escapeHtml(r.teacher_name || '')}</td>
            <td>${r.present}</td><td>${r.absent}</td>
            <td><button class="btn-light" type="button" data-open="${r.id}">Open</button></td></tr>`).join(''));
      }
    } catch (error) {
      results.className = 'empty';
      results.textContent = error.message;
    }
  }

  async function refresh() {
    if (!el('att-summary')) return; // the user has left this page
    const query = filtersQuery();
    try {
      renderSummary(await getJson('/admin/attendance/summary?' + query));
    } catch (error) {
      showMsg(error.message, true);
      return;
    }
    await renderView(query);
    if (openSessionId) openSession(openSessionId);
  }

  async function openSession(sessionId) {
    openSessionId = sessionId;
    const card = el('att-detail-card');
    card.style.display = 'block';
    card.textContent = 'Loading session...';
    try {
      const data = await getJson('/admin/attendance/sessions/' + sessionId);
      const s = data.session;
      const history = data.history.length
        ? `<ul>${data.history.map(h => `<li>${escapeHtml(h.changed_at)}: ${escapeHtml(h.register_number || '')} ${escapeHtml(h.full_name || '')} changed from
            ${escapeHtml(h.old_value)} to ${escapeHtml(h.new_value)} by ${escapeHtml(h.actor_role)}.
            Reason: ${escapeHtml(h.reason || 'not given')}</li>`).join('')}</ul>`
        : '<p>No corrections have been made to this session.</p>';
      card.innerHTML = `
        <h2>Session on ${escapeHtml(s.attendance_date)}: ${escapeHtml(s.subject_code)} ${escapeHtml(s.subject_name)}</h2>
        <p>${escapeHtml(s.department_name || '')} Year ${escapeHtml(s.year)} ${escapeHtml(s.section)} &middot; Teacher: ${escapeHtml(s.teacher_name || 'not recorded')}</p>
        ${table(['Register number', 'Student', 'Status', ''], data.records.map(r => `<tr>
          <td>${escapeHtml(r.register_number)}</td><td>${escapeHtml(r.full_name)}</td><td>${statusLabel(r.status)}</td>
          <td><button class="btn-light" type="button" data-correct="${r.record_id}" data-session="${sessionId}">Correct</button></td></tr>`).join(''))}
        <h3 style="margin-top:18px">Change history</h3>
        ${history}`;
    } catch (error) {
      card.textContent = error.message;
    }
  }

  function openCorrection(recordId, sessionId) {
    const card = el('att-correct-card');
    card.style.display = 'block';
    card.textContent = 'Loading record...';
    getJson('/admin/attendance/sessions/' + sessionId).then(data => {
      const record = data.records.find(r => String(r.record_id) === String(recordId));
      if (!record) { card.textContent = 'This record could not be found.'; return; }
      card.innerHTML = `
        <h2>Correct attendance</h2>
        <p>${escapeHtml(record.register_number)} ${escapeHtml(record.full_name)} &middot; currently <strong>${statusLabel(record.status)}</strong></p>
        <div class="field"><label>New status</label>
          <label style="font-weight:normal;color:var(--text)"><input type="radio" name="att-new-status" value="present" ${record.status === 'present' ? 'checked' : ''} /> Present</label>
          <label style="font-weight:normal;color:var(--text);margin-left:16px"><input type="radio" name="att-new-status" value="absent" ${record.status === 'absent' ? 'checked' : ''} /> Absent</label>
        </div>
        <div class="field"><label for="att-reason">Reason for the correction (required, 5 to 200 characters)</label>
          <input id="att-reason" type="text" maxlength="200" placeholder="e.g. Register marked against the wrong student" /></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn" type="button" data-save-correction="${recordId}" data-session="${sessionId}">Save correction</button>
          <button class="btn btn-light" type="button" data-cancel-correction="1">Cancel</button>
        </div>`;
    }).catch(error => { card.textContent = error.message; });
  }

  async function saveCorrection(recordId, sessionId) {
    const chosen = document.querySelector('input[name="att-new-status"]:checked');
    const reason = el('att-reason') ? el('att-reason').value.trim() : '';
    if (!chosen) { showMsg('Choose Present or Absent.', true); return; }
    if (reason.length < 5) { showMsg('Please give a reason for the correction (at least 5 characters).', true); return; }
    if (!confirm('Save this correction? The change and its reason will be recorded in the history.')) return;

    try {
      const response = await fetch(`${base}/admin/attendance/records/${recordId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: chosen.value, reason })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'The correction could not be saved');
      showMsg(data.message, false);
      el('att-correct-card').style.display = 'none';
      el('att-correct-card').textContent = '';
      openSessionId = sessionId;
      await refresh();
    } catch (error) {
      showMsg(error.message, true);
    }
  }

  // One delegated listener for every button in the page body (attached once)
  body.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target) return;
    if (target.dataset.open) return openSession(target.dataset.open);
    if (target.dataset.correct) return openCorrection(target.dataset.correct, target.dataset.session);
    if (target.dataset.saveCorrection) return saveCorrection(target.dataset.saveCorrection, target.dataset.session);
    if (target.dataset.cancelCorrection) {
      el('att-correct-card').style.display = 'none';
      return;
    }
  });

  document.querySelectorAll('[data-view]').forEach(button => {
    button.addEventListener('click', () => {
      view = button.dataset.view;
      document.querySelectorAll('[data-view]').forEach(b => { b.className = b.dataset.view === view ? 'btn' : 'btn btn-light'; });
      refresh();
    });
  });

  el('att-apply').addEventListener('click', () => { showMsg('', false); refresh(); });
  el('att-clear').addEventListener('click', () => {
    ['att-f-department', 'att-f-class', 'att-f-year', 'att-f-subject', 'att-f-teacher', 'att-f-status'].forEach(id => { el(id).value = ''; });
    ['att-f-section', 'att-f-from', 'att-f-to', 'att-f-q'].forEach(id => { el(id).value = ''; });
    refresh();
  });

  async function initialize() {
    try {
      await loadOptions();
    } catch (error) {
      showMsg('Could not load the filter lists: ' + error.message, true);
    }
    if (!el('att-summary')) return; // the user has left this page
    refresh();
  }

  initialize();
}

// ============================================================
// RENDER PAGE
// ============================================================

function render() {

  const route = (
    location.hash.replace(/^#/, '') || '/'
  );

  const page = routes[route]
    ? routes[route]()
    : routes['/']();

  app.innerHTML = page;

  window.scrollTo(0, 0);

  // Phase 8: pages for admins, teachers and students need a matching sign-in
  if (protectedRoutes[route]) {
    enforceRouteAccess(route, protectedRoutes[route]);
  }


  // ---------- Attach page functionality ----------

  if (route === '/calendar') {

    wireCalendar();

  }

  if (route === '/calculator') {

    wireCalculator();

  }

  if (route === '/management') {

    wireManagement();

  }

  if (crudPages[route]) {

    wireCrud(route);

  }

  if (route === '/teacher') {

    wireTeacher();

  }

  if (route === '/student') {

    wireStudent();

  }

  if (route === '/attendance') {

    wireAttendance();

  }

  if (route === '/admin') {

    wireAdminDashboard();

  }

  if (route === '/reports') {

    wireReports();

  }


  // ---------- Login form ----------

  if (route.endsWith('-login')) {

    const loginForm = document.getElementById('login-form');

    loginForm.addEventListener('submit', e => {
      e.preventDefault();
      signIn(route);
    });

  }

}


// ============================================================
// APPLICATION START
// ============================================================

window.addEventListener('hashchange', render);

if (!location.hash) {

  location.hash = '#/';

}

render();
