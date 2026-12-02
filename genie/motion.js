export const GREETING_MS = 650;
export const TYPING_MS = 650;

export function resolveState(now, interaction) {
  if (now < interaction.activeUntil) return "active";
  if (interaction.composing || now < interaction.typingUntil) return "typing";
  if (now >= interaction.sleepAt) return "sleeping";
  if (interaction.focused) return "focus";
  if (interaction.hovering) return "hover";
  if (interaction.tracking) return "looking";
  return "natural";
}

const radians = (degrees) => degrees * Math.PI / 180;
const clamp = (v, max = 1) => Math.max(-max, Math.min(max, v));
const smooth = (x) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};
const pulse = (t, start, peak, end) => smooth((t - start) / (peak - start)) * (1 - smooth((t - peak) / (end - peak)));
const poses = {
  natural: { pitch: 0.025, roll: 0, lean: 0, brow: 0, eyes: 1, smile: .67, shoulder: -.13 },
  looking: { pitch: 0, roll: 0, lean: 0, brow: .008, eyes: 1.02, smile: .58, shoulder: -.12 },
  hover: { pitch: -.022, roll: -.025, lean: .055, brow: .034, eyes: 1.10, smile: .34, shoulder: -.075 },
  active: { pitch: 0, roll: 0, lean: 0, brow: .007, eyes: 1, smile: 0, shoulder: 0 },
  focus: { pitch: .036, roll: -.035, lean: .075, brow: .014, eyes: 1.03, smile: .68, shoulder: -.16 },
  typing: { pitch: .048, roll: -.04, lean: .072, brow: .022, eyes: .97, smile: .74, shoulder: -.17 },
  sleeping: { pitch: .085, roll: .105, lean: 0, brow: -.028, eyes: .075, smile: 1, shoulder: -.24 },
};

/** Pose one rig from elapsed time. Gaze and secondary motion are offsets on top of its interaction pose. */
export function createGenieMotion(root, random = Math.random) {
  const { head, body, tail, ponytail, eyes, lids, brows, waveShoulder, fistShoulder, waveWrist, fistWrist, faceZ, relaxMouth } = root.rig;
  const restHeadRoll = head.rotation.z;
  const restBodyRoll = body.rotation.z;
  let state = "natural";
  let age = 0;
  let clock = 0;
  let nextBlink = 4 + random() * 3;
  let idleAccent = 12 + random() * 8;
  let hoverAccent = false;
  let lastHoverAccent = -10;
  let aimX = 0;
  let aimY = 0;
  let secondaryX = 0;
  let secondaryY = 0;
  let sleeping = 0;
  let idle = 0;
  let wave = 0;
  let wink = 0;
  let typingNod = 0;
  const pose = { ...poses.natural };
  const previous = { ...pose };

  function poseFrame({ state: nextState, dt, speed, reduced, gazeX, gazeY, greeting }) {
    const elapsed = reduced ? 0 : dt * speed;
    const entering = nextState !== state;
    if (entering) {
      Object.assign(previous, pose);
      state = nextState;
      age = 0;
      hoverAccent = state === "hover" && clock - lastHoverAccent >= 10 && random() < .52;
    }
    age += elapsed;
    if (reduced) age = .6;
    clock += elapsed;
    const target = poses[state];
    const blend = reduced ? 1 : smooth(age / (state === "sleeping" ? .55 : state === "active" ? .18 : .26));
    for (const key in target) pose[key] = previous[key] + (target[key] - previous[key]) * blend;

    const aim = reduced ? 1 : 1 - Math.exp(-dt / .12);
    aimX += ((reduced && !["typing", "focus"].includes(state) ? 0 : gazeX) - aimX) * aim;
    aimY += ((reduced && !["typing", "focus"].includes(state) ? 0 : gazeY) - aimY) * aim;
    secondaryX += (aimX - secondaryX) * (1 - Math.exp(-elapsed * 4.6));
    secondaryY += (aimY - secondaryY) * (1 - Math.exp(-elapsed * 4.0));
    sleeping += ((state === "sleeping" ? 1 : 0) - sleeping) * (reduced ? 1 : 1 - Math.exp(-elapsed * 3.8));

    let blink = 0;
    if (clock >= nextBlink) {
      blink = reduced ? 0 : .96 * pulse(clock, nextBlink, nextBlink + .083, nextBlink + .208);
      if (clock > nextBlink + .208) nextBlink = clock + 4 + random() * 3;
    }

    const decay = Math.exp(-elapsed * 14);
    idle = reduced ? 0 : state === "natural" ? pulse(clock, idleAccent, idleAccent + .62, idleAccent + 1.65) : idle * decay;
    if (clock > idleAccent + 1.65) idleAccent = clock + 12 + random() * 8;
    let hoverWave = 0;
    let hoverWink = 0;
    if (state === "hover" && hoverAccent && !reduced) {
      if (age >= .8 && age - elapsed < .8) lastHoverAccent = clock;
      hoverWave = pulse(age, .8, 1.07, 1.55);
      hoverWink = pulse(age, .92, 1.025, 1.17);
    }
    const active = state === "active" ? (reduced ? .38 : greeting) : 0;
    const lift = pulse(active, .10, .34, 1);
    const anticipation = pulse(active, 0, .12, .26);
    wave = reduced || state === "active" ? 0 : Math.max(hoverWave, wave * decay);
    wink = reduced ? (state === "active" ? 1 : 0) :
      Math.max(hoverWink, pulse(active, .12, .32, .78), wink * decay);
    if (state === "active" || wink > .02) blink = 0;
    const followThrough = pulse(active, .21, .49, 1);
    typingNod = reduced ? 0 : state === "typing" ? pulse(age % 4.2, 1.4, 1.56, 1.9) : typingNod * decay;

    const float = reduced ? 0 : (1 - sleeping) * Math.sin(clock * 1.17) * .044 + sleeping * Math.sin(clock * .77) * .027;
    const breath = reduced ? 0 : Math.sin(clock * (1.7 - sleeping * .94)) * .0065;
    root.position.set(0, float + (reduced ? 0 : .205 * lift - .088 * anticipation) - .075 * sleeping, pose.lean);
    root.scale.set(1 + breath + .023 * anticipation, 1 - breath - .025 * anticipation + (reduced ? 0 : .011 * lift), 1 + breath);
    head.rotation.set(
      clamp(-aimY * radians(3.8) + pose.pitch + .053 * typingNod - .039 * lift, radians(4)),
      clamp(aimX * radians(6.8), radians(7)),
      restHeadRoll + pose.roll + .054 * idle - .02 * aimX,
    );
    head.position.z = .02 + pose.lean * .46;
    body.rotation.z = restBodyRoll - .015 * idle - (reduced ? 0 : .013 * lift);
    ponytail.rotation.set(0, reduced ? 0 : -.05 * secondaryX, reduced ? 0 : .029 * Math.sin(clock * 1.17 - .8) + .075 * followThrough);
    tail.rotation.set(
      reduced ? 0 : .03 * secondaryY,
      reduced ? 0 : -.06 * secondaryX + .028 * Math.sin(clock - .65),
      reduced ? 0 : .044 * Math.sin(clock * 1.17 - 1.1) - .086 * followThrough,
    );

    waveShoulder.rotation.z = pose.shoulder + (reduced ? 0 : .17 * lift + .13 * wave);
    fistShoulder.rotation.z = -.36 * pose.shoulder - (reduced ? 0 : .084 * lift + .016 * Math.sin(clock * 1.17 - .6));
    waveWrist.rotation.z = reduced ? 0 : .128 * (wave + lift) * Math.sin(age * (wave > lift ? 18 : 23));
    fistWrist.rotation.x = reduced ? 0 : -.103 * lift + .021 * Math.sin(clock * 1.15 - .35);

    for (const [i, { eye, x, y }] of eyes.entries()) {
      const closure = Math.max(1 - pose.eyes, blink, i === 0 ? wink : 0);
      const ey = y + .048 * aimY + .008 * typingNod;
      const ex = x + .044 * aimX;
      eye.position.set(ex, ey, faceZ(ex, ey) + .015);
      eye.scale.y = Math.max(.07, pose.eyes - Math.max(blink, i === 0 ? wink : 0) * .95);
      lids[i].visible = closure > .80;
      eye.visible = !lids[i].visible;
      brows[i].position.y = pose.brow + .017 * idle + (i === 0 ? .019 * wink : 0);
    }
    relaxMouth(Math.max(0, pose.smile - .39 * idle - .24 * wave + .10 * anticipation));
  }

  return { poseFrame };
}
