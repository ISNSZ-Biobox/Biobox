(() => {
  const scene = document.querySelector(".landing-scene");
  if (!scene) return;

  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const revealThreshold = 80;
  let scrollIntent = 0;
  let searchRevealed = false;
  let touchY = null;
  root.classList.add("scroll-locked");

  const revealSearch = () => {
    if (searchRevealed) return;
    searchRevealed = true;
    document.body.classList.add("has-scrolled");
    window.setTimeout(() => root.classList.remove("scroll-locked"), reducedMotion.matches ? 0 : 500);
  };

  const accumulateScroll = (distance) => {
    if (distance <= 0 || searchRevealed) return;
    scrollIntent += distance;
    if (scrollIntent >= revealThreshold) revealSearch();
  };

  window.addEventListener("wheel", (event) => {
    if (searchRevealed) return;
    event.preventDefault();
    const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? window.innerHeight
        : 1;
    accumulateScroll(event.deltaY * multiplier);
  }, { passive: false });

  window.addEventListener("touchstart", (event) => {
    if (!searchRevealed && event.touches.length === 1) {
      touchY = event.touches[0].clientY;
    }
  }, { passive: true });

  window.addEventListener("touchmove", (event) => {
    if (searchRevealed) return;
    event.preventDefault();
    if (event.touches.length !== 1 || touchY === null) return;
    const nextY = event.touches[0].clientY;
    accumulateScroll(touchY - nextY);
    touchY = nextY;
  }, { passive: false });

  window.addEventListener("touchend", () => {
    touchY = null;
  }, { passive: true });

  document.addEventListener("keydown", (event) => {
    if (searchRevealed || event.altKey || event.ctrlKey || event.metaKey) return;
    if (["ArrowDown", "PageDown", " ", "End"].includes(event.key)) {
      event.preventDefault();
      revealSearch();
    }
  });

  const canHover = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px)");
  if (!canHover.matches || reducedMotion.matches) return;

  const layers = Array.from(scene.querySelectorAll("[data-parallax-depth]"), (element) => ({
    element,
    depth: Number(element.dataset.parallaxDepth),
  }));
  const maxOffset = 22;
  let pointerX = 0;
  let pointerY = 0;
  let animationFrame = 0;

  const updateLayers = () => {
    animationFrame = 0;
    for (const { element, depth } of layers) {
      element.style.setProperty("--parallax-x", `${-pointerX * maxOffset * depth}px`);
      element.style.setProperty("--parallax-y", `${-pointerY * maxOffset * depth}px`);
    }
  };

  const scheduleUpdate = () => {
    if (!animationFrame) animationFrame = window.requestAnimationFrame(updateLayers);
  };

  scene.addEventListener("pointermove", (event) => {
    if (!canHover.matches || event.pointerType !== "mouse") return;
    const bounds = scene.getBoundingClientRect();
    pointerX = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointerY = ((event.clientY - bounds.top) / bounds.height) * 2 - 1;
    scheduleUpdate();
  }, { passive: true });

  scene.addEventListener("pointerleave", () => {
    pointerX = 0;
    pointerY = 0;
    scheduleUpdate();
  }, { passive: true });
})();
