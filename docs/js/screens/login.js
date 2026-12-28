// FactoryCore v3 Corporate Login Screen (Section 3.1)

import { esc } from "../format.js";
import { ROLES, setSession } from "../data.js";
import { icon } from "../components/icons.js";

export function render(container, ctx) {
  const demoButtonsHtml = ROLES.map(
    (role) => `<button type="button" class="demo-role-btn" data-demo-role="${esc(role.id)}">
      <span class="demo-role-info">
        <span class="demo-role-title">${esc(role.title)}</span>
        <span class="demo-role-person">${esc(role.person)}</span>
      </span>
      <span class="text-tertiary">${icon("chevron-right", { size: 16 })}</span>
    </button>`
  ).join("");

  container.innerHTML = `<main class="login-screen">
    <section class="login-card" aria-labelledby="fc-login-title">
      <div class="login-brand">
        <div class="login-logo" aria-hidden="true">FC</div>
        <div class="stack-4">
          <h1 class="t-h2" id="fc-login-title">Вход в FactoryCore</h1>
          <div class="t-label">ООО «УралПолимерПак»</div>
        </div>
      </div>

      <form class="login-form" id="fcLoginForm" novalidate>
        <div class="form-field">
          <label class="form-label" for="fcLoginEmail">Рабочая почта</label>
          <input
            type="email"
            id="fcLoginEmail"
            name="email"
            class="input"
            placeholder="a.ershov@uralpolimerpak.ru"
            autocomplete="username"
          />
        </div>
        <div class="form-field">
          <label class="form-label" for="fcLoginPassword">Пароль</label>
          <input
            type="password"
            id="fcLoginPassword"
            name="password"
            class="input"
            placeholder="Введите пароль"
            autocomplete="current-password"
          />
        </div>
        <button type="submit" class="btn btn-primary w-full">Войти</button>
      </form>

      <div class="login-divider">Демо-доступ</div>

      <div class="demo-roles-list" role="group" aria-label="Быстрый вход по роли">
        ${demoButtonsHtml}
      </div>
    </section>
  </main>`;

  const form = container.querySelector("#fcLoginForm");
  const emailInput = container.querySelector("#fcLoginEmail");

  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const email = emailInput ? emailInput.value.trim() : "";
      const session = setSession("director", email);
      ctx.navigate(session.startRoute);
    });
  }

  container.addEventListener("click", (e) => {
    const roleBtn = e.target.closest("[data-demo-role]");
    if (!roleBtn) return;
    const roleId = roleBtn.getAttribute("data-demo-role");
    const session = setSession(roleId);
    ctx.navigate(session.startRoute);
  });
}
