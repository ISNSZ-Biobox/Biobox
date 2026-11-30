class DnaProgress extends HTMLElement {
  static get observedAttributes() {
    return ["pairs", "twist", "width", "thickness", "speed", "depth"];
  }

  connectedCallback() {
    if (this._ready) return;
    this._ready = true;
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const root = this.shadowRoot || this.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host {
          --dna-idle: #93bb05;
          --dna-idle-glow: rgba(147, 187, 5, .85);
          --dna-idle-secondary: #76c457;
          --dna-idle-secondary-glow: rgba(118, 196, 87, .85);
          --dna-done: #e0ffd4;
          --dna-done-glow: rgba(224, 255, 212, .95);
          --dna-open: #ff7000;
          --dna-open-glow: rgba(255, 112, 0, .95);
          --dna-hover: #e0ffd4;
          --dna-hover-glow: rgba(224, 255, 212, 1);
          position: absolute;
          top: 0;
          left: 50%;
          width: var(--dna-host-width, 60%);
          height: 100%;
          transform: translateX(-50%);
          pointer-events: none;
        }
        :host([hidden]) { display: none; }
        .helix { position: absolute; inset: 0; }
        .row {
          position: absolute;
          left: 0;
          width: 100%;
          transform-style: preserve-3d;
          pointer-events: auto;
          cursor: pointer;
        }
        .nt {
          position: absolute;
          top: 0;
          height: 100%;
          transform-style: preserve-3d;
          --shade: 1;
        }
        .nt:nth-child(2) {
          --dna-idle: var(--dna-idle-secondary);
          --dna-idle-glow: var(--dna-idle-secondary-glow);
        }
        .f {
          position: absolute;
          background: var(--dna-idle);
          backface-visibility: hidden;
          filter: brightness(calc(var(--shade) * var(--lit)));
          transition: background .5s ease, box-shadow .5s ease;
        }
        .front, .back {
          inset: 0;
          --lit: 1;
          border-radius: 1px;
          box-shadow: 0 0 10px var(--dna-idle-glow);
        }
        .front { transform: translateZ(calc(var(--d) / 2)); }
        .back { transform: rotateY(180deg) translateZ(calc(var(--d) / 2)); }
        .left, .right {
          top: 0;
          height: 100%;
          width: var(--d);
          --lit: .9;
        }
        .left { left: 0; transform: translateX(calc(var(--d) / -2)) rotateY(-90deg); }
        .right { right: 0; transform: translateX(calc(var(--d) / 2)) rotateY(90deg); }
        .top, .bottom { left: 0; width: 100%; height: var(--d); }
        .top { top: 0; --lit: .95; transform: translateY(calc(var(--d) / -2)) rotateX(90deg); }
        .bottom { bottom: 0; --lit: .82; transform: translateY(calc(var(--d) / 2)) rotateX(-90deg); }
        .row.done .f { background: var(--dna-done); }
        .row.done .front, .row.done .back { box-shadow: 0 0 14px var(--dna-done-glow); }
        .row.open .f { background: var(--dna-open); }
        .row.open .front, .row.open .back { box-shadow: 0 0 14px var(--dna-open-glow); }
        .row:hover .f { background: var(--dna-hover); }
        .row:hover .front, .row:hover .back { box-shadow: 0 0 14px var(--dna-hover-glow); }
      </style>
      <div class="helix" part="helix"></div>`;

    this.helix = root.querySelector(".helix");
    this.layout = this.layout.bind(this);
    this.updateProgress = this.updateProgress.bind(this);
    this.updateOpenMarkers = this.updateOpenMarkers.bind(this);
    this.handleConceptLayoutChange = this.handleConceptLayoutChange.bind(this);
    this.toggleVisibility = this.toggleVisibility.bind(this);
    this.tick = this.tick.bind(this);

    this.visibilityToggle = this.parentElement?.querySelector(".contents-progress-toggle");
    this.visibilityToggle?.addEventListener("click", this.toggleVisibility);
    this.readSettings();
    this.conceptStacks = document.getElementById("concept-stacks");
    this.openStateObserver = new MutationObserver(this.handleConceptLayoutChange);
    if (this.conceptStacks) {
      this.openStateObserver.observe(this.conceptStacks, {
        subtree: true,
        attributes: true,
        attributeFilter: ["aria-expanded"]
      });
      this.conceptStacks.addEventListener("transitionend", this.handleConceptLayoutChange);
    }

    this.build();
    window.addEventListener("resize", this.layout);
    window.addEventListener("scroll", this.updateProgress, { passive: true });
    this.start = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  disconnectedCallback() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.layout);
    window.removeEventListener("scroll", this.updateProgress);
    this.openStateObserver?.disconnect();
    this.conceptStacks?.removeEventListener("transitionend", this.handleConceptLayoutChange);
    this.visibilityToggle?.removeEventListener("click", this.toggleVisibility);
    this._ready = false;
  }

  attributeChangedCallback(name) {
    if (!this._ready) return;
    const oldN = this.n;
    this.readSettings();
    if (name === "pairs" && this.n !== oldN) this.build();
    else this.layout();
  }

  readSettings() {
    const num = (key, fallback) => {
      const value = parseFloat(this.getAttribute(key));
      return Number.isNaN(value) ? fallback : value;
    };
    const width = this.getAttribute("width") || "60%";
    this.n = Math.max(2, Math.round(num("pairs", 49)));
    this.twist = num("twist", 8) * Math.PI / 180;
    this.period = Math.max(0.5, num("speed", 40)) * 1000;
    this.thickness = Math.min(1, Math.max(0.05, num("thickness", 56) / 100));
    this.style.setProperty("--dna-host-width", width.endsWith("%") ? width : `${num("width", 60)}px`);
    this.style.setProperty("--d", `${Math.max(0, num("depth", 1))}px`);
  }

  build() {
    this.helix.innerHTML = "";
    this.rows = [];
    for (let i = 0; i < this.n; i++) {
      const row = document.createElement("div");
      row.className = "row";
      row.setAttribute("role", "button");
      row.setAttribute("tabindex", "0");
      row.setAttribute("aria-label", `Scroll to progress point ${i + 1} of ${this.n}`);
      const a = document.createElement("div");
      const b = document.createElement("div");
      a.className = b.className = "nt";
      for (const el of [a, b]) {
        for (const face of ["back", "left", "right", "top", "bottom", "front"]) {
          const faceElement = document.createElement("div");
          faceElement.className = `f ${face}`;
          el.append(faceElement);
        }
      }
      row.append(a, b);
      this.helix.append(row);

      const hash = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
      const fraction = hash > 0.5 ? 0.62 : 0.38;
      const gap = 0.03;
      a.style.left = "0%";
      a.style.width = `${(fraction - gap / 2) * 100}%`;
      b.style.left = `${(fraction + gap / 2) * 100}%`;
      b.style.width = `${(1 - fraction - gap / 2) * 100}%`;

      row.addEventListener("click", () => this.jumpToLinkedRow(i));
      row.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this.jumpToLinkedRow(i);
      });
      this.rows.push({ row, a, b, ca: fraction - 1, cb: fraction });
    }
    this.layout();
    this.updateProgress();
  }

  layout() {
    const step = this.helix.clientHeight / this.n;
    const height = step * this.thickness;
    const inset = (step - height) / 2;
    this.rows.forEach((item, index) => {
      item.row.style.top = `${index * step}px`;
      item.row.style.height = `${step}px`;
      for (const strand of [item.a, item.b]) {
        strand.style.top = `${inset}px`;
        strand.style.height = `${height}px`;
      }
    });
    this.updateOpenMarkers();
    this.tick(performance.now(), true);
  }

  tick(now, once) {
    const rotation = this.reduce ? 0 : ((now - (this.start || now)) / this.period) * Math.PI * 2;
    for (let i = 0; i < this.n; i++) {
      const item = this.rows[i];
      const angle = i * this.twist + rotation;
      item.row.style.transform = `perspective(260px) rotateY(${angle}rad)`;
      const depth = Math.sin(angle);
      item.a.style.setProperty("--shade", (0.92 - 0.12 * item.ca * depth).toFixed(3));
      item.b.style.setProperty("--shade", (0.92 - 0.12 * item.cb * depth).toFixed(3));
    }
    if (once !== true && !this.reduce) this.raf = requestAnimationFrame(this.tick);
  }

  scrollFraction() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 1;
  }

  updateProgress() {
    const active = Math.min(this.n - 1, Math.floor(this.scrollFraction() * this.n));
    this.rows.forEach((item, index) => item.row.classList.toggle("done", index === active));
  }

  updateOpenMarkers() {
    if (!this.rows) return;
    const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const openRows = new Set();
    document.querySelectorAll(".concept-item-header[aria-expanded='true']").forEach((header) => {
      const item = header.closest(".concept-item");
      if (!item) return;
      const pageTop = item.getBoundingClientRect().top + window.scrollY;
      const fraction = Math.min(1, Math.max(0, pageTop / max));
      openRows.add(Math.min(this.n - 1, Math.floor(fraction * this.n)));
    });
    this.openRows = openRows;
    this.rows.forEach((item, index) => item.row.classList.toggle("open", openRows.has(index)));
  }

  handleConceptLayoutChange() {
    this.updateProgress();
    this.updateOpenMarkers();
  }

  toggleVisibility() {
    const show = this.hasAttribute("hidden");
    this.toggleAttribute("hidden", !show);
    this.visibilityToggle.setAttribute("aria-expanded", String(show));
    this.visibilityToggle.setAttribute("aria-label", `${show ? "Hide" : "Show"} scroll indicator`);
    this.visibilityToggle.textContent = show ? "−" : "+";
  }

  jumpToLinkedRow(index) {
    let targetIndex = index;
    if (!this.openRows?.has(index)) {
      if (this.openRows?.has(index - 1)) targetIndex = index - 1;
      else if (this.openRows?.has(index + 1)) targetIndex = index + 1;
    }
    this.jumpTo(targetIndex);
  }

  jumpTo(index) {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const top = Math.max(0, max * ((index + 0.5) / this.n) - 150);
    window.scrollTo({
      top,
      behavior: this.reduce ? "auto" : "smooth"
    });
  }
}

customElements.define("dna-progress", DnaProgress);
