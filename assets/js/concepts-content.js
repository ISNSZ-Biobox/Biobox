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

  let scrollAnimationFrame = null;
  const cancelScrollAnimation = () => {
    if (scrollAnimationFrame === null) return;
    window.cancelAnimationFrame(scrollAnimationFrame);
    scrollAnimationFrame = null;
  };

  const animateScrollTo = (target) => {
    cancelScrollAnimation();
    const start = window.scrollY;
    const distance = target - start;
    const duration = Math.min(1000, Math.max(450, Math.abs(distance) * 0.8));
    const startTime = performance.now();

    const animate = (time) => {
      const progress = Math.min((time - startTime) / duration, 1);
      const eased = progress < 0.5
        ? 4 * progress ** 3
        : 1 - ((-2 * progress + 2) ** 3) / 2;
      window.scrollTo({
        top: start + distance * eased,
        behavior: "instant",
      });

      if (progress < 1) {
        scrollAnimationFrame = window.requestAnimationFrame(animate);
      } else {
        scrollAnimationFrame = null;
      }
    };

    scrollAnimationFrame = window.requestAnimationFrame(animate);
  };

  window.addEventListener("wheel", cancelScrollAnimation, { passive: true });
  window.addEventListener("touchstart", cancelScrollAnimation, { passive: true });
  window.addEventListener("pointerdown", cancelScrollAnimation);

  const setItemExpanded = (header, expanded) => {
    const contentId = header.getAttribute("aria-controls");
    const content = contentId ? document.getElementById(contentId) : null;
    if (!content) {
      const itemName = header.querySelector(".concept-item-title")?.textContent.trim() || "(untitled)";
      console.error(`Missing expanded content for ${itemName}.`);
      return;
    }

    const item = header.closest(".concept-item");
    let closeStrip = item?.querySelector(".concept-item-close-strip");
    if (expanded && item && !closeStrip) {
      closeStrip = document.createElement("button");
      closeStrip.type = "button";
      closeStrip.className = "concept-item-close-strip";
      closeStrip.setAttribute("aria-label", "Close section and scroll upward");
      closeStrip.hidden = true;
      closeStrip.tabIndex = -1;
      closeStrip.addEventListener("click", (event) => {
        event.stopPropagation();
        if (header.getAttribute("aria-expanded") !== "true") return;
        const headerTop = header.getBoundingClientRect().top + window.scrollY;
        const menuHeight = document.querySelector(".site-header")?.getBoundingClientRect().height ?? 0;
        const target = Math.min(
          window.scrollY,
          Math.max(0, headerTop - menuHeight - 80)
        );
        setItemExpanded(header, false);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          window.scrollTo(0, target);
        } else {
          animateScrollTo(target);
        }
      });
      item.append(closeStrip);
    } else if (!expanded && closeStrip) {
      item?.classList.remove("is-close-strip-visible");
      closeStrip.remove();
    }

    header.setAttribute("aria-expanded", String(expanded));
    content.setAttribute("aria-hidden", String(!expanded));
    content.inert = !expanded;
  };

  const setCloseStripVisible = (item, visible) => {
    const closeStrip = item.querySelector(".concept-item-close-strip");
    if (!closeStrip) return;
    item.classList.toggle("is-close-strip-visible", visible);
    closeStrip.hidden = !visible;
    closeStrip.tabIndex = visible ? 0 : -1;
  };

  const isSectionBottomVisible = (item) => {
    const bottom = item.getBoundingClientRect().bottom;
    return bottom >= 0 && bottom <= window.innerHeight;
  };

  const distanceToSectionBottom = (item, x, y) => {
    const rect = item.getBoundingClientRect();
    const closestX = Math.max(rect.left, Math.min(x, rect.right));
    return Math.hypot(x - closestX, y - rect.bottom);
  };

  const isPointerOverCloseStrip = (item, x, y) => {
    const rect = item.getBoundingClientRect();
    return x >= rect.left
      && x <= rect.right
      && y >= rect.bottom - 32
      && y <= rect.bottom;
  };

  let lastPointerPosition = null;
  const updateCloseStrip = (event) => {
    const currentPosition = { x: event.clientX, y: event.clientY };
    const openItems = [...stacks.querySelectorAll('.concept-item-header[aria-expanded="true"]')]
      .map((header) => header.closest(".concept-item"))
      .filter((item) => item && isSectionBottomVisible(item));
    const nearestDistance = (position) => Math.min(
      ...openItems.map((item) => distanceToSectionBottom(item, position.x, position.y))
    );
    const approaching = lastPointerPosition !== null
      && openItems.length > 0
      && nearestDistance(currentPosition) < nearestDistance(lastPointerPosition);
    const nearSectionBottom = openItems.length > 0
      && nearestDistance(currentPosition) <= 144;
    const overCloseStrip = openItems.some((item) => isPointerOverCloseStrip(
      item,
      currentPosition.x,
      currentPosition.y
    ));
    const showCloseStrips = (approaching && nearSectionBottom) || overCloseStrip;
    lastPointerPosition = currentPosition;

    stacks.querySelectorAll('.concept-item-header[aria-expanded="true"]').forEach((header) => {
      const item = header.closest(".concept-item");
      if (!item) return;
      setCloseStripVisible(item, isSectionBottomVisible(item) && showCloseStrips);
    });
  };

  window.addEventListener("pointermove", updateCloseStrip);
  window.addEventListener("scroll", () => {
    stacks.querySelectorAll(".concept-item.is-close-strip-visible").forEach((item) => {
      if (!isSectionBottomVisible(item)) {
        setCloseStripVisible(item, false);
      }
    });
  }, { passive: true });

  const toggleItem = (header) => {
    setItemExpanded(header, header.getAttribute("aria-expanded") !== "true");
  };

  let gapHoveredItem = null;
  const setGapHoveredItem = (item) => {
    if (gapHoveredItem === item) return;
    gapHoveredItem?.classList.remove("is-gap-hovered");
    gapHoveredItem = item;
    gapHoveredItem?.classList.add("is-gap-hovered");
  };

  stacks.addEventListener("pointermove", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest(".concept-item")) {
      setGapHoveredItem(null);
      return;
    }

    const stack = target.closest(".concept-stack");
    if (!stack) {
      setGapHoveredItem(null);
      return;
    }

    const items = [...stack.querySelectorAll(":scope > .concept-item")];
    let hoveredItem = null;
    for (let index = 0; index < items.length - 1; index += 1) {
      const current = items[index].getBoundingClientRect();
      const next = items[index + 1].getBoundingClientRect();
      const gapTop = current.bottom;
      const gapBottom = next.top;
      const withinSharedWidth = event.clientX >= Math.max(current.left, next.left)
        && event.clientX <= Math.min(current.right, next.right);

      if (withinSharedWidth && event.clientY >= gapTop && event.clientY <= gapBottom) {
        hoveredItem = event.clientY < (gapTop + gapBottom) / 2
          ? items[index]
          : items[index + 1];
        break;
      }
    }
    setGapHoveredItem(hoveredItem);
  });

  stacks.addEventListener("pointerleave", () => {
    setGapHoveredItem(null);
  });
  window.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) {
      lastPointerPosition = null;
      stacks.querySelectorAll(".concept-item.is-close-strip-visible").forEach((item) => {
        setCloseStripVisible(item, false);
      });
    }
  });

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
