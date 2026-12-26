import * as THREE from 'three';
import { ProceduralTextureSet } from './textures';
import { WeaponId, ZombieKind } from './types';

export interface WeaponViewModel {
  id: WeaponId;
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  slideOrPump?: THREE.Object3D;
  magazine?: THREE.Object3D;
  restPos: THREE.Vector3;
  adsPos: THREE.Vector3;
  restRot: THREE.Euler;
}

export interface ZombieRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseEmissives: THREE.Color[];
  hitMeshes: THREE.Object3D[];
  contactShadow: THREE.Mesh;
  eyeMaterial: THREE.MeshBasicMaterial;
  headHeight: number;
  kind: ZombieKind;
}

export interface WeaponSharedMaterials {
  steelDark: THREE.MeshStandardMaterial;
  steelBrushed: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  polymerGrip: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  glove: THREE.MeshStandardMaterial;
  sightGreen: THREE.MeshBasicMaterial;
  sightRed: THREE.MeshBasicMaterial;
}

function createWeaponMaterials(): WeaponSharedMaterials {
  return {
    steelDark: new THREE.MeshStandardMaterial({
      color: 0x262b33,
      metalness: 0.85,
      roughness: 0.34,
    }),
    steelBrushed: new THREE.MeshStandardMaterial({
      color: 0x626b75,
      metalness: 0.9,
      roughness: 0.24,
    }),
    polymer: new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      metalness: 0.08,
      roughness: 0.72,
    }),
    polymerGrip: new THREE.MeshStandardMaterial({
      color: 0x121519,
      metalness: 0.04,
      roughness: 0.88,
    }),
    wood: new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      metalness: 0.05,
      roughness: 0.68,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xc29c4c,
      metalness: 0.92,
      roughness: 0.25,
    }),
    glove: new THREE.MeshStandardMaterial({
      color: 0x24282e,
      metalness: 0.05,
      roughness: 0.9,
    }),
    sightGreen: new THREE.MeshBasicMaterial({ color: 0x5cff8f }),
    sightRed: new THREE.MeshBasicMaterial({ color: 0xff4638 }),
  };
}

function makeMuzzleFlash(textures: ProceduralTextureSet, scale: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: textures.muzzleFlashMap,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const groupMesh = new THREE.Mesh(new THREE.PlaneGeometry(scale, scale), mat);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(scale, scale * 0.75), mat);
  cross.rotation.y = Math.PI / 2;
  groupMesh.add(cross);
  groupMesh.visible = false;
  return groupMesh;
}

export function buildWeaponViewModels(textures: ProceduralTextureSet): {
  models: Record<WeaponId, WeaponViewModel>;
  dispose: () => void;
} {
  const mats = createWeaponMaterials();

  // --- M9 Tactical Pistol ---
  const pistolGroup = new THREE.Group();
  const pFrame = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.034, 0.19), mats.polymer);
  pFrame.position.set(0, 0, -0.04);
  pistolGroup.add(pFrame);

  const pSlide = new THREE.Group();
  const pSlideBody = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.036, 0.205), mats.steelBrushed);
  pSlideBody.position.set(0, 0.03, -0.04);
  pSlide.add(pSlideBody);
  const pRearSightL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.012, 0.012), mats.steelDark);
  pRearSightL.position.set(-0.011, 0.052, 0.045);
  const pRearSightR = pRearSightL.clone();
  pRearSightR.position.x = 0.011;
  const pFrontSight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.012, 0.01), mats.steelDark);
  pFrontSight.position.set(0, 0.052, -0.13);
  const pFrontDot = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.003), mats.sightGreen);
  pFrontDot.position.set(0, 0.053, -0.124);
  pSlide.add(pRearSightL, pRearSightR, pFrontSight, pFrontDot);
  pistolGroup.add(pSlide);

  const pBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 0.055, 10),
    mats.steelDark,
  );
  pBarrel.rotation.x = Math.PI / 2;
  pBarrel.position.set(0, 0.031, -0.155);
  pistolGroup.add(pBarrel);

  // Underbarrel tactical light
  const pRail = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.024, 0.075), mats.steelDark);
  pRail.position.set(0, -0.022, -0.095);
  const pLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.009, 0.006, 10),
    new THREE.MeshBasicMaterial({ color: 0xe6f2ff }),
  );
  pLens.rotation.x = Math.PI / 2;
  pLens.position.set(0, -0.022, -0.134);
  pistolGroup.add(pRail, pLens);

  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.115, 0.052), mats.polymerGrip);
  pGrip.position.set(0, -0.068, 0.035);
  pGrip.rotation.x = 0.24;
  pistolGroup.add(pGrip);

  const pMag = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.022, 0.046), mats.steelDark);
  pMag.position.set(0, -0.122, 0.05);
  pMag.rotation.x = 0.24;
  pistolGroup.add(pMag);

  const pHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.088, 0.095), mats.glove);
  pHand.position.set(0.01, -0.078, 0.052);
  pHand.rotation.x = 0.18;
  pistolGroup.add(pHand);

  const pMuzzle = new THREE.Object3D();
  pMuzzle.position.set(0, 0.032, -0.2);
  pistolGroup.add(pMuzzle);
  const pFlash = makeMuzzleFlash(textures, 0.22);
  pFlash.position.copy(pMuzzle.position);
  pistolGroup.add(pFlash);

  // --- MP5 Compact SMG ---
  const smgGroup = new THREE.Group();
  const sReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.066, 0.3), mats.steelDark);
  sReceiver.position.set(0, 0.01, -0.04);
  smgGroup.add(sReceiver);

  const sUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.29, 12), mats.steelBrushed);
  sUpper.rotation.x = Math.PI / 2;
  sUpper.position.set(0, 0.048, -0.045);
  smgGroup.add(sUpper);

  const sHandguard = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.054, 0.17), mats.polymer);
  sHandguard.position.set(0, 0.014, -0.24);
  smgGroup.add(sHandguard);

  const sBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.14, 10),
    mats.steelDark,
  );
  sBarrel.rotation.x = Math.PI / 2;
  sBarrel.position.set(0, 0.024, -0.36);
  smgGroup.add(sBarrel);

  const sBrake = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.038, 10),
    mats.steelBrushed,
  );
  sBrake.rotation.x = Math.PI / 2;
  sBrake.position.set(0, 0.024, -0.43);
  smgGroup.add(sBrake);

  // Curved-feel magazine
  const sMagGroup = new THREE.Group();
  const sMagUpper = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.095, 0.046), mats.steelDark);
  sMagUpper.position.set(0, -0.06, -0.14);
  sMagUpper.rotation.x = -0.14;
  const sMagLower = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.095, 0.044), mats.steelDark);
  sMagLower.position.set(0, -0.14, -0.16);
  sMagLower.rotation.x = -0.32;
  sMagGroup.add(sMagUpper, sMagLower);
  smgGroup.add(sMagGroup);

  // Red dot holographic sight
  const sSightBase = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.012, 0.075), mats.steelDark);
  sSightBase.position.set(0, 0.072, -0.01);
  const sSightL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.038, 0.048), mats.polymer);
  sSightL.position.set(-0.02, 0.094, -0.01);
  const sSightR = sSightL.clone();
  sSightR.position.x = 0.02;
  const sSightTop = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.006, 0.048), mats.polymer);
  sSightTop.position.set(0, 0.112, -0.01);
  const sDot = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 8), mats.sightRed);
  sDot.position.set(0, 0.094, -0.012);
  smgGroup.add(sSightBase, sSightL, sSightR, sSightTop, sDot);

  // Charging handle (animated slide)
  const sBolt = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 0.036), mats.steelBrushed);
  sBolt.position.set(0.03, 0.048, -0.14);
  smgGroup.add(sBolt);

  const sGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.115, 0.056), mats.polymerGrip);
  sGrip.position.set(0, -0.068, 0.04);
  sGrip.rotation.x = 0.25;
  const sRightHand = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.088, 0.1), mats.glove);
  sRightHand.position.set(0.012, -0.078, 0.052);
  const sLeftHand = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.062, 0.11), mats.glove);
  sLeftHand.position.set(-0.016, -0.028, -0.23);
  smgGroup.add(sGrip, sRightHand, sLeftHand);

  const sMuzzle = new THREE.Object3D();
  sMuzzle.position.set(0, 0.026, -0.47);
  smgGroup.add(sMuzzle);
  const sFlash = makeMuzzleFlash(textures, 0.26);
  sFlash.position.copy(sMuzzle.position);
  smgGroup.add(sFlash);

  // --- M870 Breacher Shotgun ---
  const sgGroup = new THREE.Group();
  const gReceiver = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.072, 0.24), mats.steelDark);
  gReceiver.position.set(0, 0.012, -0.02);
  sgGroup.add(gReceiver);

  // Brass ejection port accent
  const gPort = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.026, 0.078), mats.brass);
  gPort.position.set(0.029, 0.026, -0.03);
  sgGroup.add(gPort);

  // Long heavy barrel + magazine tube
  const gBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.017, 0.019, 0.48, 12),
    mats.steelBrushed,
  );
  gBarrel.rotation.x = Math.PI / 2;
  gBarrel.position.set(0, 0.036, -0.35);
  const gMagTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.42, 12),
    mats.steelDark,
  );
  gMagTube.rotation.x = Math.PI / 2;
  gMagTube.position.set(0, 0.001, -0.32);
  const gClamp = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.056, 0.024), mats.steelDark);
  gClamp.position.set(0, 0.018, -0.49);
  sgGroup.add(gBarrel, gMagTube, gClamp);

  // Ghost ring rear & bead front sight
  const gRear = new THREE.Mesh(new THREE.TorusGeometry(0.011, 0.003, 6, 12), mats.steelDark);
  gRear.position.set(0, 0.06, 0.06);
  const gFront = new THREE.Mesh(new THREE.SphereGeometry(0.005, 8, 8), mats.sightGreen);
  gFront.position.set(0, 0.062, -0.57);
  sgGroup.add(gRear, gFront);

  // Wooden pump forend (animated)
  const gPump = new THREE.Group();
  const gPumpMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.165, 10), mats.wood);
  gPumpMesh.rotation.x = Math.PI / 2;
  gPumpMesh.position.set(0, -0.002, -0.28);
  const gLeftHand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.066, 0.11), mats.glove);
  gLeftHand.position.set(-0.014, -0.028, -0.27);
  gPump.add(gPumpMesh, gLeftHand);
  sgGroup.add(gPump);

  // Stock grip
  const gStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.072, 0.19), mats.wood);
  gStock.position.set(0, -0.03, 0.16);
  gStock.rotation.x = 0.24;
  const gRightHand = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.084, 0.1), mats.glove);
  gRightHand.position.set(0.014, -0.056, 0.085);
  sgGroup.add(gStock, gRightHand);

  const gMuzzle = new THREE.Object3D();
  gMuzzle.position.set(0, 0.038, -0.61);
  sgGroup.add(gMuzzle);
  const gFlash = makeMuzzleFlash(textures, 0.42);
  gFlash.position.copy(gMuzzle.position);
  sgGroup.add(gFlash);

  const models: Record<WeaponId, WeaponViewModel> = {
    pistol: {
      id: 'pistol',
      group: pistolGroup,
      muzzlePoint: pMuzzle,
      muzzleFlash: pFlash,
      slideOrPump: pSlide,
      magazine: pMag,
      restPos: new THREE.Vector3(0.22, -0.19, -0.34),
      adsPos: new THREE.Vector3(0, -0.095, -0.26),
      restRot: new THREE.Euler(0, 0, 0),
    },
    smg: {
      id: 'smg',
      group: smgGroup,
      muzzlePoint: sMuzzle,
      muzzleFlash: sFlash,
      slideOrPump: sBolt,
      magazine: sMagGroup,
      restPos: new THREE.Vector3(0.22, -0.2, -0.36),
      adsPos: new THREE.Vector3(0, -0.095, -0.22),
      restRot: new THREE.Euler(0, 0, 0),
    },
    shotgun: {
      id: 'shotgun',
      group: sgGroup,
      muzzlePoint: gMuzzle,
      muzzleFlash: gFlash,
      slideOrPump: gPump,
      restPos: new THREE.Vector3(0.23, -0.21, -0.32),
      adsPos: new THREE.Vector3(0, -0.088, -0.22),
      restRot: new THREE.Euler(0, 0, 0),
    },
  };

  for (const id of Object.keys(models) as WeaponId[]) {
    models[id].group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
  }

  return {
    models,
    dispose: () => {
      for (const id of Object.keys(models) as WeaponId[]) {
        models[id].group.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            (obj as THREE.Mesh).geometry.dispose();
          }
        });
      }
      Object.values(mats).forEach((m) => m.dispose());
    },
  };
}

export function buildZombieRig(
  id: number,
  kind: ZombieKind,
  textures: ProceduralTextureSet,
): ZombieRig {
  const scale = kind === 'brute' ? 1.24 : kind === 'runner' ? 0.96 : 1.0;
  const widthScale = kind === 'brute' ? 1.26 : kind === 'runner' ? 0.88 : 1.0;

  const skinColor =
    kind === 'brute' ? 0x62735f : kind === 'runner' ? 0x6c6562 : 0x73826d;
  const shirtColor =
    kind === 'brute' ? 0x8e7230 : kind === 'runner' ? 0x5c2c2c : 0x3b4840;
  const pantsColor =
    kind === 'brute' ? 0x262b30 : kind === 'runner' ? 0x242933 : 0x2d3238;
  const eyeColor =
    kind === 'brute' ? 0xc2ff4a : kind === 'runner' ? 0xff4d2e : 0xffbe55;

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.86,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: shirtColor,
    roughness: 0.94,
    metalness: 0.02,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: pantsColor,
    roughness: 0.95,
    metalness: 0.04,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x1b1d20,
    roughness: 0.82,
    metalness: 0.12,
  });
  const eyeMaterial = new THREE.MeshBasicMaterial({ color: eyeColor });

  const flashMaterials = [skinMat, shirtMat, pantsMat];
  const baseEmissives = flashMaterials.map((m) => m.emissive.clone());

  const group = new THREE.Group();
  group.scale.set(scale * widthScale, scale, scale);

  // Soft grounded contact shadow
  const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.02;
  group.add(contactShadow);

  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.82, 0);
  const lThigh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.2), pantsMat);
  lThigh.position.y = -0.22;
  const lShin = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.17), pantsMat);
  lShin.position.set(0, -0.58, 0.02);
  const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.1, 0.27), bootMat);
  lBoot.position.set(0, -0.77, 0.05);
  leftLeg.add(lThigh, lShin, lBoot);
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.82, 0);
  const rThigh = lThigh.clone();
  const rShin = lShin.clone();
  const rBoot = lBoot.clone();
  rightLeg.add(rThigh, rShin, rBoot);
  bodyPivot.add(rightLeg);

  // Pelvis & hunched torso
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.26), pantsMat);
  pelvis.position.set(0, 0.84, 0);
  bodyPivot.add(pelvis);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.3), shirtMat);
  torso.position.set(0, 1.21, kind === 'runner' ? 0.07 : 0.03);
  torso.rotation.x = kind === 'runner' ? 0.28 : 0.12;
  bodyPivot.add(torso);

  // Chest detail / biohazard vest harness for brute
  if (kind === 'brute') {
    const vestTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.16, 0.33),
      new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.65, metalness: 0.3 }),
    );
    vestTrim.position.set(0, 1.38, 0.04);
    bodyPivot.add(vestTrim);
  } else {
    // Torn fabric / ribcage accent for visual depth
    const bloodStain = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.18, 0.32),
      new THREE.MeshStandardMaterial({ color: 0x4f1714, roughness: 0.9, metalness: 0.05 }),
    );
    bloodStain.position.set(0.06, 1.24, 0.035);
    bloodStain.rotation.x = kind === 'runner' ? 0.28 : 0.12;
    bodyPivot.add(bloodStain);
  }

  // Head pivot (separate headshot hitbox)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.56, kind === 'runner' ? 0.17 : 0.09);
  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), skinMat);
  skull.position.y = 0.17;
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.24), skinMat);
  jaw.position.set(0, 0.01, 0.06);
  headPivot.add(skull, jaw);

  // Glowing zombie eyes for unmistakable readability in fog
  const eyeGeo = new THREE.BoxGeometry(0.062, 0.036, 0.03);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMaterial);
  eyeL.position.set(-0.075, 0.2, 0.158);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMaterial);
  eyeR.position.set(0.075, 0.2, 0.158);
  headPivot.add(eyeL, eyeR);

  if (kind === 'brute') {
    const helmetMat = new THREE.MeshStandardMaterial({
      color: 0xc2982a,
      roughness: 0.45,
      metalness: 0.25,
    });
    const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.38), helmetMat);
    helmet.position.set(0, 0.32, 0);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.14), helmetMat);
    brim.position.set(0, 0.27, 0.2);
    headPivot.add(helmet, brim);
  }

  bodyPivot.add(headPivot);

  // Reaching arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.34, 1.44, kind === 'runner' ? 0.1 : 0.04);
  const lUpperArm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.16), shirtMat);
  lUpperArm.position.y = -0.14;
  const lForearm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.13), skinMat);
  lForearm.position.set(0, -0.42, 0.08);
  lForearm.rotation.x = -0.35;
  leftArm.add(lUpperArm, lForearm);
  leftArm.rotation.x = -1.18;
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.34, 1.44, kind === 'runner' ? 0.1 : 0.04);
  const rUpperArm = lUpperArm.clone();
  const rForearm = lForearm.clone();
  rightArm.add(rUpperArm, rForearm);
  rightArm.rotation.x = -1.26;
  bodyPivot.add(rightArm);

  // Invisible generous raycast hitboxes so shooting feels crisp & fair
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const headHitbox = new THREE.Mesh(new THREE.SphereGeometry(0.29, 8, 8), hitMat);
  headHitbox.position.set(0, 0.18, 0.02);
  headHitbox.userData = { zombieId: id, hitbox: 'head' };
  headPivot.add(headHitbox);

  const bodyHitbox = new THREE.Mesh(new THREE.BoxGeometry(0.66, 1.42, 0.44), hitMat);
  bodyHitbox.position.set(0, 0.78, 0.04);
  bodyHitbox.userData = { zombieId: id, hitbox: 'body' };
  bodyPivot.add(bodyHitbox);

  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj !== contactShadow && obj !== headHitbox && obj !== bodyHitbox) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    group,
    bodyPivot,
    headPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    flashMaterials,
    baseEmissives,
    hitMeshes: [headHitbox, bodyHitbox],
    contactShadow,
    eyeMaterial,
    headHeight: 1.74 * scale,
    kind,
  };
}

export function buildCargoContainer(
  w: number,
  h: number,
  d: number,
  colorTex: THREE.Texture,
  roughTex: THREE.Texture,
): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: colorTex,
    roughnessMap: roughTex,
    roughness: 0.78,
    metalness: 0.35,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x22272c,
    roughness: 0.55,
    metalness: 0.75,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bodyMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Corner steel posts for stronger silhouette
  const postGeo = new THREE.BoxGeometry(0.18, h + 0.06, 0.18);
  const corners = [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ];
  for (const [cx, cz] of corners) {
    const p = new THREE.Mesh(postGeo, trimMat);
    p.position.set(cx, h / 2, cz);
    group.add(p);
  }

  // Locking bars on front end
  const barGeo = new THREE.CylinderGeometry(0.035, 0.035, h - 0.35, 6);
  for (const bx of [-0.45, 0.45]) {
    const bar = new THREE.Mesh(barGeo, trimMat);
    bar.position.set(bx, h / 2, d / 2 + 0.04);
    group.add(bar);
  }

  return group;
}

export function buildJerseyBarrier(
  length: number,
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-0.38, 0);
  shape.lineTo(0.38, 0);
  shape.lineTo(0.28, 0.34);
  shape.lineTo(0.15, 0.96);
  shape.lineTo(-0.15, 0.96);
  shape.lineTo(-0.28, 0.34);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelSize: 0.03,
    bevelThickness: 0.03,
    bevelSegments: 2,
  });
  geo.center();
  const mat = new THREE.MeshStandardMaterial({
    map: textures.hazardConcreteMap,
    roughness: 0.92,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.48;
  mesh.rotation.y = Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  return group;
}

export function buildWoodCrate(size: number, textures: ProceduralTextureSet): THREE.Group {
  const group = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({
    map: textures.woodCrateMap,
    roughness: 0.88,
    metalness: 0.04,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMat);
  mesh.position.y = size / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Corner iron caps
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x26292d,
    roughness: 0.55,
    metalness: 0.72,
  });
  const cap = new THREE.Mesh(new THREE.BoxGeometry(size + 0.03, 0.08, size + 0.03), ironMat);
  cap.position.y = size - 0.04;
  group.add(cap);
  return group;
}

export function buildFuelBarrel(
  id: number,
  textures: ProceduralTextureSet,
): { group: THREE.Group; hitMesh: THREE.Mesh } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: textures.barrelRedMap,
    roughness: 0.52,
    metalness: 0.48,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x3b1815,
    roughness: 0.58,
    metalness: 0.65,
  });

  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.06, 14), bodyMat);
  cyl.position.y = 0.53;
  cyl.castShadow = true;
  cyl.receiveShadow = true;
  group.add(cyl);

  // Top & bottom rims
  for (const ry of [0.04, 1.03]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.024, 6, 16), rimMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = ry;
    group.add(rim);
  }

  // Contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 1.15),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  // Hitbox mesh for reliable barrel shots
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 1.16, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitMesh.position.y = 0.58;
  hitMesh.userData = { barrelId: id };
  group.add(hitMesh);

  return { group, hitMesh };
}

export function buildStreetLamp(
  textures: ProceduralTextureSet,
  withPointLight: boolean,
): { group: THREE.Group; light?: THREE.PointLight } {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x262c34,
    roughness: 0.55,
    metalness: 0.72,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.45, 8), poleMat);
  base.position.y = 0.225;
  group.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8), poleMat);
  pole.position.y = 3.3;
  pole.castShadow = true;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.85), poleMat);
  arm.position.set(0, 6.3, 0.85);
  group.add(arm);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.62), poleMat);
  hood.position.set(0, 6.22, 1.68);
  group.add(hood);

  const bulb = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.06, 0.46),
    new THREE.MeshBasicMaterial({ color: 0xffd28a }),
  );
  bulb.position.set(0, 6.13, 1.68);
  group.add(bulb);

  // Soft volumetric halo sprite
  const spriteMat = new THREE.SpriteMaterial({
    map: textures.glowSpriteMap,
    color: 0xffb866,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(spriteMat);
  halo.scale.set(3.8, 3.8, 1);
  halo.position.set(0, 6.0, 1.68);
  group.add(halo);

  let light: THREE.PointLight | undefined;
  if (withPointLight) {
    light = new THREE.PointLight(0xffb45c, 22, 22, 1.6);
    light.position.set(0, 5.75, 1.68);
    group.add(light);
  }

  return { group, light };
}

export function buildPickupMesh(
  kind: 'health' | 'ammo',
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const isHealth = kind === 'health';

  const boxMat = new THREE.MeshStandardMaterial({
    color: isHealth ? 0xd8dfe6 : 0x4b5c42,
    roughness: 0.45,
    metalness: 0.25,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isHealth ? 0xd9362e : 0xd6a640,
    emissive: isHealth ? 0x6e100b : 0x5c420c,
    emissiveIntensity: 0.8,
    roughness: 0.35,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(isHealth ? 0.56 : 0.64, 0.36, isHealth ? 0.42 : 0.44),
    boxMat,
  );
  body.position.y = 0.24;
  group.add(body);

  if (isHealth) {
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.44), accentMat);
    crossH.position.y = 0.24;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.44), accentMat);
    crossV.position.y = 0.24;
    group.add(crossH, crossV);
  } else {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.09, 0.47), accentMat);
    band.position.y = 0.24;
    group.add(band);
  }

  // Soft beacon sprite above pickup for instant visibility
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowSpriteMap,
      color: isHealth ? 0x6dff9e : 0xffcb5c,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  halo.scale.set(1.5, 1.5, 1);
  halo.position.y = 0.42;
  group.add(halo);

  return group;
}

export function buildPineTree(): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c20,
    roughness: 0.94,
    metalness: 0.02,
  });
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0x1d2d28,
    roughness: 0.92,
    metalness: 0.02,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.4, 6), trunkMat);
  trunk.position.y = 1.2;
  group.add(trunk);

  const tiers = [
    { y: 3.1, r: 2.3, h: 3.4 },
    { y: 5.0, r: 1.85, h: 3.0 },
    { y: 6.7, r: 1.25, h: 2.6 },
    { y: 8.1, r: 0.72, h: 1.9 },
  ];
  for (const t of tiers) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 7), needleMat);
    cone.position.y = t.y;
    group.add(cone);
  }
  return group;
}

export function buildFenceLine(
  length: number,
  textures: ProceduralTextureSet,
): THREE.Group {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x3a424c,
    roughness: 0.58,
    metalness: 0.72,
  });
  const meshMat = new THREE.MeshStandardMaterial({
    color: 0x5c6874,
    alphaMap: textures.fenceAlphaMap,
    alphaTest: 0.45,
    roughness: 0.7,
    metalness: 0.65,
    side: THREE.DoubleSide,
  });

  const panel = new THREE.Mesh(new THREE.PlaneGeometry(length, 2.7), meshMat);
  panel.position.y = 1.35;
  group.add(panel);

  const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, length, 6), postMat);
  topRail.rotation.z = Math.PI / 2;
  topRail.position.y = 2.7;
  group.add(topRail);

  const postCount = Math.max(2, Math.floor(length / 5) + 1);
  for (let i = 0; i < postCount; i++) {
    const px = -length / 2 + (i / (postCount - 1)) * length;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.85, 6), postMat);
    post.position.set(px, 1.425, 0);
    group.add(post);
  }
  return group;
}
