import * as T from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function setRenderStyle(renderer) {
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
}

export function lightGenie(scene, renderer, shadowSize = 1024) {
  const env = new RoomEnvironment(),
    pmrem = new T.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(env, 0.065);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.24;
  env.dispose();
  pmrem.dispose();
  const light = (x, y, z, color, intensity) => {
    const l = new T.DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    l.target.position.set(0, 1.6, 0);
    scene.add(l, l.target);
    return l;
  };
  const key = light(-4, 7, 5, 0xfff0e7, 2.4);
  key.castShadow = shadowSize > 0;
  if (shadowSize) key.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(key.shadow.camera, {
    left: -3,
    right: 3,
    top: 3,
    bottom: -3,
    near: 0.5,
    far: 18,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.009;
  light(3, 4, 3, 0xd5ddff, 0.91);
  light(-3, 5, -3, 0xffddbb, 4.25);
  light(4, 4, -2, 0xd5cafa, 1.35);
  scene.add(new T.HemisphereLight(0xfff3f5, 0x94799f, 0.45));
  return environment;
}
