"use client"

import * as React from "react"
import { useLoader } from "@react-three/fiber"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"

type AssetProps = {
  name: string
  position?: [number, number, number]
  scale?: [number, number, number]
  swing?: number
}

function Instance({ name, position, scale, swing }: AssetProps) {
  const { scene } = useLoader(GLTFLoader, `/architecture/${name}.glb`)
  const instance = React.useMemo(() => {
    // Only transforms are private; meshes share the loader's materials and buffers.
    const copy = scene.clone()
    copy.traverse((node) => {
      if (node.type === "Mesh" && "material" in node) {
        const material = node.material as { transparent?: boolean }
        node.castShadow = !material.transparent
        node.receiveShadow = true
      }
    })
    const pivot = copy.getObjectByName("LeafPivot")
    if (pivot && swing !== undefined) pivot.rotation.y = swing
    return copy
  }, [scene, swing])
  return <primitive object={instance} position={position} scale={scale} dispose={null} />
}

class AssetBoundary extends React.Component<React.PropsWithChildren<{ fallback: React.ReactNode }>> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function AssetGroup({ children, fallback = null }: React.PropsWithChildren<{ fallback?: React.ReactNode }>) {
  return (
    <AssetBoundary fallback={fallback}>
      <React.Suspense fallback={fallback}>{children}</React.Suspense>
    </AssetBoundary>
  )
}

export { Instance as ArchitecturalAsset }
export const feetPerMetre = 1 / 0.3048
