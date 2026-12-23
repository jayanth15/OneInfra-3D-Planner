"use client"

import * as React from "react"
import * as THREE from "three"
import { stairRoute } from "@/lib/stair-route"
import type { CompiledFloor, CompiledStair } from "@/lib/plan-types"
import { getArchitecturalTextureSet } from "@/lib/procedural-textures"

type Block = [number, number, number, number, number, number, number?]

// Draw one finish on the requested face, another on the remaining faces.
// Keep the other five faces in one draw, even when their indices are disjoint.
function separateFace(g: THREE.BoxGeometry, axis: "y" | "z", sign: number) {
  const index = g.index!
  const rest: number[] = [], face: number[] = []
  for (let i=0;i<index.count;i++) {
    const v = index.getX(i)
    const normal = axis === "y" ? g.attributes.normal.getY(v) : g.attributes.normal.getZ(v)
    const group = normal === sign ? face : rest
    group.push(v)
  }
  g.setIndex([...rest,...face])
  g.clearGroups()
  g.addGroup(0,rest.length,0)
  g.addGroup(rest.length,face.length,1)
}

// Floor materials repeat in feet, while daylight spans the whole room exactly once.
export function FinishedSlab({ w,d,h,x,z,scale }: { w:number; d:number; h:number; x:number; z:number; scale:number }) {
  const geometry = React.useMemo(() => {
    const g = new THREE.BoxGeometry(w,h,d)
    const {position:p,uv} = g.attributes
    g.setAttribute("uv1",uv.clone())
    for (let i=0;i<p.count;i++) {
      uv.setXY(i,(x+p.getX(i))/scale,-(z+p.getZ(i))/scale)
    }
    separateFace(g,"y",1)
    return g
  },[w,h,d,x,z,scale])
  React.useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

// Keep courses aligned across separate wall fragments above and below openings.
export function MasonryBox({ w,h,d,x,y,inside,height }: { w:number; h:number; d:number; x:number; y:number; inside:number; height:number }) {
  const geometry = React.useMemo(() => {
    const g = new THREE.BoxGeometry(w,h,d,1,Math.min(24,Math.ceil(h*2)),1)
    const { position:p, normal:n, uv } = g.attributes
    const colors = new Float32Array(p.count*3)
    for (let i=0;i<p.count;i++) {
      const u = n.getX(i) ? p.getZ(i) : x+p.getX(i)
      const v = n.getY(i) ? p.getZ(i) : y+p.getY(i)
      const scale = inside && n.getZ(i) !== inside ? 8 : 4
      uv.setXY(i,u/scale,v/scale)
      // Soft contact at the floor and soffit, continuous across window lintels.
      const level = y+p.getY(i)
      const shade = 1-.38*Math.exp(-level/.6)-.24*Math.exp(-(height-level)/.8)
      colors.fill(shade,i*3,i*3+3)
    }
    g.setAttribute("color",new THREE.BufferAttribute(colors,3))
    if (inside) separateFace(g,"z",inside)
    return g
  }, [w,h,d,x,y,inside,height])
  React.useEffect(() => () => geometry.dispose(), [geometry])
  return <primitive object={geometry} attach="geometry" />
}

function Blocks({ blocks, children }: { blocks: Block[]; children: React.ReactNode }) {
  const ref = React.useRef<THREE.InstancedMesh>(null)
  React.useLayoutEffect(() => {
    const mesh = ref.current!
    const obj = new THREE.Object3D()
    blocks.forEach(([x,y,z,w,h,d,angle], i) => {
      obj.position.set(x,y,z)
      obj.scale.set(w,h,d)
      obj.rotation.x = angle ?? 0
      obj.updateMatrix()
      mesh.setMatrixAt(i, obj.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    mesh.computeBoundingBox()
  }, [blocks])
  return <instancedMesh ref={ref} args={[undefined, undefined, blocks.length]} castShadow receiveShadow>
    <boxGeometry />
    {children}
  </instancedMesh>
}

export function ReturnStair({ stair, height }: { stair: CompiledStair; height: number }) {
  const stone = getArchitecturalTextureSet("stone_stair")
  const r = stairRoute(stair, 0, 0, height)
  const treads: Block[] = [], structure: Block[] = [], rails: Block[] = []
  const rise = height / stair.steps
  const landing = r.depth - r.run
  const half = r.width / 2
  for (const side of [1,-1]) {
    const count = side > 0 ? r.split : stair.steps - r.split
    const going = r.run / count
    const x = side * (half / 2 + .04)
    for (let i=0; i<count; i++) {
      const y = side > 0 ? (i+1)*rise : height-i*rise
      const z = (i+.5)*going - r.depth/2
      treads.push([x,y-.055,z,half-.08,.11,going+.055])
      structure.push([x,y-rise/2-.1,z,half-.1,rise+.04,going])
      if (i%2 === 0 || i === count-1) rails.push([side*.115,y+1.36,z,.06,2.8,.06])
    }
    const mid = side > 0 ? count*rise/2 : height-count*rise/2
    const slope = -side*Math.atan2(count*rise,r.run)
    const span = Math.hypot(count*rise,r.run)
    rails.push([side*.115,mid+2.8+rise/2,-landing/2,.14,.13,span,slope])
    structure.push([x,mid-.32,-landing/2,half-.1,.4,span,slope])
  }
  treads.push([0,r.middle*height-.18,r.run/2,r.width,.36,landing])
  return <group position={[r.x,0,r.z]} rotation={[0,r.angle,0]}>
    <Blocks blocks={treads}><meshStandardMaterial map={stone?.map} bumpMap={stone?.bumpMap} bumpScale={.012} color="#f5eee2" roughness={.4}/></Blocks>
    <Blocks blocks={structure}><meshStandardMaterial color="#e2d9ca"/></Blocks>
    <Blocks blocks={rails}><meshStandardMaterial color="#413d37" metalness={.6} roughness={.36}/></Blocks>
  </group>
}

// The two leaves retract into the shaft wall. Omit the header when cut away
// so the metal runners and threshold remain visible from directly overhead.
export function LiftEntrance({ width, height, depth, cutaway }: {
  width: number; height: number; depth: number; cutaway: boolean
}) {
  const steel = getArchitecturalTextureSet("lift_steel")
  const clear = width - .24
  const h = cutaway ? height : height-.18
  const frame: Block[] = [
    [-width/2+.06,0,0,.12,height,depth],
    [width/2-.06,0,0,.12,height,depth],
    [0,-height/2+.04,0,width,.08,depth],
  ]
  if (!cutaway) frame.push([0,height/2-.09,0,width,.18,depth])
  const gap = cutaway ? clear*.26 : .018
  const leaf = (clear-gap)/2
  return <group name="Lift entrance">
    <Blocks blocks={frame}><meshStandardMaterial color="#43494d" roughness={.33} metalness={.55}/></Blocks>
    <Blocks blocks={[-1,1].map(side => [side*(leaf+gap)/2,(h-height)/2,0,leaf,h,.22])}>
      <meshStandardMaterial map={steel?.map} bumpMap={steel?.bumpMap} bumpScale={steel?.bumpScale}
        metalness={steel?.metalness} roughness={steel?.roughness}/>
    </Blocks>
    <Blocks blocks={[-1,1].map(side => [0,-height/2+.095,side*.19,clear,.03,.07])}>
      <meshStandardMaterial color="#cad0d3" metalness={.45} roughness={.4}/>
    </Blocks>
    <mesh position={[width/2+.27,Math.min(height-.4,3.1)-height/2,depth/2]}>
      <boxGeometry args={[.28,.7,.08]}/>
      <meshStandardMaterial color="#303838" metalness={.48}/>
    </mesh>
    <mesh position={[width/2+.27,Math.min(height-.4,3.1)-height/2,depth/2+.05]}>
      <circleGeometry args={[.075,12]}/>
      <meshStandardMaterial color="#ffe6a2" emissive="#ebb050"/>
    </mesh>
  </group>
}

export function SlabEdge({floor}: {floor: CompiledFloor}) {
  const bands: Block[] = [], reveals: Block[] = []
  const h = floor.slab_thickness_ft
  for (const w of floor.walls) {
    if (w.kind !== "exterior" || (w.x1 !== w.x2 && w.z1 !== w.z2)) continue
    const x = (w.x1+w.x2)/2, z = (w.z1+w.z2)/2
    const a = Math.abs(w.x2-w.x1), b = Math.abs(w.z2-w.z1)
    const thickness = w.thickness_ft
    bands.push([x,-h/2,z,a || thickness+.25,h,b || thickness+.25])
    reveals.push([x,-h+.04,z,a || thickness+.28,.085,b || thickness+.28])
  }
  if (!bands.length) return null
  return <>
    <Blocks blocks={bands}><meshStandardMaterial color="#efe7d9" /></Blocks>
    <Blocks blocks={reveals}><meshStandardMaterial color="#574e42" /></Blocks>
  </>
}

export function TerraceRoof({ floor }: { floor: CompiledFloor }) {
  const tile = getArchitecturalTextureSet("roof_tile")
  const fp = floor.footprint
  const y = floor.default_wall_height_ft
  // Split the slab around light wells. The last stair landing is covered.
  const voids = floor.rooms.filter(r => (r.is_cutout && !/stair/i.test(r.name)) || r.type === "balcony" || r.type === "terrace")
  const xs = [...new Set([fp.x_ft,fp.x_ft+fp.width_ft,...voids.flatMap(r=>[r.x,r.x+r.width_ft])])].sort((a,b)=>a-b)
  const zs = [...new Set([fp.z_ft,fp.z_ft+fp.length_ft,...voids.flatMap(r=>[r.z,r.z+r.length_ft])])].sort((a,b)=>a-b)
  const slab: Block[] = [], coping: Block[] = [], fascia: Block[] = []
  for (let i=1;i<xs.length;i++) for (let j=1;j<zs.length;j++) {
    const x=(xs[i]+xs[i-1])/2, z=(zs[j]+zs[j-1])/2
    if (voids.some(r=>x>=r.x && x<=r.x+r.width_ft && z>=r.z && z<=r.z+r.length_ft)) continue
    slab.push([x,y+.25,z,xs[i]-xs[i-1],.5,zs[j]-zs[j-1]])
  }
  for (const w of floor.walls) {
    if (w.kind!=="exterior" || w.height_ft < y-.1) continue
    const x=(w.x1+w.x2)/2,z=(w.z1+w.z2)/2
    const a=Math.abs(w.x2-w.x1), b=Math.abs(w.z2-w.z1)
    if (a && b) continue
    fascia.push([x,y+.35,z,a||.91,.7,b||.91],[x,y+1.14,z,a||.52,1,b||.52])
    coping.push([x,y+1.69,z,a||.72,.12,b||.72],[x,y+.04,z,a||.94,.1,b||.94])
  }
  return <>
    {slab.map(([x,y,z,w,h,d]) => <mesh key={`${x}:${z}`} position={[x,y,z]} castShadow receiveShadow>
      <FinishedSlab w={w} h={h} d={d} x={x} z={z} scale={4} />
      <meshStandardMaterial attach="material-0" color="#f6f0e6" roughness={.92} />
      <meshStandardMaterial attach="material-1" map={tile?.map} bumpMap={tile?.bumpMap} color="#e9dfce" roughness={.82}/>
    </mesh>)}
    <Blocks blocks={fascia}><meshStandardMaterial color="#eee5d6"/></Blocks>
    <Blocks blocks={coping}><meshStandardMaterial color="#554d42" roughness={.48}/></Blocks>
  </>
}
