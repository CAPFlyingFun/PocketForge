# Copied from the Custom Character Builder System

Unchanged copies (one import path aside) of the builder's posing code, from
`CAPFlyingFun/Custom-Character-Builder-System` at commit `863d52e` (2026-11-28) — the same files Anthill Airways'
crowd uses:

- `src/actor/humanRig.ts`, `humanPose.ts`, `humanSkeleton.ts`, `walkWeight.ts`
- `src/view/HumanRig.ts` (here `HumanRigView.ts`; its import of `../actor/humanRig` is `./humanRig`)

They let a live 3D model with a human skeleton stand, breathe, walk and run (`src/live3d.ts`). They find bones by
role, so they pose the builder's female and male bodies and most rigged Meshy humans. The builder is the source of
truth: re-copy them when it changes, don't edit them here.
