# PocketForge v3 — Focused Creation lab

Baseline: e783aaee (v2.5.26). The lab lives in public/pfv3/index.html. It has no imports from the engine and writes only localStorage key pfv3-design-lab-v1. No production source, project format, service worker, deployment config, or saved game storage is changed.

## Preview
Open public/pfv3/index.html locally, or run the existing Vite dev server on this branch and navigate to /pfv3/. Vite copies public files to dist, so after an approved deployment the intended Pages URL is https://capflyingfun.github.io/PocketForge/pfv3/. A branch or draft PR alone does not publish GitHub Pages. Do not merge without Joshua's approval. A ?pfv3 alias can be added separately after review; prefer the isolated path initially to avoid altering the production entry point.

## What works in the lab
Five focused areas, responsive navigation, room selection/creation and size fields, object placement and touch/pointer dragging, rotate/scale/duplicate/remove, reusable object creation and basic editable stats, object/property driven rule forms and saved rule descriptions, arithmetic calculation preview, local demo persistence/reset. Screens and More are navigation concepts; 3D is a visual mock; Test is static. This is NOT a compatible PocketForge project or executable game runtime.

## Handoff
1. Review layout on 430x932, 932x430, 375x667, tablet and desktop. Verify pointer interactions and safe areas on iOS.
2. Build a feature registry from blocks.ts, codeHelp.ts, words/, workflows/, existing search and inspector hooks. Retain existing action/event representations; use friendly labels, contextual target semantics and stable references where possible.
3. Integrate Room first using existing SceneView, scene3dView, roomCard, rooms, state and changed/undo infrastructure. Keep Classic as an explicit alternative. Distinguish editor viewpoint from runtime 3D setting.
4. Integrate Characters using existing ObjectDef, inspector/behaviour panels and workflows. Then Rules using blocks.ts, chips.ts, inspector and Say It; show all relevant objects and only the selected object's valid properties. Distinguish current instance, touched instance, nearest instance, specific instance and all copies. Never silently infer an ambiguous target. Distinguish global health, behavior health and user-defined stats. Preserve custom code without lossy round trips.
5. Integrate Screens using uiQuick/uiEdit/uiPanel; More routes to existing specialist panels. Keep one project state, not a second engine.
6. Run typecheck/build and existing script suites (currently not unified under npm test), plus editor-only mobile regression checks and export compatibility.

No third-party code copied into this lab. No live browser QA or build claimed. This is a design review artifact, not a production release.
