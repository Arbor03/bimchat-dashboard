import { useEffect, useState } from 'react'
import * as THREE from 'three'

export default function ElementHover({ canvas, world, caster, activeFileId, files, selected }) {
  const [tip, setTip] = useState(null)

  useEffect(() => {
    if (!canvas || !world || !caster) return
    const controls = world.camera.controls
    const overlay = new THREE.Group()
    overlay.userData.__bimchatKeep = true
    const material = new THREE.MeshBasicMaterial({
      color: '#74c9e8', transparent: true, opacity: 0.42, depthWrite: false,
      side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    world.scene.three.add(overlay)
    let timer, version = 0

    function clear() {
      version++
      clearTimeout(timer)
      for (const mesh of overlay.children) mesh.geometry.dispose()
      overlay.clear()
      setTip(null)
    }

    async function inspect(x, y, request) {
      const rect = canvas.getBoundingClientRect()
      const position = new THREE.Vector2(2 * x / rect.width - 1, 1 - 2 * y / rect.height)
      const hit = await caster.castRay({ position })
      const model = hit?.fragments
      if (!model || hit.localId == null || request !== version) return
      const file = files.find(f => model.modelId === 'file-' + f.id)
      if (!file || (activeFileId != null && file.id !== activeFileId)) return
      const id = hit.localId
      const isSelected = selected?.modelId === model.modelId && selected.localId === id
      const [[data], category, [parts]] = await Promise.all([
        model.getItemsData([id]), model.getItem(id).getCategory(),
        isSelected ? [[]] : model.getItemsGeometry([id]),
      ])
      if (request !== version) return
      model.object.updateWorldMatrix(true, false)
      for (const part of parts || []) {
        if (!part.positions?.length || !part.indices?.length) continue
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3))
        geometry.setIndex(new THREE.BufferAttribute(part.indices, 1))
        const mesh = new THREE.Mesh(geometry, material)
        mesh.applyMatrix4(part.transform)
        mesh.applyMatrix4(model.object.matrixWorld)
        overlay.add(mesh)
      }
      setTip({
        name: data?.Name?.value || category || 'Element',
        category, tag: data?.Tag?.value, file: file.name || file.file_name,
        style: {
          [x < rect.width / 2 ? 'left' : 'right']: (x < rect.width / 2 ? x : rect.width - x) + 12,
          [y < rect.height / 2 ? 'top' : 'bottom']: (y < rect.height / 2 ? y : rect.height - y) + 12,
        },
      })
    }

    function move(event) {
      clear()
      if (event.buttons || event.pointerType === 'touch') return
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left, y = event.clientY - rect.top, request = version
      timer = setTimeout(() => inspect(x, y, request).catch(() => {
        if (request === version) clear()
      }), 180)
    }
    canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerleave', clear)
    canvas.addEventListener('pointerdown', clear)
    controls.addEventListener('update', clear)
    return () => {
      canvas.removeEventListener('pointermove', move)
      canvas.removeEventListener('pointerleave', clear)
      canvas.removeEventListener('pointerdown', clear)
      controls.removeEventListener('update', clear)
      clear()
      overlay.removeFromParent()
      material.dispose()
    }
  }, [canvas, world, caster, activeFileId, files, selected])

  return tip && <div className="bc-element-tip" style={tip.style} role="tooltip">
    <strong>{tip.name}</strong>
    {tip.category && tip.category !== tip.name && <span>{tip.category}</span>}
    {tip.tag != null && tip.tag !== '' && <span>Tag · {tip.tag}</span>}
    {tip.file && <span>{tip.file}</span>}
  </div>
}
