# PocketForge v3 — Focused Creation lab

Baseline: e783aaee (v2.5.26). The lab lives in public/pfv3/index.html. It has no imports from the engine and writes only localStorage key pfv3-design-lab-v1. No production source, project format, service worker, deployment config, or saved game storage is changed.

## Preview
Open public/pfv3/index.html locally, or run the existing Vite dev server on this branch and navigate to /pfv3/. Vite copies public files to dist, so after an approved deployment the intended Pages URL is https://capflyingfun.github.io/PocketForge/pfv3/. A branch or draft PR alone does not publish GitHub Pages. Do not merge without Joshua's approval. A ?pfv3 alias can be added separately after review; prefer the isolated path initially to avoid altering the production entry point.

## What works in the lab
Five focused areas, responsive navigation, room selection/creation and size fields, object placement and touch/pointer dragging, rotate/scale/duplicate/remove, reusable object creation and basic editable stats, object/property driven rule forms and saved rule descriptions, arithmetic calculation preview, local demo persistence/reset. Screens and More are navigation concepts; The Room Lab 2 update replaces the visual 3D mock with an actual Three.js room; Test is still static. This is NOT a compatible PocketForge project or executable game runtime.

## Handoff
1. Review layout on 430x932, 932x430, 375x667, tablet and desktop. Verify pointer interactions and safe areas on iOS.
2. Build a feature registry from blocks.ts, codeHelp.ts, words/, workflows/, existing search and inspector hooks. Retain existing action/event representations; use friendly labels, contextual target semantics and stable references where possible.
3. Integrate Room first using existing SceneView, scene3dView, roomCard, rooms, state and changed/undo infrastructure. Keep Classic as an explicit alternative. Distinguish editor viewpoint from runtime 3D setting.
4. Integrate Characters using existing ObjectDef, inspector/behaviour panels and workflows. Then Rules using blocks.ts, chips.ts, inspector and Say It; show all relevant objects and only the selected object's valid properties. Distinguish current instance, touched instance, nearest instance, specific instance and all copies. Never silently infer an ambiguous target. Distinguish global health, behavior health and user-defined stats. Preserve custom code without lossy round trips.
5. Integrate Screens using uiQuick/uiEdit/uiPanel; More routes to existing specialist panels. Keep one project state, not a second engine.
6. Run typecheck/build and existing script suites (currently not unified under npm test), plus editor-only mobile regression checks and export compatibility.

No third-party code copied into this lab. No live browser QA or build claimed. This is a design review artifact, not a production release.

## Room Lab 2 — metric worlds and real 3D
The lab's room.metric stores width/depth/wall height in metres, with display units mm/cm/m/km. Old lab saves receive a 20 × 20 m default on opening a room; legacy pixel fields remain untouched. Placed copies retain percentage positions, so resizing changes their real coordinates proportionally. Both editing views use those same positions; each copy can store metric elevation and base height. Intended gameplay dimension is independent and currently metadata only.

2D fits a proportional floor plan and renders symbolic icons. 3D uses real WebGL with primitive meshes, a metric grid, optional two-wall indoor view, orbit, pinch/wheel/button zoom, raycast selection and ground-plane dragging. It renders only on changes, caps pixel ratio, and disposes geometry/materials/renderers on view changes. The isolated page imports pinned Three.js 0.185.1 from jsDelivr on first 3D use. It therefore needs network access and compatible WebGL on first load; 2D remains available on failure. For production integration use PocketForge's bundled Three.js dependency instead, preserving offline operation. No production engine files or data formats modified.

### Review checklist
- Existing lab saves open with unchanged objects/percent positions; room dimensions default to 20m × 20m.
- Switch 2D ↔ 3D repeatedly, move a copy in each, and confirm coordinates and selection follow.
- Orbit blank ground, pinch, zoom buttons, reset view, rotate/resize/duplicate/remove objects.
- Change meters to centimeters/millimeters/kilometers; physical dimensions must not change.
- Set a non-square room, a miniature room, custom object heights and elevations; reload to verify persistence.
- Test on actual iPhone portrait and landscape. Disable network or WebGL; 2D must remain usable.
- Classic PocketForge starts and loads existing games normally.

Syntax parsing and the isolated metric helper checks were performed in JS; real browser/WebGL rendering, iPhone touch, CDN availability and full build have not been verified. This remains a design lab, not a production runtime or terrain system.


## Room Lab 3 — elevation and placement
Selected copy offers Touching, AGL and MSL, a quick Snap to ground action, a grid toggle, and resolved base readouts. Room settings provide flat Ground MSL datum and metric grid spacing. Touching defaults to ground; custom surface is a manual height above ground for demonstrating future support surfaces, not collision or mesh detection. AGL follows ground; MSL remains absolute. Existing nonzero elevationM migrates to MSL, zero/absent to Touching. Switching to AGL/MSL preserves current base where possible; Touching snaps. Grid snap applies to drag, place, duplicate and coordinate edits. Display rounds to six significant digits; stored coordinates retain precision. The primitive renderer measures transformed Three.js geometry bounds and normalizes base height, then aligns the lowest geometry point with resolved elevation. Imported GLB/skinned meshes, sprite alpha bounds, terrain raycasts, contact point overrides, solid-object snapping and runtime physics remain future integration tasks. Flat datum is a prototype, not terrain sculpting.

Ten isolated placement helper checks passed, both JS scripts parsed. Browser, actual iPhone touch, Three.js geometry behavior and full build not executed. Same permanent /pfv3/ URL after merge/deploy; no Classic changes. 
