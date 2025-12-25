const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const storage = window.sessionStorage;
const TOKEN_KEY = "token";

function saveToken(jwt) {
  if (jwt && typeof jwt === "string") storage.setItem(TOKEN_KEY, jwt);
}
function getToken() {
  return storage.getItem(TOKEN_KEY);
}
function clearToken() {
  storage.removeItem(TOKEN_KEY);
}
function toApp() {
  window.location.replace("/app");
}

function setStatus(el, text, kind = "muted") {
  if (!el) return;
  el.textContent = text || "";
  el.className = `status ${kind}`;
}

function togglePassword(peekBtn) {
  const target = peekBtn.getAttribute("data-peek");
  const input = document.querySelector(target);
  if (!input) return;
  input.type = input.type === "password" ? "text" : "password";
  peekBtn.textContent = input.type === "password" ? "👁" : "🙈";
}

(function initTabs() {
  const tabs = $$(".tab");
  const login = $("#view-login");
  const reg = $("#view-register");

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      tabs.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      if (btn.dataset.tab === "login") {
        login.classList.remove("hidden");
        reg.classList.add("hidden");
      } else {
        reg.classList.remove("hidden");
        login.classList.add("hidden");
      }
    });
  });
})();

$$(".peek").forEach((b) => b.addEventListener("click", () => togglePassword(b)));

(async function initPasswordLogin() {
  const btn = $("#btnLogin");
  const status = $("#loginStatus");
  const emailEl = $("#login_email");
  const passEl = $("#login_password");

  btn?.addEventListener("click", async () => {
    const email = (emailEl.value || "").trim();
    const pass = (passEl.value || "").trim();
    if (!email || !pass) {
      setStatus(status, "Введите email и пароль", "warn");
      return;
    }
    btn.disabled = true;
    setStatus(status, "Вхожу…");

    try {
      const body = new URLSearchParams();
      body.set("grant_type", "password");
      body.set("username", email);
      body.set("password", pass);

      const res = await fetch("/auth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      saveToken(data.access_token);
      setStatus(status, "Успешно. Перенаправляю…", "ok");
      toApp();
    } catch (e) {
      setStatus(status, String(e.message || e), "err");
    } finally {
      btn.disabled = false;
    }
  });
})();

(function initRegister() {
  const btn = $("#btnRegister");
  const status = $("#regStatus");
  const emailEl = $("#reg_email");
  const p1 = $("#reg_password");
  const p2 = $("#reg_password2");

  btn?.addEventListener("click", async () => {
    const email = (emailEl.value || "").trim();
    const pass1 = (p1.value || "").trim();
    const pass2 = (p2.value || "").trim();

    if (!email || !pass1 || !pass2) {
      setStatus(status, "Заполните все поля", "warn");
      return;
    }
    if (pass1 !== pass2) {
      setStatus(status, "Пароли не совпадают", "err");
      return;
    }

    btn.disabled = true;
    setStatus(status, "Создаю аккаунт…");

    try {
      const res = await fetch("/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: pass1 }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      saveToken(data.token?.access_token);
      setStatus(status, "Готово. Перенаправляю…", "ok");
      toApp();
    } catch (e) {
      setStatus(status, String(e.message || e), "err");
    } finally {
      btn.disabled = false;
    }
  });
})();

(async function initFirebaseLogin() {
  const googleBtn = $("#btnGoogle");
  const status = $("#googleStatus");


  let cfg = null;
  try {
    const res = await fetch("/auth/firebase-config");
    if (res.ok) cfg = await res.json();
  } catch { }

  if (!cfg) {

    googleBtn?.classList.add("hidden");
    return;
  }

  const [{ initializeApp }] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
  ]);
  const {
    getAuth,
    setPersistence,
    browserSessionPersistence,
    GoogleAuthProvider,
    signInWithPopup,
  } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");

  const app = initializeApp({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket || undefined,
    messagingSenderId: cfg.messagingSenderId || undefined,
    appId: cfg.appId,
    measurementId: cfg.measurementId || undefined,
  });

  const auth = getAuth(app);

  await setPersistence(auth, browserSessionPersistence);

  googleBtn?.addEventListener("click", async () => {
    setStatus(status, "Открываю Google…");
    googleBtn.disabled = true;

    try {
      const provider = new GoogleAuthProvider();

      provider.setCustomParameters({ prompt: "select_account" });

      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      if (!user) throw new Error("Нет данных пользователя");

      const idToken = await user.getIdToken();

      const res = await fetch("/auth/firebase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: idToken }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.detail || `HTTP ${res.status}`);
      }
      const data = await res.json();
      saveToken(data.access_token);
      setStatus(status, "Готово. Перенаправляю…", "ok");
      toApp();
    } catch (e) {
      setStatus(status, String(e.message || e), "err");
    } finally {
      googleBtn.disabled = false;
    }
  });
})();


(function maybeGo() {
  if (getToken()) toApp();
})();
