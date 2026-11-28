"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BackSide,
  CanvasTexture,
  Quaternion,
  Vector3,
  type Group,
  type Mesh,
  type MeshBasicMaterial,
} from "three";
import { MascotAnimator } from "../../animator";
import { EXPRESSIONS } from "../../expression";
import type { MascotLive, MascotState } from "../../types";
import { OTTER_COLORS as C, OTTER_LIGHTS, SHADOW_CENTER, SHADOW_EDGE } from "../palette";
import { rigFor } from "./rig";

// Rái Cá 3D dựng từ khối hình học (không dùng file model ngoài, BR-04): thân + đầu + tai + tay + đuôi
// + bóng đá + bóng đổ. Vật liệu MeshPhysicalMaterial có clearcoat cho cảm giác đồ chơi bóng. Mỗi khung
// hình: MascotAnimator (cùng bộ với 2.5D) → rigFor (thuần) → gán vào mesh qua ref, không render lại React.

type Props = {
  state: MascotState;
  liveRef: { current: MascotLive };
  reducedMotion: boolean;
  theme: "light" | "dark";
};

function Toy({ color }: { color: string }) {
  return (
    <meshPhysicalMaterial
      color={color}
      roughness={0.55}
      clearcoat={0.6}
      clearcoatRoughness={0.35}
    />
  );
}

/** Viền sáng giao diện tối: vỏ ngược mặt (inverted hull) phình ra một chút. */
function Hull({ scale, enabled }: { scale: number; enabled: boolean }) {
  if (!enabled) return null;
  return (
    <mesh scale={scale}>
      <sphereGeometry args={[1, 28, 20]} />
      <meshBasicMaterial color={C.outlineDark} side={BackSide} />
    </mesh>
  );
}

/** Bóng đổ: mặt phẳng có CanvasTexture gradient (không dùng Environment / HDR tải ngoài). */
function useShadowTexture(): CanvasTexture {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      gradient.addColorStop(0, SHADOW_CENTER);
      gradient.addColorStop(1, SHADOW_EDGE);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
    }
    return new CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

/** Vị trí các mảng đen trên mặt bóng: 12 đỉnh của khối 20 mặt (chỉ lấy nửa nhìn thấy được). */
const PATCH_DIRECTIONS: readonly Vector3[] = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  const raw: [number, number, number][] = [
    [0, 1, t],
    [0, -1, t],
    [1, t, 0],
    [-1, t, 0],
    [t, 0, 1],
    [-t, 0, 1],
    [1, -t, 0],
    [-1, -t, 0],
  ];
  return raw.map(([x, y, z]) => new Vector3(x, y, z).normalize());
})();
const FORWARD = new Vector3(0, 0, 1);

function BallPatches() {
  return (
    <>
      {PATCH_DIRECTIONS.filter((d) => d.z > 0.1).map((dir, i) => {
        const q = new Quaternion().setFromUnitVectors(FORWARD, dir);
        return (
          <mesh
            key={i}
            position={dir.clone().multiplyScalar(0.54)}
            quaternion={q}
            scale={[1, 1, 0.12]}
          >
            <sphereGeometry args={[0.2, 14, 10]} />
            <meshStandardMaterial color={C.ballBlack} roughness={0.5} />
          </mesh>
        );
      })}
    </>
  );
}

export function OtterModel({ state, liveRef, reducedMotion, theme }: Props) {
  const root = useRef<Group>(null);
  const head = useRef<Group>(null);
  const earL = useRef<Group>(null);
  const earR = useRef<Group>(null);
  const eyes = useRef<Group>(null);
  const eyeL = useRef<Group>(null);
  const eyeR = useRef<Group>(null);
  const browL = useRef<Mesh>(null);
  const browR = useRef<Mesh>(null);
  const mouthOpen = useRef<Mesh>(null);
  const mouthLine = useRef<Group>(null);
  const blushL = useRef<MeshBasicMaterial>(null);
  const blushR = useRef<MeshBasicMaterial>(null);
  const sweat = useRef<MeshBasicMaterial>(null);
  const tail = useRef<Group>(null);
  const armR = useRef<Group>(null);
  const ball = useRef<Group>(null);
  const shadow = useShadowTexture();

  const [animator] = useState(() => new MascotAnimator(EXPRESSIONS, state));
  const entered = useRef({ state, at: 0, set: false });
  const outline = theme === "dark";

  useFrame((frame, delta) => {
    const t = frame.clock.elapsedTime;
    if (!entered.current.set || entered.current.state !== state) {
      entered.current = { state, at: t, set: true };
    }
    animator.step({
      dt: delta,
      t,
      state,
      tState: t - entered.current.at,
      reducedMotion,
      live: liveRef.current,
    });
    const rig = rigFor({ face: animator.view, pose: animator.pose, gaze: animator.gaze });

    if (root.current) root.current.position.y = rig.bodyY;
    if (head.current) head.current.rotation.set(rig.headRotX, rig.headRotY, rig.headRotZ);
    if (earL.current) {
      earL.current.rotation.z = rig.earLeftRotZ;
      earL.current.position.y = 0.85 + rig.earDropY;
    }
    if (earR.current) {
      earR.current.rotation.z = rig.earRightRotZ;
      earR.current.position.y = 0.85 + rig.earDropY;
    }
    if (eyes.current) eyes.current.position.set(rig.eyeOffsetX, rig.eyeOffsetY, 0);
    for (const eye of [eyeL.current, eyeR.current]) eye?.scale.setY(rig.eyeScaleY);
    if (browL.current) {
      browL.current.position.y = rig.browY;
      browL.current.rotation.z = rig.browLeftRotZ + Math.PI / 2;
    }
    if (browR.current) {
      browR.current.position.y = rig.browY;
      browR.current.rotation.z = rig.browRightRotZ + Math.PI / 2;
    }
    if (mouthOpen.current) mouthOpen.current.scale.set(1, rig.mouthOpenScaleY, 0.4);
    if (mouthLine.current) {
      mouthLine.current.rotation.z = rig.mouthSmile ? Math.PI : 0;
      mouthLine.current.scale.setY(rig.mouthCurveScaleY);
    }
    if (blushL.current) blushL.current.opacity = rig.blushOpacity;
    if (blushR.current) blushR.current.opacity = rig.blushOpacity;
    if (sweat.current) sweat.current.opacity = rig.sweatOpacity;
    if (tail.current) tail.current.rotation.y = rig.tailRotY;
    if (armR.current) armR.current.rotation.z = rig.rightArmRotZ;
    if (ball.current) ball.current.position.y = -0.85 + rig.ballY;
  });

  const dark = theme === "dark";
  const lights = OTTER_LIGHTS[theme];
  return (
    <>
      <hemisphereLight args={[lights.sky, lights.ground, dark ? 1.1 : 1.5]} />
      <directionalLight position={[3, 5, 6]} intensity={dark ? 1.6 : 2.2} />
      {dark && <directionalLight position={[-3, 2, -5]} intensity={1.2} color={C.outlineDark} />}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.15, 0.3]} scale={[3.2, 2, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} />
      </mesh>

      <group ref={root}>
        {/* Đuôi */}
        <group ref={tail} position={[0.4, -1.5, -0.7]}>
          <mesh position={[0.5, 0.15, -0.5]} rotation={[0.5, 0.6, -1.2]}>
            <capsuleGeometry args={[0.2, 1.3, 6, 12]} />
            <Toy color={C.fur} />
          </mesh>
        </group>

        {/* Thân + bụng + chân */}
        <mesh position={[0, -1, 0]} scale={[1.05, 1.2, 0.95]}>
          <sphereGeometry args={[1, 32, 24]} />
          <Toy color={C.fur} />
          <Hull scale={1.045} enabled={outline} />
        </mesh>
        <mesh position={[0, -1.05, 0.62]} scale={[0.78, 0.95, 0.5]}>
          <sphereGeometry args={[1, 28, 20]} />
          <Toy color={C.belly} />
        </mesh>
        {[-0.45, 0.45].map((x) => (
          <mesh key={x} position={[x, -2.05, 0.35]} scale={[0.42, 0.18, 0.55]}>
            <sphereGeometry args={[1, 18, 12]} />
            <Toy color={C.furShade} />
          </mesh>
        ))}

        {/* Bóng đá ôm trước bụng */}
        <group ref={ball} position={[0, -0.85, 1.05]}>
          <mesh>
            <sphereGeometry args={[0.55, 28, 20]} />
            <Toy color={C.ballWhite} />
          </mesh>
          <BallPatches />
        </group>

        {/* Tay trái ôm bóng */}
        <mesh position={[-0.92, -0.85, 0.75]} rotation={[0, 0, 0.35]} scale={[0.9, 1.4, 0.9]}>
          <capsuleGeometry args={[0.22, 0.6, 6, 12]} />
          <Toy color={C.fur} />
        </mesh>

        {/* Đầu */}
        <group ref={head} position={[0, 0.55, 0]}>
          <group ref={earL} position={[-0.88, 0.85, 0]}>
            <mesh scale={[1, 0.95, 0.6]}>
              <sphereGeometry args={[0.3, 16, 12]} />
              <Toy color={C.furShade} />
            </mesh>
          </group>
          <group ref={earR} position={[0.88, 0.85, 0]}>
            <mesh scale={[1, 0.95, 0.6]}>
              <sphereGeometry args={[0.3, 16, 12]} />
              <Toy color={C.furShade} />
            </mesh>
          </group>
          <mesh scale={[1.3, 1.1, 1.1]}>
            <sphereGeometry args={[1, 36, 28]} />
            <Toy color={C.fur} />
            <Hull scale={1.04} enabled={outline} />
          </mesh>
          {/* Mặt nạ kem + mũi */}
          <mesh position={[0, -0.35, 0.62]} scale={[0.95, 0.62, 0.62]}>
            <sphereGeometry args={[1, 28, 20]} />
            <Toy color={C.belly} />
          </mesh>
          <mesh position={[0, -0.12, 1.22]} scale={[1, 0.7, 0.8]}>
            <sphereGeometry args={[0.14, 14, 10]} />
            <meshStandardMaterial color={C.nose} roughness={0.3} />
          </mesh>
          {/* Má hồng */}
          {[-0.78, 0.78].map((x) => (
            <mesh key={x} position={[x, -0.28, 0.86]} scale={[1, 0.65, 0.3]}>
              <sphereGeometry args={[0.18, 12, 8]} />
              <meshBasicMaterial
                ref={x < 0 ? blushL : blushR}
                color={C.blush}
                transparent
                opacity={0}
              />
            </mesh>
          ))}
          {/* Mắt */}
          <group ref={eyes}>
            {[-0.48, 0.48].map((x) => (
              <group key={x} ref={x < 0 ? eyeL : eyeR} position={[x, 0.18, 1.02]}>
                <mesh scale={[0.85, 1, 0.6]}>
                  <sphereGeometry args={[0.15, 14, 12]} />
                  <meshStandardMaterial color={C.eye} roughness={0.2} />
                </mesh>
                <mesh position={[0.05, 0.06, 0.08]}>
                  <sphereGeometry args={[0.05, 8, 6]} />
                  <meshBasicMaterial color={C.eyeShine} />
                </mesh>
              </group>
            ))}
          </group>
          {/* Lông mày */}
          <mesh ref={browL} position={[-0.48, 0.55, 0.9]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.04, 0.3, 4, 8]} />
            <meshStandardMaterial color={C.eye} />
          </mesh>
          <mesh ref={browR} position={[0.48, 0.55, 0.9]} rotation={[0, 0, Math.PI / 2]}>
            <capsuleGeometry args={[0.04, 0.3, 4, 8]} />
            <meshStandardMaterial color={C.eye} />
          </mesh>
          {/* Miệng: cung cười / mếu + khoang mở */}
          <group position={[0, -0.42, 1.22]}>
            <mesh ref={mouthOpen} position={[0, -0.02, 0]} scale={[1, 0.001, 0.4]}>
              <sphereGeometry args={[0.17, 14, 10]} />
              <meshStandardMaterial color={C.mouth} />
            </mesh>
            <group ref={mouthLine} rotation={[0, 0, Math.PI]}>
              <mesh>
                <torusGeometry args={[0.18, 0.025, 8, 20, Math.PI]} />
                <meshStandardMaterial color={C.nose} />
              </mesh>
            </group>
          </group>
          {/* Giọt mồ hôi */}
          <mesh position={[1.1, 0.75, 0.55]} scale={[0.7, 1, 0.5]}>
            <sphereGeometry args={[0.13, 12, 10]} />
            <meshBasicMaterial ref={sweat} color={C.sweat} transparent opacity={0} />
          </mesh>
        </group>

        {/* Tay phải (vai quay quanh trục z) */}
        <group ref={armR} position={[0.95, -0.3, 0.55]}>
          <mesh position={[0.1, -0.55, 0.1]} rotation={[0, 0, -0.2]} scale={[0.9, 1.4, 0.9]}>
            <capsuleGeometry args={[0.22, 0.6, 6, 12]} />
            <Toy color={C.fur} />
          </mesh>
        </group>
      </group>
    </>
  );
}
