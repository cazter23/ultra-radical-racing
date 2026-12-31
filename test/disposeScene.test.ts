import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { disposeScene } from '../src/render/disposeScene';

it('disposes each race GPU asset once and preserves app-lifetime assets', () => {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group);

  const raceGeometry = new THREE.BoxGeometry();
  const sharedGeometry = new THREE.BoxGeometry();
  sharedGeometry.userData.appLifetime = true;
  const raceTexture = new THREE.Texture();
  const shaderTexture = new THREE.Texture();
  const sharedTexture = new THREE.Texture();
  sharedTexture.userData.appLifetime = true;
  const raceMaterial = new THREE.MeshBasicMaterial({ map: raceTexture, alphaMap: sharedTexture });
  const shaderMaterial = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: shaderTexture }, uShared: { value: sharedTexture } },
  });
  const sharedMaterial = new THREE.MeshBasicMaterial({ map: sharedTexture });
  sharedMaterial.userData.appLifetime = true;
  const instanced = new THREE.InstancedMesh(raceGeometry, raceMaterial, 1);
  group.add(instanced, new THREE.Mesh(raceGeometry, [raceMaterial, shaderMaterial]),
    new THREE.Mesh(sharedGeometry, sharedMaterial));
  scene.environment = raceTexture;
  scene.background = sharedTexture;
  scene.fog = new THREE.Fog(0, 1, 100);

  const raceDisposers = [instanced, raceGeometry, raceMaterial, shaderMaterial, raceTexture, shaderTexture]
    .map(resource => vi.spyOn(resource, 'dispose'));
  const sharedDisposers = [sharedGeometry, sharedMaterial, sharedTexture]
    .map(resource => vi.spyOn(resource, 'dispose'));

  disposeScene(scene);

  for (const dispose of raceDisposers) expect(dispose).toHaveBeenCalledTimes(1);
  for (const dispose of sharedDisposers) expect(dispose).not.toHaveBeenCalled();
  expect(scene.children).toHaveLength(0);
  expect(scene.environment).toBeNull();
  expect(scene.background).toBeNull();
  expect(scene.fog).toBeNull();
});
