import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { lightGenie, setRenderStyle } from "./scene.js";
import { createGenie } from "./character.js";
import { createMaterials } from "./fabric.js";

const canvas = document.querySelector("#turnaround canvas"),
  status = document.querySelector("#turnaround [role=status]"),
  nav = document.querySelector("#turnaround nav");
const params = new URLSearchParams(location.search);
export async function startTurnaround() {
  try {
    const renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    const compact = matchMedia("(max-width: 650px)").matches;
    renderer.setPixelRatio(Math.min(devicePixelRatio, compact ? 1.5 : 2));
    setRenderStyle(renderer);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const scene = new T.Scene();
    lightGenie(scene, renderer);
    const camera = new T.PerspectiveCamera(27, 1, 0.05, 45);
    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = 1.8;
    const backdropScene = new T.Scene(),
      backCam = new T.Camera();
    backdropScene.add(
      new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          depthWrite: false,
          depthTest: false,
          vertexShader:
            "varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",
          fragmentShader: `varying vec2 v;void main(){
        vec3 lavender=mix(vec3(.823,.732,.971),vec3(.673,.595,.858),v.y);
        float glow=exp(-4.0*length((v-vec2(.06,1.04))*vec2(1.7,1.4)));
        gl_FragColor=vec4(mix(lavender,vec3(1.,.84,.70),glow*1.29),1.);
      }`,
        }),
      ),
    );
    renderer.autoClear = false;
    const m = await createMaterials();
    const genie = createGenie(m, compact, params.get("material") === "clay");
    scene.add(genie);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(5.3, 4.2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {},
        vertexShader:
          "varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader: `varying vec2 v;void main(){float d=dot(v*vec2(1.,1.35),v*vec2(1.,1.35));gl_FragColor=vec4(.30,.215,.43,.57*exp(-26.*d));}`,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(-0.15, -0.63, -0.1);
    scene.add(shadow);
    const shots = { portrait: [-18, 6.2], side: [-84, 5.8], back: [176, 6.2] };
    let selected = "portrait";
    const draw = () => {
      renderer.clear();
      renderer.render(backdropScene, backCam);
      renderer.clearDepth();
      renderer.render(scene, camera);
    };
    function buttons() {
      for (const b of nav.querySelectorAll("button"))
        b.setAttribute("aria-pressed", String(b.dataset.view === selected));
    }
    function setShot(name) {
      selected = name;
      const [yaw, pitch] = shots[name].map(T.MathUtils.degToRad);
      const dist = Math.max(name === "portrait" ? 11.1 : 11.85, 7.2 / camera.aspect);
      controls.target.set(0.035, 1.76, 0);
      camera.position
        .set(
          Math.sin(yaw) * Math.cos(pitch),
          Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch),
        )
        .multiplyScalar(dist)
        .add(controls.target);
      controls.minDistance = 4.5;
      controls.maxDistance = dist * 1.65;
      controls.update();
      buttons();
      draw();
    }
    function resize() {
      const { width, height } = canvas.getBoundingClientRect();
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      if (selected) setShot(selected);
      else draw();
    }
    controls.addEventListener("change", draw);
    controls.addEventListener("start", () => {
      selected = "";
      buttons();
    });
    nav.addEventListener("click", (e) => {
      if (e.target.dataset.view) setShot(e.target.dataset.view);
    });
    resize();
    selected = Object.hasOwn(shots, params.get("view"))
      ? params.get("view")
      : "portrait";
    setShot(selected);
    new ResizeObserver(resize).observe(canvas);
    nav.hidden = params.has("capture");
    status.hidden = true;
    document.documentElement.dataset.ready = "true";
  } catch (error) {
    console.error(error);
    status.textContent =
      "The 3D viewer could not start. Check that WebGL 2 is available and reload.";
  }
}
