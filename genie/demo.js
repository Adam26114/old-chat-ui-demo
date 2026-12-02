const params = new URLSearchParams(location.search);

async function openTurnaround() {
  document.querySelector("#turnaround").hidden = false;
  if (params.has("capture")) document.querySelector(".return-link").hidden = true;
  const { startTurnaround } = await import("./viewer.js");
  await startTurnaround();
}

async function openDemo() {
  const demo = document.querySelector("#demo");
  demo.hidden = false;
  const stage = document.querySelector("#mascot-stage");
  const composer = document.querySelector("#demo-message");
  const chat = document.querySelector("#demo-chat");
  const conversation = document.querySelector("#conversation");

  // A local conversation gives the character real focus and input events.
  chat.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = composer.value.trim();
    if (!text) return;
    const answer = /check.in|arrival|room ready/i.test(text)
      ? "Check-in begins at 3 p.m. If you arrive early, we can hold your bags."
      : /breakfast|coffee/i.test(text)
        ? "Breakfast is served from 7 to 10:30 a.m. in the dining room."
        : /bag|luggage/i.test(text)
          ? "Yes, leave your bags with the front desk before check-in or after check-out."
          : "In this demo I can help with check-in, breakfast, and luggage storage.";
    for (const [side, message] of [["guest", text], ["assistant", answer]]) {
      const line = document.createElement("p");
      line.className = `message ${side}`;
      line.textContent = message;
      conversation.append(line);
    }
    composer.value = "";
    composer.focus({ preventScroll: true });
    conversation.scrollTop = conversation.scrollHeight;
  });

  composer.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      chat.requestSubmit();
    }
  });

  const { mountGenieMascot } = await import("./mascot.js");
  const labels = {
    natural: "Natural", hover: "Hover", active: "Active", focus: "Focus",
    typing: "Typing", sleeping: "Sleeping", looking: "Looking at cursor",
  };
  const pose = document.querySelector("#mascot-pose");
  const mascot = mountGenieMascot({
    region: demo,
    stage,
    trigger: stage.querySelector("button"),
    canvas: stage.querySelector("canvas"),
    composer,
    sleepCue: stage.querySelector(".sleep-cue"),
    onState: (state) => { pose.value = labels[state]; },
  });
  const speed = document.querySelector("#motion-speed");
  const sleepDelay = document.querySelector("#sleep-delay");
  document.querySelector(".settings-fields").addEventListener("change", () => {
    mascot.setOptions({ speed: Number(speed.value), inactivityMs: Number(sleepDelay.value) });
  });
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) mascot.destroy();
  });
}

const studio = params.get("mode") === "studio" || ["view", "capture", "material"].some((key) => params.has(key));
void (studio ? openTurnaround() : openDemo());
