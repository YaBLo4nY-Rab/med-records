(function () {
  const host = document.getElementById('app');
  if (!host) return;

  function authHeader() {
    const t = localStorage.getItem('token');
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  async function fetchGql(query, variables) {
    const res = await fetch('/graphql', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader(),
      },
      body: JSON.stringify({ query, variables }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.errors) {
      const msg = (data.errors && data.errors[0] && (data.errors[0].message || data.errors[0].detail)) || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    return data.data;
  }

  function wirePatients(root) {
    const btnRun = root.querySelector('#btnRunGql');
    const btnShow = root.querySelector('#btnShowQuery');
    const $diag = root.querySelector('#gql_diagnoses');
    const $doc = root.querySelector('#gql_doctor');
    const $order = root.querySelector('#gql_order');
    const $limit = root.querySelector('#gql_limit');
    const $offset = root.querySelector('#gql_offset');
    const out = root.querySelector('#gqlQueryOut');
    const status = root.querySelector('#gqlStatus');
    const tbody = root.querySelector('#gqlTable');
    if (!btnRun || btnRun.dataset.bound) return;

    const QUERY = `
      query Patients($diagnoses: [String!], $doctorId: Int, $orderBy: PatientOrder, $limit: Int, $offset: Int) {
        patients(diagnoses: $diagnoses, doctorId: $doctorId, orderBy: $orderBy, limit: $limit, offset: $offset) {
          total
          items { id fullName }
          limit
          offset
        }
      }`.trim();

    function parseDiagnoses(v) {
      return (v || '').split(',').map(s => s.trim()).filter(Boolean);
    }
    function buildVars(preview = false) {
      const diagnoses = parseDiagnoses($diag?.value);
      const doctorId = ($doc?.value || '').trim();
      const v = {
        diagnoses: diagnoses.length ? diagnoses : null,
        doctorId: doctorId ? Number(doctorId) : null,
        orderBy: ($order?.value || 'ID_ASC'),
        limit: Math.max(1, Number($limit?.value || 50)),
        offset: Math.max(0, Number($offset?.value || 0)),
      };
      if (preview) return v;
      Object.keys(v).forEach(k => v[k] == null && delete v[k]);
      return v;
    }

    btnRun.addEventListener('click', async (ev) => {
      ev.stopImmediatePropagation();
      ev.stopPropagation();
      ev.preventDefault();

      status.textContent = 'Выполняю…';
      tbody.innerHTML = '';
      try {
        const data = await fetchGql(QUERY, buildVars(false));
        const items = (data?.patients?.items) || [];
        const total = data?.patients?.total ?? items.length;
        for (const p of items) {
          const tr = document.createElement('tr');
          tr.innerHTML = `<td>${p.id}</td><td>${p.fullName}</td>`;
          tbody.appendChild(tr);
        }
        if (!items.length) {
          const tr = document.createElement('tr');
          tr.innerHTML = `<td colspan="2" class="muted">Ничего не найдено</td>`;
          tbody.appendChild(tr);
        }
        status.textContent = `Найдено: ${total}`;
      } catch (e) {
        status.textContent = `Ошибка: ${(e && e.message) || e}`;
      }
    }, true);

    btnShow?.addEventListener('click', (ev) => {
      ev.stopImmediatePropagation();
      ev.stopPropagation();
      ev.preventDefault();

      const vars = buildVars(true);
      out.textContent = [
        'query Patients($diagnoses: [String!], $doctorId: Int, $orderBy: PatientOrder, $limit: Int, $offset: Int) {',
        '  patients(diagnoses: $diagnoses, doctorId: $doctorId, orderBy: $orderBy, limit: $limit, offset: $offset) {',
        '    total',
        '    items { id fullName }',
        '    limit',
        '    offset',
        '  }',
        '}',
        '',
        'variables = ' + JSON.stringify(vars, null, 2)
      ].join('\n');
    }, true);

    btnRun.dataset.bound = '1';
  }

  function wireDoctor(root) {
    const btn = root.querySelector('#btnRunDoctor');
    const $id = root.querySelector('#doc_id');
    const tbody = root.querySelector('#doctorTable');
    const out = root.querySelector('#docQueryOut');
    const status = root.querySelector('#docStatus');
    if (!btn || btn.dataset.bound) return;

    const QUERY = `
      query Doctor($id: Int!) {
        doctor(id: $id) { id fullName specialty room }
      }`.trim();

    btn.addEventListener('click', async (ev) => {
      ev.stopImmediatePropagation();
      ev.stopPropagation();
      ev.preventDefault();

      const raw = ($id?.value || '').trim();
      if (!raw) { status.textContent = 'Укажите ID врача'; return; }
      const id = Number(raw);
      if (!Number.isInteger(id) || id <= 0) { status.textContent = 'ID должен быть положительным целым'; return; }

      out.textContent = [
        'query Doctor($id: Int!) {',
        '  doctor(id: $id) { id fullName specialty room }',
        '}',
        '',
        'variables = ' + JSON.stringify({ id }, null, 2)
      ].join('\n');

      status.textContent = 'Выполняю…';
      tbody.innerHTML = '';
      try {
        const data = await fetchGql(QUERY, { id });
        const d = data?.doctor || null;
        if (!d) {
          const tr = document.createElement('tr');
          tr.innerHTML = `<td colspan="4" class="muted">Врач не найден</td>`;
          tbody.appendChild(tr);
          status.textContent = 'Готово';
          return;
        }
        const tr = document.createElement('tr');
        tr.innerHTML = `<td>${d.id}</td><td>${d.fullName}</td><td>${d.specialty || ''}</td><td>${d.room || ''}</td>`;
        tbody.appendChild(tr);
        status.textContent = 'Готово';
      } catch (e) {
        status.textContent = `Ошибка: ${(e && e.message) || e}`;
      }
    }, true);

    btn.dataset.bound = '1';
  }

  function tryWire() {
    if (!host) return;
    const root = host;
    if (root.querySelector('#btnRunGql') && root.querySelector('#gqlTable')) wirePatients(root);
    if (root.querySelector('#btnRunDoctor') && root.querySelector('#doctorTable')) wireDoctor(root);
  }

  tryWire();
  const mo = new MutationObserver(() => tryWire());
  mo.observe(host, { childList: true, subtree: true });
})();
