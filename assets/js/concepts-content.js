(() => {
  const stacks = document.getElementById("concept-stacks");
  if (!stacks) return;

  stacks.querySelectorAll(".concept-item[data-label-prefix][data-label-numbers]").forEach((item) => {
    const prefix = item.getAttribute("data-label-prefix");
    const numbers = item.getAttribute("data-label-numbers");
    const labels = item.querySelector(".concept-item-labels");
    const itemName = item.querySelector(".concept-item-title")?.textContent.trim() || "(untitled)";
    if (!prefix || !numbers || !labels) {
      console.error(`Incomplete labels for concept item ${itemName}.`);
      return;
    }

    numbers.split(",").forEach((number) => {
      const trimmedNumber = number.trim();
      if (!/^\d+$/.test(trimmedNumber)) {
        console.error(`Invalid section number "${trimmedNumber}" for ${itemName}.`);
        return;
      }

      const label = document.createElement("p");
      label.className = "concept-item-label";
      label.textContent = `${prefix}.${trimmedNumber}`;
      labels.append(label);
    });

    if (item.classList.contains("hl")) {
      const hlLabel = document.createElement("p");
      hlLabel.className = "concept-item-label concept-item-hl-label";
      hlLabel.textContent = "HL";
      labels.append(hlLabel);
    }
  });

  const sectionLinks = [...document.querySelectorAll('.contents-option[href^="#concept-stack-"]')];
  const sidebar = document.querySelector(".contents-sidebar");
  const activeIndicator = document.createElement("span");
  activeIndicator.className = "contents-active-indicator";
  activeIndicator.setAttribute("aria-hidden", "true");
  sidebar?.prepend(activeIndicator);

  const sections = sectionLinks
    .map((link) => {
      const section = document.getElementById(link.hash.slice(1));
      if (!section) {
        console.error(`Missing concept section for ${link.hash}.`);
        return null;
      }
      return { link, section };
    })
    .filter(Boolean);

  const updateCurrentSection = () => {
    if (!sections.length) return;

    const header = document.querySelector(".site-header");
    const activeLine = (header?.getBoundingClientRect().bottom ?? 0) + 24;
    let currentSection = sections[0];

    for (const entry of sections) {
      if (entry.section.getBoundingClientRect().top > activeLine) break;
      currentSection = entry;
    }

    for (const entry of sections) {
      if (entry === currentSection) {
        entry.link.setAttribute("aria-current", "location");
      } else {
        entry.link.removeAttribute("aria-current");
      }
    }

    if (sidebar) {
      const sidebarRect = sidebar.getBoundingClientRect();
      const linkRect = currentSection.link.getBoundingClientRect();
      activeIndicator.style.width = `${linkRect.width}px`;
      activeIndicator.style.height = `${linkRect.height}px`;
      activeIndicator.style.transform =
        `translate(${linkRect.left - sidebarRect.left}px, ${linkRect.top - sidebarRect.top}px)`;
    }
  };

  let sectionUpdateQueued = false;
  const scheduleSectionUpdate = () => {
    if (sectionUpdateQueued) return;
    sectionUpdateQueued = true;
    requestAnimationFrame(() => {
      sectionUpdateQueued = false;
      updateCurrentSection();
    });
  };

  window.addEventListener("scroll", scheduleSectionUpdate, { passive: true });
  window.addEventListener("resize", scheduleSectionUpdate);
  updateCurrentSection();

  const setItemExpanded = (header, expanded) => {
    const contentId = header.getAttribute("aria-controls");
    const content = contentId ? document.getElementById(contentId) : null;
    if (!content) {
      const itemName = header.querySelector(".concept-item-title")?.textContent.trim() || "(untitled)";
      console.error(`Missing expanded content for ${itemName}.`);
      return;
    }

    header.setAttribute("aria-expanded", String(expanded));
    content.setAttribute("aria-hidden", String(!expanded));
    content.inert = !expanded;
  };

  const toggleItem = (header) => {
    setItemExpanded(header, header.getAttribute("aria-expanded") !== "true");
  };

  stacks.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const header = target.closest(".concept-item-header[aria-controls]");
    if (header) toggleItem(header);
  });

  stacks.addEventListener("dblclick", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;

    const item = target.closest(".concept-item");
    const header = item?.querySelector(".concept-item-header[aria-controls]");
    if (header?.getAttribute("aria-expanded") === "true") setItemExpanded(header, false);
  });

  stacks.addEventListener("keydown", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (event.key !== "Enter" && event.key !== " ") return;

    const header = target.closest(".concept-item-header[aria-controls]");
    if (!header) return;

    event.preventDefault();
    toggleItem(header);
  });

  const requestedConceptId = new URLSearchParams(window.location.search).get("concept");
  if (requestedConceptId) {
    const content = document.getElementById(requestedConceptId);
    const item = content?.closest(".concept-item");
    const header = item?.querySelector(".concept-item-header[aria-controls]");
    if (!content || !item || !header) {
      console.error(`Missing concept section for search target ${requestedConceptId}.`);
      return;
    }

    if (header.getAttribute("aria-expanded") !== "true") toggleItem(header);
    header.scrollIntoView({ block: "center" });
  }
})();
