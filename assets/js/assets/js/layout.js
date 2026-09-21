/* ==========================================================================
   Renders the shared header (menu) and footer on every page.
   Content lives in site-config.js. This file only builds the markup and
   wires up the mobile menu and dropdowns.
   ========================================================================== */
(() => {
  "use strict";

  const site = window.SITE;
  if (!site) {
    console.error("site-config.js must load before layout.js");
    return;
  }

  // Pages in subfolders set <body data-base="../"> so links still resolve.
  const base = document.body.dataset.base || "";

  let here = location.pathname.split("/").pop() || "index.html";
  if (!here.includes(".")) here += ".html"; // GitHub Pages serves /about as about.html

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const url = (href) => (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(href) ? href : base + href);
  const isExternal = (href) => /^https?:/i.test(href);
  const isCurrent = (href) => href.split("#")[0].split("?")[0] === here;

  const link = (item, cls) =>
    `<a class="${cls}" href="${esc(url(item.href))}"` +
    (isCurrent(item.href) ? ' aria-current="page"' : "") +
    (isExternal(item.href) ? ' target="_blank" rel="noopener noreferrer"' : "") +
    `>${esc(item.label)}</a>`;

  /* ---------- Header ---------- */
  const navItem = (item) => {
    if (!item.children || !item.children.length) {
      return `<li class="nav-item">${link(item, "nav-link")}</li>`;
    }
    const active = item.children.some((c) => isCurrent(c.href)) ? " is-active" : "";
    return `
      <li class="nav-item has-children${active}">
        ${link(item, "nav-link")}
        <button class="submenu-toggle" type="button" aria-expanded="false"
                aria-label="Show ${esc(item.label)} submenu"></button>
        <ul class="submenu">
          ${item.children.map((c) => `<li>${link(c, "submenu-link")}</li>`).join("")}
        </ul>
      </li>`;
  };

  const header = document.getElementById("site-header");
  if (header) {
    header.innerHTML = `
      <div class="container header-inner">
        <a class="brand" href="${esc(url("index.html"))}">${esc(site.name)}</a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
          <span class="sr-only">Menu</span>
          <span class="nav-toggle-bars" aria-hidden="true"></span>
        </button>
        <nav id="site-nav" class="site-nav" aria-label="Main">
          <ul class="nav-list">${site.nav.map(navItem).join("")}</ul>
          ${site.cta ? link(site.cta, "btn") : ""}
        </nav>
      </div>`;

    const toggle = header.querySelector(".nav-toggle");

    const closeAll = () => {
      header.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      header.querySelectorAll(".has-children.is-open").forEach((li) => {
        li.classList.remove("is-open");
        li.querySelector(".submenu-toggle").setAttribute("aria-expanded", "false");
      });
    };

    toggle.addEventListener("click", () => {
      const open = header.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });

    header.querySelectorAll(".submenu-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const li = btn.closest(".nav-item");
        const open = li.classList.toggle("is-open");
        btn.setAttribute("aria-expanded", String(open));
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const wasOpen = header.classList.contains("is-open");
      closeAll();
      if (wasOpen) toggle.focus();
    });

    document.addEventListener("click", (e) => {
      if (!header.contains(e.target)) closeAll();
    });
  }

  /* ---------- Footer ---------- */
  const footer = document.getElementById("site-footer");
  if (footer) {
    const f = site.footer || {};
    const columns = (f.columns || [])
      .map(
        (col) => `
        <div class="footer-col">
          <h2 class="footer-title">${esc(col.title)}</h2>
          <ul class="footer-list">
            ${col.links.map((l) => `<li>${link(l, "footer-link")}</li>`).join("")}
          </ul>
        </div>`
      )
      .join("");

    const legal = (f.legal || []).map((l) => `<li>${link(l, "footer-link")}</li>`).join("");

    footer.innerHTML = `
      <div class="container footer-grid">
        <div class="footer-brand">
          <a class="brand" href="${esc(url("index.html"))}">${esc(site.name)}</a>
          <p>${esc(site.tagline)}</p>
        </div>
        ${columns}
      </div>
      <div class="container footer-bottom">
        <p>&copy; ${new Date().getFullYear()} ${esc(site.name)}. All rights reserved.</p>
        ${legal ? `<ul class="footer-list footer-legal">${legal}</ul>` : ""}
      </div>`;
  }
})();