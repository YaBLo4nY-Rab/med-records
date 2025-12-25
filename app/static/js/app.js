const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const storage = window.sessionStorage;
const TOKEN_KEY = "token";

function getToken() {
  return storage.getItem(TOKEN_KEY);
}
function clearToken() {
  storage.removeItem(TOKEN_KEY);
}

function authHeader() {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

async function api(path, opts = {}) {
  const headers = {
    ...(opts.headers || {}),
    ...authHeader(),
  };
  if (!(opts.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  const res = await fetch(path, { ...opts, headers });
  if (res.status === 401) {
    clearToken();
    window.location.replace("/");
    return Promise.reject(new Error("401 Unauthorized"));
  }
  return res;
}

function debounce(fn, ms = 400) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

function fmtMoney(cents) {
  const n = Number(cents || 0) / 100;
  return n.toLocaleString("ru-RU", { style: "currency", currency: "RUB" });
}

function fmtDateTime(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString("ru-RU");
  } catch {
    return iso;
  }
}

function html(strings, ...vals) {
  return strings.reduce((acc, s, i) => acc + s + (vals[i] ?? ""), "");
}

function setStatus(el, text, kind = "muted") {
  if (!el) return;
  el.textContent = text || "";
  el.className = `status ${kind}`;
}

function ensurePatchedStyles() {
  if (document.getElementById("patch-style")) return;
  const css = `
  .slot.selected { outline: 2px solid #3b82f6; box-shadow: 0 0 0 2px rgba(59,130,246,.3) inset; }
  .btn-primary { background:#0A3D91 !important; color:#fff !important; border-color:#0A3D91 !important; }
  .btn-primary:hover { filter: brightness(1.08); }
  .btn-primary:disabled { opacity:.6; cursor:not-allowed; }
  `;
  const style = document.createElement("style");
  style.id = "patch-style";
  style.textContent = css;
  document.head.appendChild(style);
}

const viewHost = () => $("#app");
const helloName = () => $("#helloName");
const helloRole = () => $("#helloRole");
const menuEl = () => $("#menu");

const VIEWS = {
  // admin
  "dashboard-admin": "/static/views/dashboard-admin.html",
  "patients": "/static/views/patients.html",
  "doctors": "/static/views/doctors.html",
  "appointments": "/static/views/appointments.html",
  "medcards-admin": "/static/views/medcards.html",
  "graphql": "/static/views/graphql.html",
  // user
  "home-user": "/static/views/home-user.html",
  "my-profile": "/static/views/my-profile.html",
  "book": "/static/views/book.html",
  "my-apps": "/static/views/my-apps.html",
  "pay": "/static/views/pay.html",
  "medcard": "/static/views/medcard.html",
};

async function loadView(name) {
  const url = VIEWS[name];
  if (!url) throw new Error(`View "${name}" not found`);
  const res = await fetch(url, { cache: "no-cache" });
  const htmlText = await res.text();
  viewHost().innerHTML = htmlText;

  const initName = "init__" + name.replace(/-/g, "_");
  if (typeof window[initName] === "function") {
    await window[initName]();
  }
}

function setMenu(items) {
  const nav = menuEl();
  nav.innerHTML = "";
  for (const it of items) {
    const btn = document.createElement("button");
    btn.className = "menu-item";
    btn.textContent = it.label;
    btn.dataset.view = it.view;
    btn.addEventListener("click", () => loadView(it.view));
    nav.appendChild(btn);
  }
}

async function whoAmI() {
  const res = await api("/auth/me");
  if (!res.ok) throw new Error("Не удалось получить профиль");
  return await res.json();
}

function logout() {
  clearToken();
  window.location.replace("/");
}

export async function bootstrap() {
  ensurePatchedStyles();

  if (!getToken()) {
    window.location.replace("/");
    return;
  }

  $("#logoutBtn")?.addEventListener("click", logout);

  try {
    const me = await whoAmI();
    helloName().textContent = me.email;
    helloRole().textContent = `(${me.role})`;

    if (me.role === "ADMIN") {
      setMenu([
        { label: "Сводка", view: "dashboard-admin" },
        { label: "Пациенты", view: "patients" },
        { label: "Врачи", view: "doctors" },
        { label: "Приёмы", view: "appointments" },
        { label: "Медкарты (админ)", view: "medcards-admin" },
        { label: "GraphQL", view: "graphql" },
      ]);
      await loadView("dashboard-admin");
    } else {
      setMenu([
        { label: "Главная", view: "home-user" },
        { label: "Мой профиль", view: "my-profile" },
        { label: "Запись", view: "book" },
        { label: "Мои приёмы", view: "my-apps" },
        { label: "Оплата", view: "pay" },
        { label: "Медкарта", view: "medcard" },
      ]);
      await loadView("home-user");
    }
  } catch (e) {
    console.error(e);
    logout();
  }
}

window.init__dashboard_admin = async function () {
  const mPatients = $("#mPatients");
  const mDoctors = $("#mDoctors");
  const mApps = $("#mApps");
  const qa = $("#quickActionsAdmin");

  mPatients.textContent = "…";
  mDoctors.textContent = "…";
  mApps.textContent = "…";

  try {
    const res = await api("/admin/metrics");
    const data = await res.json();
    mPatients.textContent = data.patients;
    mDoctors.textContent = data.doctors;
    mApps.textContent = data.appointments;
  } catch {
    mPatients.textContent = "—";
    mDoctors.textContent = "—";
    mApps.textContent = "—";
  }

  if (qa) {
    qa.innerHTML = "";
    const b1 = document.createElement("button");
    b1.className = "btn";
    b1.textContent = "Добавить врача";
    b1.addEventListener("click", () => loadView("doctors").then(() => {
      $("#openDocModal")?.click();
    }));
    const b2 = document.createElement("button");
    b2.className = "btn";
    b2.textContent = "Открыть медкарты";
    b2.addEventListener("click", () => loadView("medcards-admin"));
    qa.append(b1, b2);
  }
};

window.init__doctors = async function () {
  const table = $("#doctorsTable");
  const modal = $("#docModal");
  const openBtn = $("#openDocModal");
  const closeBtn = $("#closeDocModal");
  const createBtn = $("#btnCreateDoctor");
  const status = $("#md_status");

  async function refresh() {
    table.innerHTML = "";
    const res = await api("/doctors");
    const data = await res.json();
    table.innerHTML = data
      .map(d => html`<tr>
        <td>${d.id}</td><td>${d.full_name}</td><td>${d.specialty}</td><td>${d.room ?? ""}</td><td>${d.user_id ?? ""}</td>
      </tr>`)
      .join("");
  }

  function showModal(show) {
    if (show) modal.classList.remove("hidden");
    else modal.classList.add("hidden");
    modal.setAttribute("aria-hidden", show ? "false" : "true");
  }

  openBtn?.addEventListener("click", () => showModal(true));
  closeBtn?.addEventListener("click", () => showModal(false));

  createBtn?.addEventListener("click", async () => {
    const full_name = $("#md_fullname").value.trim();
    const specialty = $("#md_spec").value.trim();
    const room = $("#md_room").value.trim();
    if (!full_name || !specialty) {
      setStatus(status, "Заполните ФИО и специализацию", "warn");
      return;
    }
    setStatus(status, "Создаю…");
    createBtn.disabled = true;
    try {
      const res = await api("/doctors", {
        method: "POST",
        body: JSON.stringify({ full_name, specialty, room: room || null }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.detail || `HTTP ${res.status}`);
      }
      setStatus(status, "Врач создан", "ok");
      await refresh();
      showModal(false);
    } catch (e) {
      setStatus(status, String(e.message || e), "err");
    } finally {
      createBtn.disabled = false;
    }
  });

  await refresh();
};

window.init__patients = async function () {
  const table = $("#patientsTable");
  table.innerHTML = "";
  const res = await api("/patients");
  const data = await res.json();
  table.innerHTML = data.map(p => html`<tr>
    <td>${p.id}</td><td>${p.full_name}</td><td>${p.birth_date}</td>
    <td>${p.phone ?? ""}</td><td>${p.policy_number ?? ""}</td><td>${p.user_id ?? ""}</td>
  </tr>`).join("");
};

window.init__appointments = async function () {
  const table = $("#appsTable");
  const res = await api("/appointments");
  const data = await res.json();
  table.innerHTML = data.map(a => html`<tr>
    <td>${a.id}</td><td>${a.patient_id}</td><td>${a.doctor_id}</td>
    <td>${fmtDateTime(a.starts_at)}</td><td>${fmtDateTime(a.ends_at)}</td>
    <td>${a.status}</td><td>${a.payment_label ?? ""}</td>
  </tr>`).join("");
};

window.init__medcards_admin = async function () {
  const tbody = $("#medcardsTable");
  const editor = $("#medcardsEditor");
  const meta = $("#medcardsEditorMeta");
  const saveBtn = $("#btnAdminSaveMedcard");
  const status = $("#medcardsEditorStatus");

  let currentUserId = null;

  async function loadList() {
    tbody.innerHTML = "";
    const res = await api("/medcards");
    const data = await res.json();
    tbody.innerHTML = data.map(x => {
      const u = x.user_id;
      const upd = x.updated_at ? fmtDateTime(x.updated_at) : "—";
      return html`<tr data-u="${u}" style="cursor:pointer">
        <td>${x.patient_id ?? "—"}</td><td>${u}</td><td>${upd}</td>
      </tr>`;
    }).join("");

    $$("tr", tbody).forEach(tr => {
      tr.addEventListener("click", async () => {
        const uid = Number(tr.getAttribute("data-u"));
        await loadDoc(uid);
      });
    });
  }

  async function loadDoc(userId) {
    currentUserId = userId;
    setStatus(status, "Загружаю…");
    const res = await api(`/medcards/${userId}`);
    if (!res.ok) {
      setStatus(status, "Не найдено", "err");
      editor.value = "";
      meta.textContent = "—";
      return;
    }
    const doc = await res.json();
    editor.value = JSON.stringify(doc.data ?? {}, null, 2);
    meta.textContent = `user_id=${doc.user_id}, patient_id=${doc.patient_id ?? "—"}, обновлено: ${doc.updated_at ? fmtDateTime(doc.updated_at) : "—"}`;
    setStatus(status, "Готово", "ok");
  }

  saveBtn?.addEventListener("click", async () => {
    if (currentUserId == null) {
      setStatus(status, "Сначала выберите медкарту слева", "warn");
      return;
    }
    let json;
    try {
      json = editor.value.trim() ? JSON.parse(editor.value) : {};
    } catch (e) {
      setStatus(status, "Некорректный JSON", "err");
      return;
    }
    setStatus(status, "Сохраняю…");
    const res = await api(`/medcards/${currentUserId}`, {
      method: "PUT",
      body: JSON.stringify({ data: json }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setStatus(status, j.detail || `HTTP ${res.status}`, "err");
      return;
    }
    const doc = await res.json();
    meta.textContent = `user_id=${doc.user_id}, patient_id=${doc.patient_id ?? "—"}, обновлено: ${doc.updated_at ? fmtDateTime(doc.updated_at) : "—"}`;
    setStatus(status, "Сохранено", "ok");
  });

  await loadList();
};

window.init__home_user = async function () {  };

window.init__my_profile = async function () {
  const hint = $("#patientProfileHint");
  const st = $("#profileStatus");

  const full = $("#pf_fullname");
  const birth = $("#pf_birth");
  const phone = $("#pf_phone");
  const policy = $("#pf_policy");
  const saveBtn = $("#btnSaveProfile");
  const ageOut = $("#ageOut");

  async function load() {
    try {
      const res = await api("/patients/me");
      if (!res.ok) throw new Error(String(res.status));
      const p = await res.json();
      full.value = p.full_name ?? "";
      birth.value = p.birth_date ?? "";
      phone.value = p.phone ?? "";
      policy.value = p.policy_number ?? "";
      hint.textContent = "Профиль загружен";
    } catch {
      hint.textContent = "Профиль отсутствует — заполните форму и сохраните";
    }
  }

  function calcAge() {
    const val = birth.value;
    if (!val) { ageOut.textContent = ""; return; }
    const d = new Date(val);
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
    ageOut.textContent = age > 0 ? `Возраст: ${age}` : "";
  }
  birth.addEventListener("change", calcAge);
  calcAge();

  async function save(method) {
    const payload = {
      full_name: full.value.trim(),
      birth_date: birth.value,
      phone: phone.value.trim() || null,
      policy_number: policy.value.trim() || null,
    };
    if (!payload.full_name || !payload.birth_date) {
      setStatus(st, "Укажите ФИО и дату рождения", "warn");
      return;
    }
    setStatus(st, "Сохраняю…");
    const res = await api("/patients/me", {
      method,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setStatus(st, j.detail || `HTTP ${res.status}`, "err");
      return;
    }
    setStatus(st, "Сохранено", "ok");
    await load();
  }

  saveBtn?.addEventListener("click", async () => {
    let r = await api("/patients/me");
    if (r.ok) await save("PUT");
    else await save("POST");
  });

  await load();
};

async function getMyPatientId() {
  const r = await api("/patients/me");
  if (!r.ok) return null;
  const p = await r.json();
  return p.id;
}

window.init__my_apps = async function () {
  const tb = $("#myAppsTable");
  const pid = await getMyPatientId();
  if (!pid) {
    tb.innerHTML = `<tr><td colspan="6" class="muted">Сначала заполните профиль</td></tr>`;
    return;
  }
  const res = await api(`/appointments?patient_id=${pid}`);
  const data = await res.json();
  tb.innerHTML = data.map(a => html`<tr>
    <td>${a.id}</td><td>${a.doctor_id}</td>
    <td>${fmtDateTime(a.starts_at)}</td><td>${fmtDateTime(a.ends_at)}</td>
    <td>${a.status}</td><td>${a.payment_label ?? ""}</td>
  </tr>`).join("");
};

window.init__book = async function () {
  const selDoc = $("#bk_doctor");
  const inDate = $("#bk_date");
  const inTime = $("#bk_time");
  const grid = $("#slotGrid");
  const info = $("#slotInfo");
  const btn = $("#btnBook");
  const st = $("#bookStatus");

  let selectedBtn = null;
  let selectedSlot = null;

  function minutesBetween(startIso, endIso) {
    const a = new Date(startIso).getTime();
    const b = new Date(endIso).getTime();
    return Math.max(0, Math.round((b - a) / 60000));
  }

  function hhmmFromIso(iso) {
    return String(iso).slice(11, 16);
  }

  async function loadDoctors() {
    const res = await api("/doctors");
    const data = await res.json();
    selDoc.innerHTML = `<option value="">—</option>` + data.map(d =>
      `<option value="${d.id}">${d.full_name} — ${d.specialty}</option>`
    ).join("");
  }

  async function loadSlots() {
    selectedBtn = null;
    selectedSlot = null;
    grid.innerHTML = "";
    info.textContent = "Загрузка слотов…";

    const doc = Number(selDoc.value);
    const dt = (inDate.value || "").trim();
    if (!doc || !dt) {
      info.textContent = "Выберите врача и дату";
      return;
    }
    const res = await api(`/doctors/${doc}/schedule?date=${dt}`);
    const data = await res.json();
    if (!data.slots?.length) {
      info.textContent = "Нет слотов";
      return;
    }
    info.textContent = `Слоты: ${data.slots.length}`;
    grid.innerHTML = data.slots.map(s => {
      const cls = s.free ? "slot free" : "slot busy";
      return `<button class="${cls}" data-start="${s.start}" data-end="${s.end}" ${s.free ? "" : "disabled"}>${s.start.slice(11,16)}–${s.end.slice(11,16)}</button>`;
    }).join("");

    $$("button.slot.free", grid).forEach(b => {
      b.addEventListener("click", () => {

        if (selectedBtn) selectedBtn.classList.remove("selected");
        $$("button.slot", grid).forEach(x => x.classList.remove("selected"));

        b.classList.add("selected");
        selectedBtn = b;

        const startISO = b.getAttribute("data-start");
        const endISO = b.getAttribute("data-end");
        selectedSlot = {
          startISO,
          endISO,
          durationMinutes: minutesBetween(startISO, endISO) || 30,
        };

        if (startISO) {
          inDate.value = String(startISO).slice(0, 10);
          inTime.value = hhmmFromIso(startISO);
        }
      });
    });
  }

  selDoc.addEventListener("change", loadSlots);
  inDate.addEventListener("change", loadSlots);

  btn.classList.add("btn-primary");

  btn.addEventListener("click", async () => {
    const pid = await getMyPatientId();
    if (!pid) {
      setStatus(st, "Сначала заполните профиль", "warn");
      return;
    }
    const did = Number(selDoc.value);
    if (!did || !selectedSlot) {
      setStatus(st, "Выберите слот", "warn");
      return;
    }
    setStatus(st, "Бронирую…");

    const payload = {
      patient_id: pid,
      doctor_id: did,
      starts_at: selectedSlot.startISO,
      duration_minutes: selectedSlot.durationMinutes,
      price_cents: 200000,
    };

    const r = await api("/appointments", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setStatus(st, j.detail || `HTTP ${r.status}`, "err");
      return;
    }
    setStatus(st, "Записано", "ok");

    await loadSlots();
  });

  await loadDoctors();
  inDate.value = new Date().toISOString().slice(0, 10);
  await loadSlots();
};

window.init__pay = async function () {
  const sel = $("#pay_app");
  const amount = $("#pay_amount");
  const btn = $("#btnPay");
  const st = $("#payStatus");

  const pid = await getMyPatientId();
  if (!pid) {
    sel.innerHTML = `<option value="">—</option>`;
    setStatus(st, "Сначала заполните профиль", "warn");
    return;
  }

  const res = await api(`/appointments?patient_id=${pid}`);
  const data = await res.json();
  const items = data.filter(a => (a.amount_paid_cents || 0) < (a.price_cents || 0));
  sel.innerHTML = `<option value="">—</option>` + items.map(a => {
    const rest = (a.price_cents || 0) - (a.amount_paid_cents || 0);
    return `<option value="${a.id}">#${a.id} • к оплате ${fmtMoney(rest)}</option>`;
  }).join("");

  btn.addEventListener("click", async () => {
    const id = Number(sel.value);
    const valCents = Math.round(Number(amount.value || "0") * 100);
    if (!id || !valCents) {
      setStatus(st, "Выберите приём и сумму", "warn");
      return;
    }
    setStatus(st, "Оплачиваю…");
    const r = await api(`/payments/${id}/pay`, {
      method: "POST",
      body: JSON.stringify({ amount_cents: valCents }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      setStatus(st, j.detail || `HTTP ${r.status}`, "err");
      return;
    }
    setStatus(st, "Оплачено/зачислено", "ok");
  });
};

window.init__medcard = async function () {
  const form = $("#medcardForm");
  const st = $("#medcardStatus");
  const meta = $("#medcardMeta");
  const btnLoad = $("#btnLoadMedcard");
  const btnSave = $("#btnSaveMedcard");

  const REPEATERS = ["diagnoses", "symptoms", "allergies", "medications", "surgeries"];

  function buildRepeater(root, key, values) {
    const label = root.querySelector("label");
    const items = root.querySelector(".items");
    items.innerHTML = "";

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "btn-ghost";
    addBtn.textContent = "+";
    addBtn.style.marginLeft = "8px";
    addBtn.addEventListener("click", () => {
      addRow("");
      onChange();
    });
    label.appendChild(addBtn);

    function addRow(val) {
      const row = document.createElement("div");
      row.className = "rep-row";
      row.style.display = "flex";
      row.style.gap = "8px";
      row.style.marginTop = "6px";

      const input = document.createElement("input");
      input.type = "text";
      input.value = val || "";
      input.style.flex = "1 1 auto";

      const del = document.createElement("button");
      del.type = "button";
      del.textContent = "–";
      del.className = "btn-ghost";
      del.addEventListener("click", () => {
        row.remove();
        onChange();
      });

      input.addEventListener("input", debounce(onChange, 300));
      row.append(input, del);
      items.appendChild(row);
    }

    (values || []).forEach((v) => addRow(v));
  }

  function readRepeater(root) {
    return $$(".rep-row input", root).map((i) => i.value.trim()).filter(Boolean);
  }

  function readData() {
    const data = {};
    for (const key of REPEATERS) {
      const box = form.querySelector(`.repeater[data-key="${key}"]`);
      data[key] = readRepeater(box);
    }
    data.notes = ($("#notes").value || "").trim();
    return data;
  }

  const saveDebounced = debounce(async () => {
    setStatus(st, "Сохраняю…");
    const res = await api("/medcards/me", {
      method: "PUT",
      body: JSON.stringify({ data: readData() }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setStatus(st, j.detail || `HTTP ${res.status}`, "err");
      return;
    }
    const doc = await res.json();
    meta.textContent = doc.updated_at ? `Обновлено: ${fmtDateTime(doc.updated_at)}` : "";
    setStatus(st, "Сохранено", "ok");
  }, 600);

  function onChange() { saveDebounced(); }

  async function load() {
    setStatus(st, "Загружаю…");
    const res = await api("/medcards/me");
    const doc = await res.json().catch(() => ({}));
    const data = doc.data || {};
    for (const key of REPEATERS) {
      const box = form.querySelector(`.repeater[data-key="${key}"]`);
      buildRepeater(box, key, data[key] || []);
    }
    $("#notes").value = data.notes || "";
    meta.textContent = doc.updated_at ? `Обновлено: ${fmtDateTime(doc.updated_at)}` : "";
    setStatus(st, "Готово", "ok");
  }

  btnLoad?.addEventListener("click", load);
  btnSave?.addEventListener("click", () => saveDebounced.flush ? saveDebounced.flush() : saveDebounced());
  form.addEventListener("input", onChange);

  await load();
};

window.init__graphql = async function () {
  const qOut = $("#gqlQueryOut");
  const tb = $("#gqlTable");
  const st = $("#gqlStatus");

  $("#btnRunGql")?.classList.add("btn-primary");
  $("#btnShowQuery")?.classList.add("btn-primary");

  const q = /* GraphQL */ `
    query Patients($diagnoses: [String!], $doctorId: Int, $orderBy: PatientOrder, $limit: Int, $offset: Int) {
      patients(diagnoses: $diagnoses, doctor_id: $doctorId, order_by: $orderBy, limit: $limit, offset: $offset) {
        total
        limit
        offset
        items { id full_name }
      }
    }
  `.trim();

  function vars() {
    const ds = ($("#gql_diagnoses").value || "").split(",").map(s => s.trim()).filter(Boolean);
    const docId = Number($("#gql_doctor").value || "");
    const order = $("#gql_order").value || "ID_ASC";
    const limit = Number($("#gql_limit").value || "50");
    const offset = Number($("#gql_offset").value || "0");
    return {
      diagnoses: ds.length ? ds : null,
      doctorId: docId || null,
      orderBy: order,
      limit, offset,
    };
  }

  async function run() {
    setStatus(st, "Выполняю…");
    const v = vars();
    qOut.textContent = q + "\n\nVariables:\n" + JSON.stringify(v, null, 2);
    try {
      const res = await fetch("/graphql", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ query: q, variables: v }),
      });
      const data = await res.json();
      if (data.errors) throw new Error(data.errors[0]?.message || "GraphQL error");
      const list = data.data?.patients?.items || [];
      tb.innerHTML = list.map(p => `<tr><td>${p.id}</td><td>${p.full_name}</td></tr>`).join("");
      setStatus(st, `OK (${list.length})`, "ok");
    } catch (e) {
      setStatus(st, String(e.message || e), "err");
    }
  }

  $("#btnRunGql")?.addEventListener("click", run);
  $("#btnShowQuery")?.addEventListener("click", () => {
    qOut.textContent = q;
  });
};
