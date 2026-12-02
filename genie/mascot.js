import * as T from "three";
import { createGenie } from "./character.js";
import { createMaterials } from "./fabric.js";
import { GREETING_MS, TYPING_MS, createGenieMotion, resolveState } from "./motion.js";
import { lightGenie, setRenderStyle } from "./scene.js";

export function mountGenieMascot({
  region, stage, trigger, canvas, composer, sleepCue, onState = () => {},
  speed = 1, inactivityMs = 60000,
}) {
  const events = new AbortController();
  const signal = events.signal;
  const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(max-width: 650px), (pointer: coarse)");
  const guest = {
    activeUntil: -Infinity, typingUntil: 0, sleepAt: 0,
    composing: false, focused: false, hovering: false, tracking: false,
  };
  let lastActivity = performance.now();
  let state;
  let gazeX = 0, gazeY = 0;
  let timer, frameId = 0, lastPaint, nextPaint = 0;
  let sleepTime = 0;
  let inView = true;
  let needsPaint = true;
  let lost = false;
  let renderer, scene, camera, environment, motion, materials;
  let activeStarted = -Infinity;
  const canDraw = () => motion && !lost && inView && !document.hidden && !signal.aborted;

  stage.dataset.renderer = "loading";
  function draw(now) {
    frameId = 0;
    if (!canDraw()) return;
    const reduced = motionPreference.matches;
    const interval = state === "sleeping" ? 1000 / 15 : 1000 / (compact.matches ? 24 : 30);
    if (needsPaint || now >= nextPaint - .5) {
      const dt = lastPaint === undefined ? 1 / 30 : Math.min((now - lastPaint) / 1000, .08);
      nextPaint = now + interval - Math.min(interval - 1, Math.max(0, now - nextPaint));
      if (lastPaint === undefined || needsPaint) nextPaint = now + interval;
      lastPaint = now;
      needsPaint = false;
      let x = 0, y = 0;
      if (state === "focus" || state === "typing") {
        const a = stage.getBoundingClientRect();
        const b = composer.getBoundingClientRect();
        x = T.MathUtils.clamp((b.x + b.width / 2 - a.x - a.width / 2) / a.width, -1, 1);
        y = T.MathUtils.clamp((a.y + a.height * .43 - b.y - b.height / 2) / a.height, -1, 1);
      } else if (state === "looking" || state === "hover") {
        x = gazeX;
        y = gazeY;
      }
      motion.poseFrame({ state, dt, speed, reduced, gazeX: x, gazeY: y, greeting: (now - activeStarted) * speed / GREETING_MS });
      renderer.render(scene, camera);
      if (stage.dataset.renderer !== "ready") stage.dataset.renderer = "ready";
      if (state === "sleeping" && !reduced) {
        sleepTime += dt * speed;
        const z = (sleepTime + 9) % 14;
        sleepCue.style.opacity = String(z < 2.2 ? Math.sin(Math.PI * z / 2.2) ** 2 * .68 : 0);
        sleepCue.style.transform = `translateY(${-12 * Math.min(z, 2.2)}px)`;
      }
    }
    if (!reduced) frameId = requestAnimationFrame(draw);
  }

  function requestPaint() {
    needsPaint = true;
    if (canDraw() && !frameId) frameId = requestAnimationFrame(draw);
  }

  function pause() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    lastPaint = undefined;
    nextPaint = 0;
  }

  function sync(now = performance.now()) {
    clearTimeout(timer);
    guest.sleepAt = lastActivity + inactivityMs;
    const next = resolveState(now, guest);
    if (next !== state) {
      state = next;
      stage.dataset.state = next;
      sleepTime = 0;
      sleepCue.style.opacity = "0";
      onState(next);
      requestPaint();
    }
    if (!document.hidden) {
      const deadline = Math.min(
        guest.activeUntil > now ? guest.activeUntil : Infinity,
        guest.typingUntil > now ? guest.typingUntil : Infinity,
        guest.sleepAt > now && !guest.composing ? guest.sleepAt : Infinity,
      );
      if (Number.isFinite(deadline)) timer = setTimeout(sync, Math.ceil(deadline - now));
    }
  }

  function activity() {
    lastActivity = performance.now();
    sync(lastActivity);
  }

  function resetPointer() {
    guest.tracking = guest.hovering = false;
    gazeX = gazeY = 0;
    sync();
  }

  region.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") {
      guest.tracking = stage.contains(event.target);
      guest.hovering = guest.tracking && trigger.contains(event.target);
      if (guest.tracking) {
        const box = trigger.getBoundingClientRect();
        gazeX = T.MathUtils.clamp((event.clientX - box.x - box.width / 2) / (box.width * .49), -1, 1);
        gazeY = T.MathUtils.clamp((box.y + box.height * .47 - event.clientY) / (box.height * .49), -1, 1);
      }
    }
    activity();
  }, { signal, passive: true });
  stage.addEventListener("pointerleave", resetPointer, { signal });
  region.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch") {
      guest.tracking = guest.hovering = false;
      gazeX = gazeY = 0;
    }
    activity();
  }, { signal, passive: true });
  region.addEventListener("focusin", activity, { signal });
  window.addEventListener("blur", resetPointer, { signal });

  trigger.addEventListener("click", () => {
    const now = performance.now();
    if (guest.activeUntil <= now) {
      activeStarted = now;
      guest.activeUntil = now + (motionPreference.matches ? GREETING_MS : GREETING_MS / speed);
    }
    activity();
  }, { signal });
  composer.addEventListener("focus", () => {
    guest.focused = true;
    activity();
  }, { signal });
  composer.addEventListener("blur", () => {
    guest.focused = guest.composing = false;
    guest.typingUntil = 0;
    sync();
  }, { signal });
  function typed() {
    guest.typingUntil = performance.now() + TYPING_MS;
    activity();
  }
  composer.addEventListener("input", typed, { signal });
  composer.addEventListener("compositionstart", () => {
    guest.composing = true;
    activity();
  }, { signal });
  composer.addEventListener("compositionend", () => {
    guest.composing = false;
    typed();
  }, { signal });
  composer.form?.addEventListener("submit", () => {
    guest.typingUntil = 0;
    activity();
  }, { signal });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
    resetPointer();
    requestPaint();
  }, { signal });
  motionPreference.addEventListener("change", () => {
    sleepCue.style.opacity = "0";
    pause();
    requestPaint();
  }, { signal });

  const intersection = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    if (inView) {
      sync();
      requestPaint();
    } else pause();
  });
  intersection.observe(stage);

  function resize() {
    if (!renderer) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, compact.matches ? 1.35 : 1.75, 900 / Math.max(width, height)));
    renderer.setSize(width, height, false);
    requestPaint();
  }
  const sizing = new ResizeObserver(resize);
  sizing.observe(canvas);
  window.addEventListener("resize", resize, { signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    stage.dataset.renderer = "fallback";
    pause();
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    requestPaint();
  }, { signal });

  function disposeScene() {
    const release = new Set();
    scene?.traverse((object) => {
      if (object.geometry) release.add(object.geometry);
      for (const material of [object.material].flat().filter(Boolean)) release.add(material);
      if (object.shadow) release.add(object.shadow);
    });
    for (const material of Object.values(materials ?? {})) {
      release.add(material);
      if (material.map) release.add(material.map);
    }
    release.forEach((resource) => resource.dispose());
    environment?.dispose();
    renderer?.dispose();
  }

  async function start() {
    try {
      renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.setClearColor(0x000000, 0);
      setRenderStyle(renderer);
      scene = new T.Scene();
      camera = new T.PerspectiveCamera(27, 1, .05, 45);
      const target = new T.Vector3(.035, 1.79, 0);
      const yaw = T.MathUtils.degToRad(-18), pitch = T.MathUtils.degToRad(6.2);
      camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
        .multiplyScalar(12.4).add(target);
      camera.lookAt(target);
      renderer.shadowMap.enabled = !compact.matches;
      renderer.shadowMap.type = T.PCFShadowMap;
      environment = lightGenie(scene, renderer, compact.matches ? 0 : 512);
      materials = await createMaterials();
      if (signal.aborted) {
        for (const material of Object.values(materials)) {
          material.map?.dispose();
          material.dispose();
        }
        return;
      }
      const root = createGenie(materials, compact.matches);
      scene.add(root);
      motion = createGenieMotion(root);
      resize();
    } catch {
      if (!signal.aborted) {
        stage.dataset.renderer = "fallback";
        disposeScene();
        renderer = undefined;
      }
    }
  }

  sync();
  void start();

  return {
    setOptions(options) {
      const now = performance.now();
      if (Number.isFinite(options.speed)) {
        const updated = T.MathUtils.clamp(options.speed, .5, 1.5);
        if (now < guest.activeUntil && !motionPreference.matches) {
          activeStarted = now - (now - activeStarted) * speed / updated;
          guest.activeUntil = activeStarted + GREETING_MS / updated;
        }
        speed = updated;
      }
      if (Number.isFinite(options.inactivityMs)) inactivityMs = Math.max(5000, options.inactivityMs);
      sync(now);
      requestPaint();
    },
    destroy() {
      if (signal.aborted) return;
      events.abort();
      sizing.disconnect();
      intersection.disconnect();
      clearTimeout(timer);
      pause();
      disposeScene();
    },
  };
}
