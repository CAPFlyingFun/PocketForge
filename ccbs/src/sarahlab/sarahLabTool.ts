import { SPACE_OUTFITS } from './spaceOutfits';
/**
 * THE SARAH LAB'S HUB ENTRY and every name the scene answers to. Pure: no
 * three, no DOM, so a probe and a test can read the names without a renderer.
 *
 * Joshua, 2026-10-07, on rebuilding Sarah from his base mannequin with a belly
 * slider and clothes grown from her body: "Good to test Sarah maybe in a
 * separate link in like a Dev menu I can play around with before placing live".
 * So nothing here is the game's Sarah: the lab loads `models/sarah-base.glb`,
 * which no other scene reads.
 */
import { BIRTH_STYLES, type BirthStyle } from '../actor/humanBirth';
import { NIPPLES_FIELD } from './nippleShape';
import { BELLY_KNOTS, bellyKeyWeights, type BellyCurve } from './bellyInterpolation';
import { BODY_CONTROLS, type BodyShape } from '../actor/bodyShape';
import type { RandomSpec } from '../actor/bodyRandom';
import type { DevTool } from '../devtools/DevTool';
import type { FabricFamilyId } from './fabricLibrary';
import type { GarmentSettings } from './garment/settings';
import type { SkirtSettings } from './skirt/skirtDraft';
import type { NeckStyle } from './topCut';

export const SARAH_LAB_SCENE_ID = 'lab:sarah';
export const SARAH_LAB_TOOL_ID = 'lab.sarah';
/*
 * THE BODIES HERS WAS BUILT FROM ARE GONE (Joshua, 2026-11-19, of the models: "delete all the other female models we aren't
 * using so in the end should be x1 (skeleton, male, female) model"): v1 (`sarah-base.glb`), v2 (`sarah-v2.glb`), v2-arms
 * (`sarah-v2-arms.glb`) and the TRADDOMIUM-era `sarah.glb` were taken out of the site with every test that read them (git
 * has them, before v0.9.50). Her approved archive (`assets-archive/models/sarah-v2-body.glb`) stays, byte for byte.
 */
/**
 * The approved v2-arms body with its BODY-SHAPE FIELDS (`scripts/sarahV2Shape.mjs`, Joshua,
 * 2026-10-15): the same geometry and every approved shape, plus one field per body control,
 * applied on the CPU by the Lab. A separate file, so the approved v2-arms stays exactly as
 * it was beside it for comparison; with every control at its approved value it draws the
 * same body.
 */
export const SARAH_V2_BODY_MODEL = 'models/sarah-v2-body-slim.glb';
/**
 * The same body with her two skin maps GPU-compressed (KTX2; `scripts/sarahV2Recovery/body-ktx2.mjs`), a pilot to compare
 * on the phone: the room loads it in place of the slim body only when the address says `?skin=ktx2`.
 */
export const SARAH_V2_BODY_KTX2_MODEL = 'models/sarah-v2-body-slim-ktx2.glb';
/** Her light skin's triangles over her own points (Uint32, three a triangle; `scripts/lightBody.mjs`): what a phone, a tablet and a small screen wear (`skinChoice.ts`). */
export const LIGHT_BODY_TRIANGLES = 'models/sarah-v2-body-light.bin';
/** Sarah v2's hair (`scripts/sarahV2Recovery/hair-bake.mjs`, Joshua 2026-10-24): one skinned mesh on her own skeleton. */
export const SARAH_V2_HAIR_MODEL = 'models/sarah-v2-hair.glb';
/**
 * HER SKELETON (Joshua, 2026-11-07: "I had MESHY made a female skeleton... can you rig it"; "How about pushing to main as a
 * new model to test so I can test as like the poses"): his Meshy skeleton rigged with her own 68 bones and a jaw
 * (`scripts/rigSkeleton.mjs`), bound in a T as v1 is. The first step of rebuilding her from the skeleton outward; bones
 * only, so nothing on it is flesh.
 */
export const SARAH_SKELETON_MODEL = 'models/sarah-skeleton.glb';
/**
 * THE MALE BASE MODEL (Joshua, 2026-11-19: "Can we work on the male character now?"; of the two male files, "go with 2"):
 * `assets-archive/models/male-base-touched.glb`, copied as it is. Meshy's rig, 69 bones -- one more than hers, so every
 * bone after it is named one further on: the room finds his bones BY ROLE (`measureHuman`), never by her names.
 */
export const MALE_BASE_MODEL = 'models/male-base.glb';
// (THE NEW FEMALE MODEL, made for him by someone else, was a third body here from 2026-12-01 -- "Add as a second version for
// now…" -- to 2026-12-02: "remove the new model from the Repo, it has some issues… for now". Git has her file,
// `public/models/new-female.glb`, and `scripts/newFemale/make.mjs` makes it again from the file as delivered.)
/** A model rigged with its arms level (v1 and the skeleton): T-POSE is its bind, and ARMS has nothing to raise. */
export function levelArmsModel(modelId: string): boolean {
  return modelId === 'v1' || modelId === 'skeleton';
}
/** A model with no flesh on it (the skeleton): nothing of it jiggles. */
export function fleshlessModel(modelId: string): boolean {
  return modelId === 'skeleton';
}
/** The model file the room loads for an entry: the KTX2 pilot replaces the slim body when asked for. */
export function sarahModelPath(entry: { readonly id: string; readonly path: string }, skin: 'ktx2' | null): string {
  return skin === 'ktx2' && entry.path === SARAH_V2_BODY_MODEL ? SARAH_V2_BODY_KTX2_MODEL : entry.path;
}
/**
 * The room loads the approved body's SLIM copy (Joshua, 2026-10-21: save download and memory): `sarah-v2-body.glb`
 * stays byte for byte as approved, and `scripts/sarahV2Recovery/body-slim.mjs` writes this file from it without the
 * garments the room no longer draws from it (both rises of leggings, each replaced by its own fitted file, and the
 * grown tee, with their trims), proving every part it keeps -- her body, the whole bikini, every morph target and
 * vertex order -- identical. 37.4 MB to 18.1 MB.
 *
 * Since 2026-11-12 the room's file differs from the approved one in ONE more thing, by his choice (Joshua: "make sure we
 * can lock the skin from stretching especially if trying to paint"; "I'd do A"): HER SIDES HOLD STILL UNDER HER ARMS. On
 * her trunk below her armpits her arm's bones lose their share over the 2 cm under each armpit and her raised-arm shapes
 * fade the same -- her skin's weights and the bikini top's lower strap's (`scripts/sarahV2SideLock.mjs`, which says what
 * was measured; `tests/sarahV2SideLock.test.ts` holds the file to the archive with that rule laid on it).
 */

/**
 * The models the lab can show, in the order MODEL cycles them (Joshua, 2026-10-13:
 * "add an option to switch between both models to compare"). v2 has no clothes yet.
 */
export const SARAH_LAB_MODELS = Object.freeze([
  Object.freeze({ id: 'v2-body', path: SARAH_V2_BODY_MODEL }),
  Object.freeze({ id: 'skeleton', path: SARAH_SKELETON_MODEL }),
  Object.freeze({ id: 'male-base', path: MALE_BASE_MODEL }),
]);

/**
 * THE LAB OPENS ON THE NEWEST v2 (Joshua, 2026-10-15: "the model I see online doesn't have
 * your fix of the belly, breasts, arms, and shoulder"). The fixes live in `v2-arms`, the
 * repaired asset beside the untouched approved files; opening on v1 hid them behind two
 * taps of MODEL. It now opens on `v2-body`, the same body with its shape fields, which
 * draws exactly as v2-arms until a body control moves; v1, v2 and v2-arms stay on MODEL.
 */
export const SARAH_LAB_DEFAULT_MODEL = SARAH_LAB_MODELS.findIndex((m) => m.id === 'v2-body');

/**
 * NOT ON THE MODEL BUTTON (Joshua, 2026-11-09, of her bare skeleton: "Remove it as an option once it is in V2"). Her
 * skeleton now lives inside v2 (X-RAY shows it), so MODEL no longer steps to the bare one. It stays in the list: a saved
 * look made on it still opens, and a probe (`?probe=cloth`) still steps to it, to compare v2 against.
 *
 * ONE MODEL IS ON IT NOW (Joshua, 2026-11-13: "How about we disable all other models and call it like it's supposed to
 * 'Female Base Model', once we add in the Male model, can just add two buttons (Male/Female) model"): her approved body.
 * v1, v2 and v2-arms, which it was built from, stay in the list for a saved look made on one and for a probe, and are
 * no longer stepped to; with one model to choose from the room shows no MODEL button (`modelsOnMenu`).
 */
export const SARAH_LAB_MODELS_OFF_MENU: ReadonlySet<string> = new Set(['skeleton']);
/** How many models MODEL can step between: the room shows the button only when there is a choice. */
export const modelsOnMenu = (): number => SARAH_LAB_MODELS.filter((m) => !SARAH_LAB_MODELS_OFF_MENU.has(m.id)).length;
/** What a model is called on screen. Her approved body is the FEMALE BASE MODEL; the others go by their ids (a probe's). */
export const MODEL_NAMES: Readonly<Record<string, string>> = Object.freeze({ 'v2-body': 'Female Base Model', 'male-base': 'Male Base Model' });
/** Which base model is male (Joshua, 2026-11-13: "once we add in the Male model, can just add two buttons (Male/Female)"). */
export const isMaleModel = (id: string): boolean => id === 'male-base';
export const modelName = (id: string): string => MODEL_NAMES[id] ?? id;
/** The model MODEL steps to from `index`: the next one on the menu (`all`: the next one, on it or not). */
export function nextModel(index: number, all = false): number {
  const n = SARAH_LAB_MODELS.length;
  let k = (((index % n) + n) % n + 1) % n;
  for (let tries = 0; tries < n && !all && SARAH_LAB_MODELS_OFF_MENU.has(SARAH_LAB_MODELS[k].id); tries++) k = (k + 1) % n;
  return k;
}

/** The OPENING switch's line. */
export function openingLine(skeleton: boolean): string {
  return skeleton ? "OPENING · SKELETON'S DOORS" : "OPENING · v2's OWN";
}

export function modelLine(index: number): string {
  return `MODEL · ${modelName(SARAH_LAB_MODELS[((index % SARAH_LAB_MODELS.length) + SARAH_LAB_MODELS.length) % SARAH_LAB_MODELS.length].id)}`;
}

export const sarahLabTool: DevTool = {
  id: SARAH_LAB_TOOL_ID,
  title: 'Character Room (base model)',
  description:
    "The base model rebuilt from the base mannequin, to try before she goes live: the BUMP slider runs from twice full term (twins and more, her breasts growing with it) to "
    + 'nearly flat, its own weight sags the belly past full term, BOUNCE (or WALK) shows it and her breasts move, FINGERS curls all ten, MODEL switches between v1 and the newer v2 to compare, OUTFIT cycles the clothes grown from her body (on v1 a red tee over black leggings; on v2 a white tank over grey maternity leggings, over the belly or under it; a bikini, a swimsuit, none), and STAND, '
    + 'WALK and SIT pose her. Drag to turn round her, pinch or scroll to come closer. Not used by the story or the game.',
  sceneId: SARAH_LAB_SCENE_ID,
};

/** The HUD root's `data-role`: what a probe waits for. */
export const SARAH_LAB_HUD_ROLE = 'sarah-lab-hud';

/** `library`: a pose of the pose library (actor/poseLibrary.ts, data/poses), which one the room's own */
export type SarahLabPose = 'stand' | 'walk' | 'sit' | 'tpose' | 'library' | BirthStyle;
/** Her birth positions (actor/humanBirth.ts): her legs open, her lower clothes off while she is in one. */
export const isBirthPose = (p: SarahLabPose): p is BirthStyle => (BIRTH_STYLES as readonly string[]).includes(p);

export const SARAH_LAB_ACTION = Object.freeze({
  back: 'sarahlab:back',
  /** `${quickSize}<percent>`: the bump at one of its keyed sizes */
  quickSize: 'sarahlab:size:',
  undoBody: 'sarahlab:body-undo',
  redoBody: 'sarahlab:body-redo',
  theme: 'sarahlab:theme',
  /** `${view}<front|three-quarter|side|back>`: the camera at that angle */
  view: 'sarahlab:view:',
  fit: 'sarahlab:view-fit',
  photo: 'sarahlab:photo',
  stand: 'sarahlab:stand',
  walk: 'sarahlab:walk',
  /** `${slope}<heading>`: which way the treadmill's slope runs under her (walkStrip.ts SLOPE.headings) */
  slope: 'sarahlab:slope:',
  /** BALANCE TEST: her centre of mass and what holds it up, drawn (actor/bodyMass.ts) */
  balance: 'sarahlab:balance',
  /** HER BREATH AND HEART (actor/vitals.ts): ACTIVITY steps AUTO (follows WALK), REST, WALK, JOG, RUN, SPRINT; CHEST
   * SHARE steps AUTO (as research measures it by how she lies) and fixed shares; BREATHING on or off; REFILL her energy */
  activity: 'sarahlab:activity',
  chestShare: 'sarahlab:chest-share',
  breathing: 'sarahlab:breathing',
  refill: 'sarahlab:refill',
  sit: 'sarahlab:sit',
  tpose: 'sarahlab:tpose',
  /** the birth positions (actor/humanBirth.ts) */
  apart: 'sarahlab:apart',
  squat: 'sarahlab:squat',
  recline: 'sarahlab:recline',
  /** `${librarySheet}<sheet>`: the pose library's sheet shown; `${libraryPose}<pose id>`: that pose put on (actor/poseLibrary.ts) */
  librarySheet: 'sarahlab:library-sheet:',
  libraryPose: 'sarahlab:library-pose:',
  /** the pose builder shown or folded away (poseBuilderPanel.ts) */
  poseBuilder: 'sarahlab:pose-builder',
  turn: 'sarahlab:turn',
  bounce: 'sarahlab:bounce',
  /** PREGNANT on or off (P5): on or off and nothing else -- her weeks are typed, each its own box (pregnancy.ts) */
  pregnant: 'sarahlab:pregnant',
  /** `${pregnancyClear}week` / `first` / `delivery` / `deliveryWeek` / `after` / `births`: one of HER PREGNANCY's boxes back to nothing typed (her baby counter's, or with no count the chart's) */
  pregnancyClear: 'sarahlab:pregnancy-clear-',
  /** `${lungsClear}<lungs|heart>-<key>`: one of LUNGS & HEART's numbers back to the body's own (actor/vitals.ts); `lungsReset`, all of them */
  lungsClear: 'sarahlab:lungs-clear-',
  lungsReset: 'sarahlab:lungs-reset',
  /** SEE BABY: her baby in her womb, her body seen through (baby.ts) */
  baby: 'sarahlab:baby',
  /** OPENING (v2): her skeleton's doors at her opening, or v2's own as it was (the new direction's step 3) */
  opening: 'sarahlab:opening',
  /** BABIES (one, twins, triplets) and how each LIES (auto, head down, breech, sideways, random) */
  babies: 'sarahlab:babies',
  babyLie: 'sarahlab:baby-lie',
  /** KICK: the next move now, a kick (baby.ts `MOVES`) */
  babyKick: 'sarahlab:baby-kick',
  /** `${birth}<run|pace|reset>`: her baby's BIRTH started or paused, FAST or REALISTIC, and taken back to the start */
  birth: 'sarahlab:birth-',
  outfit: 'sarahlab:outfit',
  model: 'sarahlab:model',
  /** `${baseModel}female` / `${baseModel}male`: the FEMALE and MALE buttons */
  baseModel: 'sarahlab:base:',
  /** HIS NAVEL: innie, half out, outie (the male base model's) */
  maleNavel: 'sarahlab:male-navel',
  refine: 'sarahlab:refine',
  bellyCurve: 'sarahlab:belly-curve',
  armSide: 'sarahlab:armside',
  /** `${bodyReset}<control>` resets one body control; `${tiltPreset}<deg>` sets the belly tilt */
  bodyReset: 'sarahlab:body-reset:',
  bodyResetAll: 'sarahlab:body-reset-all',
  /** `${bodyLink}<control>` links or unlinks one breast dimension; `bodyLinkAll` links all three, or unlinks them */
  bodyLink: 'sarahlab:body-link:',
  bodyLinkAll: 'sarahlab:body-link-all',
  tiltPreset: 'sarahlab:tilt:',
  /** `${buildProfile}<id>` puts on one of the five classic shapes; `buildReset` puts her build back as approved */
  buildProfile: 'sarahlab:build-profile:',
  buildReset: 'sarahlab:build-reset',
  /** the CAMERA tab, held upright: closer, further, and back to where the room starts */
  zoomIn: 'sarahlab:zoom-in',
  zoomOut: 'sarahlab:zoom-out',
  resetView: 'sarahlab:reset-view',
  /** RANDOMIZE, its group locks (`${randomGroupLock}belly`), a control's lock (`${randomLock}<key>`) and RANGES */
  randomize: 'sarahlab:randomize',
  randomGroupLock: 'sarahlab:random-group-lock:',
  randomLock: 'sarahlab:random-lock:',
  randomRanges: 'sarahlab:random-ranges',
  /** THE CLOTH EXPERIMENT (Joshua, 2026-10-23): the light tee as true cloth, on and off */
  cloth: 'sarahlab:cloth',
  /** the cloth laid on her again, and its dials back to their defaults */
  clothReset: 'sarahlab:cloth-reset',
  clothDefaults: 'sarahlab:cloth-defaults',
  /** SNEAKERS: her sneakers on or off (sneakers.ts; Joshua, 2026-11-07) */
  sneakers: 'sarahlab:sneakers',
  /** STEP SOUND: her steps on a tile floor in her sneakers on or off (footsteps.ts; Joshua, 2026-11-07) */
  stepSound: 'sarahlab:step-sound',
  /** the cloth tee's neckline, cut deeper as a U or a V (Joshua, 2026-10-24) */
  neckShape: 'sarahlab:neck-shape',
  /** the cloth tee's SLEEVES: its cap sleeves as made, or a tank's armholes (Joshua, 2026-10-25) */
  sleeves: 'sarahlab:sleeves',
  /** FACE: her face drawn or bare, where her eyes look, blinking, talking, and `${faceIris}<name>` her eye colour */
  face: 'sarahlab:face',
  eyes: 'sarahlab:eyes',
  blink: 'sarahlab:blink',
  talk: 'sarahlab:talk',
  hair: 'sarahlab:hair',
  faceIris: 'sarahlab:face-iris:',
  /** FACE: her skin's map stepped through the candidates, a picture from the phone, and the brush (Joshua, 2026-10-24) */
  skin: 'sarahlab:skin',
  skinUpload: 'sarahlab:skin-upload',
  skinPaint: 'sarahlab:skin-paint',
  skinBare: 'sarahlab:skin-bare',
  /** `${skinColour}<swatch name>` */
  skinColour: 'sarahlab:skin-colour:',
  skinHard: 'sarahlab:skin-hard',
  skinErase: 'sarahlab:skin-erase',
  /** a stroke held to a level: FREE, BODY LEVEL, ROOM LEVEL (`levelLine.ts`) */
  skinLine: 'sarahlab:skin-line',
  skinUndo: 'sarahlab:skin-undo',
  skinRedo: 'sarahlab:skin-redo',
  skinClear: 'sarahlab:skin-clear',
  skinSave: 'sarahlab:skin-save',
  /** a picture to paint WITH: upload it, colour or texture, tile or stamp */
  skinTextureUpload: 'sarahlab:skin-texture-upload',
  skinTexture: 'sarahlab:skin-texture',
  skinStamp: 'sarahlab:skin-stamp',
});

export const SARAH_LAB_FIELD = Object.freeze({
  /** the room's name and build at the top (`labTitle`) */
  title: 'sarahlab-title',
  status: 'sarahlab-status',
  /** the pose library's line: the pose she is in, what it is for, where she touches */
  library: 'sarahlab-library',
  /** what should be noticed over the stage, shown only when there is something: the phone loaded the page again, its
   * graphics were restarted, a newer version is ready (pwa/onDevice.ts `deviceNote`, the room's `graphicsNote`) */
  notice: 'sarahlab-notice',
  /** SETTINGS' line (the Library's last until 2026-11-16): what of the room is kept on this device (pwa/onDevice.ts `deviceLine`) */
  device: 'sarahlab-device',
  /** the baby's week, length and weight while SEE BABY is on */
  baby: 'sarahlab-baby',
  /** `${birth}<control>`: a BIRTH control's line (holdCm, firmness, headPush); its slider follows it */
  birth: 'sarahlab-birth-',
  bump: 'sarahlab-bump',
  /** BELLY's exact box: a % typed or picked (valueLookup.ts) */
  bumpExact: 'sarahlab-bump-exact',
  /** HER PREGNANCY (pregnancy.ts), each a box that may be left blank: her baby counter (`${pregnancyBirths}single` /
   * `twins` / `triplets`: how many pregnancies of each she has had), her START (her belly % at week 1), her BIGGEST (at
   * delivery) and its week, her END (after the birth), and the exact week for her belly %; and the lines under them: her
   * numbers in force, and the week her belly stands for and from what */
  pregnancyBirths: 'sarahlab-pregnancy-births-',
  pregnancyWeek: 'sarahlab-pregnancy-week',
  pregnancyFirst: 'sarahlab-pregnancy-first',
  pregnancyDelivery: 'sarahlab-pregnancy-delivery',
  pregnancyDeliveryWeek: 'sarahlab-pregnancy-delivery-week',
  pregnancyAfter: 'sarahlab-pregnancy-after',
  pregnancyNumbers: 'sarahlab-pregnancy-numbers',
  pregnancyLine: 'sarahlab-pregnancy-line',
  /** `${lungs}<lungs|heart>-<key>`: LUNGS & HEART's boxes (blank: the body's own, in grey); `lungsLine`, what they come to at her hardest */
  lungs: 'sarahlab-lungs-',
  lungsLine: 'sarahlab-lungs-line',
  fingers: 'sarahlab-fingers',
  /** her birth opening (vulvaMesh.ts): closed to the full 10 cm, for looking at it in the room */
  birthOpen: 'sarahlab-birth-open',
  birthBulge: 'sarahlab-birth-bulge',
  /** FOLD BACK (v3, on her skeleton): her opening's doors folded back by hand (actor/birthDoors.ts) */
  foldBack: 'sarahlab-fold-back',
  /** X-RAY (v3, on her skeleton): her bones see-through, her organs and her baby solid inside them */
  xray: 'sarahlab-xray',
  /** her belly's organs: how much her stomach, her rectum and her bladder hold, and what that means to her (actor/gut.ts) */
  stomach: 'sarahlab-stomach',
  bowel: 'sarahlab-bowel',
  bladder: 'sarahlab-bladder',
  gutLine: 'sarahlab-gut-line',
  /** her breath and her heart now: breaths a minute, a breath's air, beats a minute, her energy */
  vitals: 'sarahlab-vitals',
  /** the BIRTH line: where her baby's birth is (birthSequence.ts) */
  birthLine: 'sarahlab-birth-line',
  /** the BIRTH timeline: where in it she is, to jump to any moment */
  birthTime: 'sarahlab-birth-time',
  arms: 'sarahlab-arms',
  /** the SLOPE line: how far the treadmill tilts under STAND and WALK, and which way (walkStrip.ts) */
  slope: 'sarahlab-slope',
  /** the BALANCE line: how far inside her feet her centre of mass falls */
  balance: 'sarahlab-balance',
  /** `${body}<control>`: a body control's line; its slider follows it */
  body: 'sarahlab-body-',
  bodyNote: 'sarahlab-body-note',
  /** a painted shirt's length (Joshua, 2026-10-22: "from knee-length up to just above the crotch") */
  shirtLength: 'sarahlab-shirt-length',
  /** `${randomRange}<key>-min` / `-max`: a control's random range */
  randomRange: 'sarahlab-random-range-',
  /** the cloth tee's length (Joshua, 2026-10-23: "0% and make 100% at mid-thigh"), and what the cloth costs each frame */
  teeLength: 'sarahlab-tee-length',
  /** the cloth tee's neckline (Joshua, 2026-10-24: "U/V shape and select how deep up to turtleneck") */
  neckline: 'sarahlab-neckline',
  cloth: 'sarahlab-cloth',
  /** `${clothDial}<dial>`: one of the cloth's dials */
  clothDial: 'sarahlab-cloth-dial-',
  /** FACE: the mouth held open, the brows' and lips' amounts */
  faceMouth: 'sarahlab-face-mouth',
  faceBrows: 'sarahlab-face-brows',
  faceLips: 'sarahlab-face-lips',
  /** FACE: what the skin she wears is, and the brush's size and strength */
  skinNote: 'sarahlab-skin-note',
  skinBrush: 'sarahlab-skin-brush',
  skinStrength: 'sarahlab-skin-strength',
  skinTextureSize: 'sarahlab-skin-texture-size',
});

/** Where the cloth tee is: the light tee as one sheet, with rows below its hem to mid-thigh (`scripts/sarahV2Recovery/shirt-cloth.mjs`). */
export const CLOTH_SHIRT_PATH = 'models/sarah-v2-spandex-cloth.glb';
/**
 * TEE LENGTH, one slider from a crop top to mid-thigh (Joshua, 2026-10-25: "make 0 like a cropped tank athletic top";
 * before, 0 was the tee as made and 100% mid-thigh, Joshua, 2026-10-23). The tee as made stands at TEE_AS_MADE_AT of the
 * way: below it the hem is raised toward the crop's, under her bust, `crop` 1 at 0; above it `length` is the share of
 * the rows below the hem worn, 1 at 100%. So the old 0..1 is TEE_AS_MADE_AT..1 now, and every length it reached is
 * still on the slider.
 */
export const TEE_AS_MADE_AT = 0.4;
export function teeLengthParts(value: number): { readonly crop: number; readonly length: number } {
  const t = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : TEE_AS_MADE_AT;
  return t < TEE_AS_MADE_AT ? { crop: 1 - t / TEE_AS_MADE_AT, length: 0 } : { crop: 0, length: (t - TEE_AS_MADE_AT) / (1 - TEE_AS_MADE_AT) };
}
/** The cloth tee's LENGTH line: a crop top at 0, the tee as made at TEE_AS_MADE_AT, mid-thigh at 1. */
export function teeLengthLine(value: number, cloth: boolean): string {
  const pct = Math.round(Math.max(0, Math.min(1, Number.isFinite(value) ? value : TEE_AS_MADE_AT)) * 100), { crop, length } = teeLengthParts(pct / 100);
  const where = crop >= 0.97 ? 'crop top' : crop > 0 ? (crop >= 0.5 ? 'cropped · above her navel' : 'shortened') : length === 0 ? 'as made' : length >= 0.97 ? 'mid-thigh' : length < 0.5 ? 'over her hips' : 'upper thigh';
  return `TEE LENGTH · ${pct}% · ${where}${cloth ? '' : ' · with CLOTH SIM'}`;
}
/** The SLEEVES button: the cap sleeves as made, or a tank's armholes. */
export function sleevesLine(sleeves: boolean, cloth: boolean): string {
  return `SLEEVES · ${sleeves ? 'cap sleeve' : 'tank'}${cloth ? '' : ' · with CLOTH SIM'}`;
}
/**
 * THE CLOTH TEE'S NECKLINE (Joshua, 2026-10-24: "can the neckline also be adjustable like the length so you can do U/V
 * shape and select how deep up to turtleneck? I would set the deepest/lowest point between the breasts and top belly"):
 * one slider from -100 to 100. Below 0 the collar rises up her neck, a share of the rows the cloth file carries there
 * (-100 all of them, a turtleneck); 0 is the scoop as made; above 0 the front is cut deeper, in the shape NECK SHAPE
 * says, to `deepestCm` below the scoop at 100 (her breasts' lower crease).
 */
export const CLOTH_NECKLINE_DEFAULT = 0;
export function necklineLine(value: number, shape: 'U' | 'V', deepestCm: number, cloth: boolean): string {
  const v = Math.round(Math.max(-100, Math.min(100, Number.isFinite(value) ? value : 0)));
  const off = cloth ? '' : ' · with CLOTH SIM';
  if (v === 0) return `NECKLINE · as made (scoop)${off}`;
  if (v < 0) {
    const s = -v / 100;
    return `NECKLINE · ${s >= 0.85 ? 'turtleneck' : s >= 0.5 ? 'mock neck' : s >= 0.25 ? 'crew neck' : 'higher scoop'} · ${-v}% of the collar${off}`;
  }
  return `NECKLINE · ${shape} · ${((v / 100) * deepestCm).toFixed(1)} cm deeper${v >= 97 ? ' · to under her bust' : ''}${off}`;
}
/** The NECK SHAPE button: which shape a neckline cut deeper than made takes. */
export function neckShapeLine(shape: 'U' | 'V', value: number): string {
  return `NECK SHAPE · ${shape === 'V' ? 'V' : 'U'}${value > 0 ? '' : ' · for a deeper cut'}`;
}
/**
 * THE CLOTH'S DIALS (Joshua, 2026-10-24: "test making the fabric more weighty (more gravity focused and less moving
 * around), tight/form fitting (less space between body and shirt for a tighter fit)... Could potentially even add sliders
 * to play with values in real time"). Each is a 0-100 slider; these say what it sets in the cloth (`clothSim.ts`'s
 * settings, and the stand-off `clothSkin.ts` keeps) and how its line reads.
 */
export type ClothDial = 'weight' | 'calm' | 'fit' | 'close' | 'stretch' | 'grip' | 'steps';
export type ClothTune = Readonly<Record<ClothDial, number>>;
export interface ClothDialSpec { readonly key: ClothDial; readonly line: (v: number) => string }
const dialAt = (v: number) => Math.max(0, Math.min(100, Number.isFinite(v) ? v : 0)) / 100;
/** Gravity, times the real one: 0.25 to 4 (the slider is logarithmic). */
export const clothGravityScale = (v: number) => 0.25 * 16 ** dialAt(v);
/** Damping per second: 0 to 12. */
export const clothDamping = (v: number) => 12 * dialAt(v);
/** The pattern's size against the fitted tee: 1.05 (roomy) to 0.85 (snug). */
export const clothRestScale = (v: number) => 1.05 - 0.2 * dialAt(v);
/** How far off her skin it keeps, millimetres: 6 to 0.5. */
export const clothStandOffMm = (v: number) => 6 - 5.5 * dialAt(v);
/** How easily it stretches (XPBD compliance, 1e-8 firm to 1e-4 very stretchy) and how far it may (1.15 to 1.65 times). */
export const clothCompliance = (v: number) => 10 ** (-8 + 4 * dialAt(v));
export const clothMaxStretch = (v: number) => 1.15 + 0.5 * dialAt(v);
/**
 * How it holds on her skin: friction 0 to 1 UP AND DOWN her, and a fifth of that ACROSS her (Joshua, 2026-10-24: "I
 * would make grip instead how fast the animation moves vertically, with small changes to horizontally… with only a max
 * of 20% loss horizontally"). So GRIP sets how readily the tee rides up or slides down her and barely changes how it
 * eases round her.
 */
export const clothFriction = (v: number) => dialAt(v);
export const CLOTH_GRIP_ACROSS = 0.2;
export const clothFrictionAcross = (v: number) => CLOTH_GRIP_ACROSS * dialAt(v);
/** Solver substeps a frame, 2 to 16: smoothness against cost. */
export const clothSubsteps = (v: number) => Math.round(2 + 14 * dialAt(v));
export const CLOTH_DIALS: readonly ClothDialSpec[] = Object.freeze([
  { key: 'weight', line: (v) => `WEIGHT · ${clothGravityScale(v).toFixed(2)}× gravity` },
  { key: 'calm', line: (v) => `CALM · damping ${clothDamping(v).toFixed(1)}/s${dialAt(v) > 0.6 ? ' · settles fast' : dialAt(v) < 0.15 ? ' · lively' : ''}` },
  { key: 'fit', line: (v) => `FIT · pattern ${Math.round(clothRestScale(v) * 100)}% of the tee${clothRestScale(v) < 0.95 ? ' · snug' : clothRestScale(v) > 1 ? ' · roomy' : ''}` },
  { key: 'close', line: (v) => `CLOSENESS · ${clothStandOffMm(v).toFixed(1)} mm off her skin` },
  { key: 'stretch', line: (v) => `STRETCH · up to ${clothMaxStretch(v).toFixed(2)}× · give 1e${(-8 + 4 * dialAt(v)).toFixed(1)}` },
  { key: 'grip', line: (v) => `GRIP · up and down ${clothFriction(v).toFixed(2)} · across ${clothFrictionAcross(v).toFixed(2)}` },
  { key: 'steps', line: (v) => `QUALITY · ${clothSubsteps(v)} steps a frame` },
]);
/**
 * Joshua's own setting, found on his phone (2026-10-24: "I found I believe the perfect setting that I would like to be
 * used as the default for the cloth simulation"): half real gravity, settling fast, the snuggest pattern, half a
 * millimetre off her, a middling grip, 8 steps. STRETCH is the one change, to the middle (Joshua, the same morning:
 * "Stretch 50… I can always adjust per outfit's settings"): at his 0 the snug pattern could not give, so the tee rode
 * up her when she sat and above a 150% belly standing. (The first defaults, "weighty and form-fitting", were
 * 65 35 65 75 50 80 43.)
 */
export const CLOTH_TUNE_DEFAULT: ClothTune = Object.freeze({ weight: 25, calm: 100, fit: 100, close: 100, stretch: 50, grip: 50, steps: 43 });
/**
 * The cloth tee's length when CLOTH SIM first comes on (his setting too): a fifth of the way from the tee as made to
 * mid-thigh, over her hips -- 20% on the slider before the crop was added below the tee as made, 52% now.
 */
export const CLOTH_TEE_LENGTH_DEFAULT = TEE_AS_MADE_AT + 0.2 * (1 - TEE_AS_MADE_AT);
/** The cloth settings a set of dials gives (`ClothSettings` in clothSim.ts), and its stand-off in world units (100 a metre). */
export function clothTuning(t: ClothTune): { readonly settings: { substeps: number; stretchCompliance: number; bendCompliance: number; restScale: number; maxStretch: number; damping: number; gravity: [number, number, number]; friction: number; frictionAcross: number }; readonly standOff: number } {
  return {
    settings: {
      substeps: clothSubsteps(t.steps), stretchCompliance: clothCompliance(t.stretch), bendCompliance: 1e-4, restScale: clothRestScale(t.fit),
      maxStretch: clothMaxStretch(t.stretch), damping: clothDamping(t.calm), gravity: [0, -981 * clothGravityScale(t.weight), 0], friction: clothFriction(t.grip),
      frictionAcross: clothFrictionAcross(t.grip),
    },
    standOff: clothStandOffMm(t.close) / 10,
  };
}

/** What the cloth costs, for the stage: particles, her skin, the cloth, the drawing, and the frame rate. */
export function clothLine(s: { readonly particles: number; readonly skinMs: number; readonly simMs: number; readonly drawMs: number; readonly substeps: number; readonly posed: number }, frameMs: number): string {
  const ms = (x: number) => x.toFixed(x < 10 ? 1 : 0);
  // the frame's cost and rate first: held upright the stage line is cut short, and those are the reading
  return `CLOTH · ${ms(s.skinMs + s.simMs + s.drawMs)} ms · ${Math.round(1000 / Math.max(1, frameMs))} fps · ${s.particles.toLocaleString('en-US')} points · skin ${ms(s.skinMs)} + cloth ${ms(s.simMs)} + draw ${ms(s.drawMs)} · ${s.substeps} steps`;
}

/**
 * The room's name and the build it is, over her name at the top (Joshua, 2026-10-25: "let's add the version number at
 * the top header like 'Character Lab v0.127'"): the package's own version, `1.0.0-alpha.N` read as v0.N, so a phone
 * says which build it is showing without opening anything.
 */
export function labTitle(version: string): string {
  const alpha = /alpha\.(\d+)/.exec(version);
  const v = alpha ? `v0.${alpha[1]}` : version && version !== 'unversioned' ? `v${version}` : '';
  return v ? `CHARACTER LAB ${v}` : 'CHARACTER LAB';
}

/** The cloth's line while she is seated: the fitted tee is worn then, and the cloth waits for her to stand. */
export const CLOTH_SEATED_LINE = 'CLOTH · seated: the fitted tee is worn until she stands';

/**
 * The SHIRT LENGTH line: 0 just above her crotch, 1 just above her knee. With no length to choose (`longest` 0, as a
 * painted shirt is now: paintTemplates.PAINTED_SHIRT_LONGEST), where every painted shirt ends, and where a longer one is.
 */
export function shirtLengthLine(length: number, longest = 1): string {
  if (longest <= 0) return 'SHIRT LENGTH · just above the groin · longer shirts: CLOTH SIM';
  const pct = Math.round(Math.max(0, Math.min(longest, length)) * 100);
  const where = pct <= 3 ? 'just above the crotch' : pct >= 97 ? 'just above the knee' : pct < 40 ? 'upper thigh' : pct < 70 ? 'mid-thigh' : 'above the knee';
  return `SHIRT LENGTH · ${pct}% · ${where}`;
}

/** The flat morph target the bake writes (`scripts/bellyMorph.mjs`). */
export const BELLY_TARGET = 'belly';
/**
 * The bake's key sizes, largest first: how much bump each target leaves (the
 * full belly is the model itself, no target). Each smaller key is the same belly
 * shrunk, so the slider crossfades the two keys either side of it and every size
 * on the way is round (Joshua, 2026-10-07, with month-by-month photographs: "the
 * belly is not rounded like it should"). Past the model, 150% and 200% grow the same
 * belly deeper and lower, for twins and more ("can we make the belly stretch bigger
 * than the current max... and let it naturally sag more at the bottom").
 */
export const BELLY_KEYS: readonly (readonly [number, string | null])[] = [
  [2, 'belly200'], [1.5, 'belly150'], [1, null], [0.75, 'belly75'], [0.6, 'belly60'], [0.5, 'belly50'], [0.3, 'belly30'], [0.25, 'belly25'], [0, BELLY_TARGET],
];
/**
 * The clothes' material names (`scripts/growClothes.mjs`), and `shirtAthletic`, the
 * same tee fitted close to her (`scripts/fitAthleticTee.mjs`). `shirt` is the RELAXED
 * fit (Joshua, 2026-10-14: "preserve it as an optional Relaxed Fit and make the
 * improved version Athletic Fit").
 */
export const GARMENTS = ['shirt', 'leggings', 'bikini', 'swimsuit', 'shirtAthletic', 'leggingsLow'] as const;
export const RECOVERED_SHIRTS = ['shirtRelaxedHigh', 'shirtRelaxedLow', 'shirtSpandexHigh', 'shirtSpandexLow', 'shirtSpandexLite'] as const;
export type Garment = (typeof GARMENTS)[number] | (typeof RECOVERED_SHIRTS)[number];
/**
 * WHICH OF HER BODY FILE'S OWN GARMENTS TAKE THE SHAPES OF HERS THEY HAVE NONE OF (Joshua, 2026-11-14, of her bikini: "when
 * I add more Milk size, it doesn't follow the skin but everything else [does]. I set everything at max (size) and it
 * covered but milk for some reason didn't").
 *
 * Her milk and her baby's weight are shapes laid on her BODY from files of their own (`zeroRefine.ts`: `shape:milk:`,
 * `shape:baby:`), after her body file was made: a garment in that file has every other shape of hers (her bust's SIZE,
 * her belly) and none of these. The recovered shirts and leggings are given them from her skin under each of their
 * points (`GarmentShapeTransfer`, `SarahLabScene.followMissingGarmentFields`); her bikini top was not, so MILK filled
 * her breasts and its cups stayed where they were -- MEASURED 2026-11-14 in the room at MILK 100, on v0.9.23 and on
 * v0.9.24 alike: her breasts out through both cups, a sliver of each cup left under them.
 * By the name of a part's material, its edging's as well (`bikiniTrim`: the cord round each cup, its strings). Her body
 * file's tee and swimsuit, off the menu, are not in it: they have not been read in the room with it.
 *
 * Such a garment's parts are bound as ONE (`GarmentShapeTransfer.syncSet`), while it is worn: its strings are evened
 * along themselves (`cordEvening.ts`), and her skin's SMOOTHINGS, which it has none of either, lift it where they bring
 * her skin out under it (`zeroRefine.ts` `smoothsHerSkin`).
 */
export const FOLLOWS_HER_SHAPES: readonly Garment[] = Object.freeze(['bikini']);
/** Which of those garments (`FOLLOWS_HER_SHAPES`) a part with this material's name is of, its edging's parts with it; null: none. */
export function followingGarment(materialName: string): Garment | null {
  const name = materialName.endsWith('Trim') ? materialName.slice(0, -4) : materialName;
  return FOLLOWS_HER_SHAPES.find((g) => g === name) ?? null;
}
/** Whether a part with this material's name is one of those (`FOLLOWS_HER_SHAPES`), its edging's parts with it. */
export function followsHerShapes(materialName: string): boolean { return followingGarment(materialName) !== null; }

/**
 * THE RECOVERED v2 CLOTHES, ONE FILE EACH, LOADED AS THEY ARE WORN (Joshua, 2026-10-20: "load the room and selected
 * character first, followed by the currently selected clothing and its textures. Other outfits should load only when
 * needed"). Opening the room used to fetch the bikini bottom and both rises of leggings whatever she wore -- 23 MB of
 * the 128 MB she waited for. The shirt files are one in memory at a time; the rest stay once fetched.
 */
export type RecoveredPart = 'leggings' | 'leggings-low' | 'bottom' | 'relaxed-high' | 'relaxed-low' | 'spandex-high' | 'spandex-low' | 'spandex-lite';
/**
 * THE BIKINI BOTTOM IS MADE FROM HER SKIN (Joshua, 2026-11-11: "duplicating the body's skin that adjusts as it
 * duplicates the same body sizes in real time with an offset like 5mm, and we just match the same outline/shape";
 * `skinShellMesh.ts`, its outline `bikiniBottomStencil.ts`): nothing is fetched for it. The recovered bottom
 * (`models/sarah-v2-bottom.glb`, fitted once in TRADDOMIUM) was found under her skin on the new body -- "hidden in the
 * pubic bone" -- and is worn again only with this off.
 */
/**
 * WHICH BIKINI BOTTOM SHE WEARS: 'paint', painted on her -- since 2026-11-12 the athletic bottom designed on her skin from
 * Joshua's reference, red with black edging and no strings (`athleticBottomStencil.ts`; he: "map out the exact outline
 * (edging) where it should sit on her first, then basically fill in the polygon"; "remove the side string straps... more
 * of an athletic style"), before it her Meshy brief's outline with its modelled cords (Joshua, 2026-11-12: "Do the
 * painted main bottoms, but keep the cords": the cloth's crumpling where her birth shaping squeezes her could not happen
 * to paint);
 * 'cloth', the modelled brief in her body file as it was designed, moved by the room's
 * cloth (Joshua, 2026-11-11: "MESHY model bottom with stretchy as a cloth sim, but not alter the shape or design of it…";
 * `clothBrief.ts`); 'skin', the one made from her skin to the brief's outline (above; kept for any garment made that
 * way); 'recovered', the recovered file. Neither of the first two fetches anything.
 */
export type BikiniBottomSource = 'paint' | 'cloth' | 'skin' | 'recovered';
export const BIKINI_BOTTOM_SOURCE = 'paint' as BikiniBottomSource;
export const BIKINI_BOTTOM_FROM_SKIN = BIKINI_BOTTOM_SOURCE === 'skin';
const PART_OF: Partial<Record<Garment, RecoveredPart>> = {
  leggings: 'leggings', leggingsLow: 'leggings-low', ...(BIKINI_BOTTOM_SOURCE === 'recovered' ? { bikini: 'bottom' as const } : {}),
  shirtRelaxedHigh: 'relaxed-high', shirtRelaxedLow: 'relaxed-low', shirtSpandexHigh: 'spandex-high', shirtSpandexLow: 'spandex-low',
  shirtSpandexLite: 'spandex-lite',
};
/**
 * THE LIGHT SPANDEX TEE (Joshua, 2026-10-23: "use that shirt ChatGPT used, but then basically compress it/make it a lot
 * less vertices and try and optimize it for speed, size, and quality"). The high-waisted spandex tee simplified for
 * every belly size at once (`scripts/sarahV2Recovery/shirt-lite.mjs`): one small file where the original is 81 MB, so
 * it is offered beside the painted outfits, which the big modelled shirts are not.
 */
const LIGHT_PARTS: readonly RecoveredPart[] = ['bottom', 'spandex-lite'];
/** The garments the approved v2 body can wear from their own files, whatever its own file still carries. */
export const RECOVERED_GARMENTS = Object.freeze(Object.keys(PART_OF) as Garment[]);
/** The recovered files a set of worn garments needs, in the order they are worth fetching: smallest first. */
export function recoveredPartsFor(worn: readonly Garment[]): RecoveredPart[] {
  const parts = worn.map((g) => PART_OF[g]).filter((p): p is RecoveredPart => !!p);
  return [...new Set(parts)].sort((a, b) => Number(isShirtPart(a)) - Number(isShirtPart(b)));
}
export const isShirtPart = (part: RecoveredPart): boolean => part.startsWith('relaxed') || part.startsWith('spandex');
export const recoveredPartPath = (part: RecoveredPart): string => `models/sarah-v2-${part}.${isShirtPart(part) && part !== 'spandex-lite' ? 'gltf' : 'glb'}`;
/** The garment a shirt file is worn as. */
export const shirtOfPart = (part: RecoveredPart): Garment => (Object.entries(PART_OF).find(([, p]) => p === part)?.[0] ?? 'shirt') as Garment;

/**
 * THE SKIN UNDER WORN CLOTHES IS NOT DRAWN (Joshua, 2026-10-14: "consider masking covered
 * skin if necessary to eliminate clipping, while preserving visible skin outside"). The
 * bake marks, on every body vertex, which garments cover it (`_CLOTH_COVER`, one bit per
 * garment in `GARMENTS` order). Skin a shown garment covers entirely cannot poke through
 * it, however the pose folds her. The modelled bikini is left out: its cut is not the
 * grown one the bits describe.
 */
export const MASKING_GARMENTS: readonly Garment[] = ['shirt', 'leggings', 'swimsuit', 'shirtAthletic', 'leggingsLow'];
/** v2's body is never hidden under clothes (Joshua, 2026-10-19); v1 keeps its cover masking. */
export function bodyNeverHidden(modelId: string): boolean {
  return modelId.startsWith('v2');
}
export function coverMask(shown: readonly Garment[]): number {
  let m = 0;
  for (const g of shown) if (MASKING_GARMENTS.includes(g)) m |= 1 << GARMENTS.indexOf(g as (typeof GARMENTS)[number]);
  return m;
}
/** The leggings under the athletic tee, away from its hem, are not drawn while it is worn (`_UNDER_TOP`, `scripts/fitAthleticTee.mjs`). */
export const UNDER_TOP_GARMENT: Garment = 'shirtAthletic';
/** Keep skin at garment boundaries; remove only faces fully covered by one shown garment. */
export function uncoveredSkinIndices(indices: ArrayLike<number>, coverage: ArrayLike<number>, shown: number): Uint32Array {
  const kept: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (!(coverage[a] & coverage[b] & coverage[c] & shown)) kept.push(a, b, c);
  }
  return new Uint32Array(kept);
}

/**
 * THE OUTFITS the OUTFIT button cycles through, each the garments it shows (Joshua,
 * 2026-10-08: the red tee over black leggings, then "something simple like a bikini...
 * swimsuit... all one piece outfit"). Clothes that hang off the body (shirts that
 * flare, jackets, shorts) wait for a real second mesh.
 */
/** One layer of a painted outfit: a coverage template (`paintTemplates.ts`) in a fabric swatch (`fabricLibrary.ts`). */
/** Sarah's red and her leggings' charcoal, from Joshua's reference picture of her (2026-10-23). */
export const SARAH_RED = '#be0f2a', SARAH_LEGGINGS = '#3a3b52';
/** GAME TUNING round MEASURED: the athletic bikini bottom's red and its edging's black, from Joshua's reference (2026-11-12). */
export const BIKINI_RED = '#c42a3c', BIKINI_EDGING = '#1c1416';
/**
 * HER BIKINI IS ONE SET (Joshua, 2026-11-12: "match up the bikini top and bottom together now and can use the default
 * texture we have now in the builder under athletic fabric... just have them matching by default (sync)"). Its top and
 * its painted bottom wear the pack's ATHLETIC knit dyed that red, and their edging that black: the bottom's edging
 * layer, and on the top its cords and the cord round each cup (`bikiniTrim`, which the room names when she is loaded).
 * The editor keeps the two matched while its TOP + BOTTOM MATCH is on (`fabricPanel.ts`).
 */
export const BIKINI_FABRIC = Object.freeze({ family: 'athletic' as const, colour: 0, tint: BIKINI_RED });
export const BIKINI_EDGING_FABRIC = Object.freeze({ family: 'athletic' as const, colour: 0, tint: BIKINI_EDGING });
/** GAME TUNING: his sheet of sixteen tops' colours, by eye off it (2026-11-14): 04 the scoop's plum, 02 the ringer's cream and its bands' navy, 05 the long sleeve's blue. */
export const SHEET_PLUM = '#6e2c48', SHEET_CREAM = '#e8e1d2', SHEET_NAVY = '#1b2246', SHEET_DENIM = '#5d7fb3';
/**
 * ...and the other eleven's (2026-11-15, GAME TUNING by eye off the same sheet): 06 the tank's olive, 07 the sports bra's
 * navy, 08 the raglan's heather grey with its maroon sleeves, 09 the henley's oatmeal, 10 the polo's forest green, 11 the
 * mock neck's burgundy, 12 the square neck's blue, 13 the camisole's dusty rose, 14 the boxy crop's lilac, 15 the wrap's
 * rust and 16 the button-up's chambray.
 */
export const SHEET_TOPS = Object.freeze({
  olive: '#5c6f36', navy: '#28325e', heather: '#b4b4b8', maroon: '#7a1a2e', oatmeal: '#cfc5b2', forest: '#2f5f3c', burgundy: '#6c2743',
  blue: '#5b80c2', rose: '#c27d7a', lilac: '#b59ae2', rust: '#a9472b', chambray: '#7090d2',
});
/**
 * HIS SHEET OF BOTTOMS' COLOURS (Joshua, 2026-11-15, "16 WOMEN'S BOTTOMS"), GAME TUNING by eye off it as `SHEET_TOPS`:
 * 01 the high-rise leggings' black, 02 the low rise's slate blue, 03 the over-belly's plum, 04 the under-belly's dark
 * green, 05 the capri's charcoal, 06 the bike shorts' maroon -- and the grey crop tee every one of his figures wears.
 */
export const SHEET_BOTTOMS = Object.freeze({ black: '#232326', slate: '#4f5d7c', plum: '#4d2b47', green: '#32493a', charcoal: '#55565c', maroon: '#6e2a35', tee: '#b4b4b8' });
/**
 * His figures' crop tee ends a hand over her navel (MEASURED off his sheet: 9 cm over it, 0.40 of her trunk; her navel
 * is at 0.232), higher than the boxy crop tee's own hem (0.32): the outfits of his bottoms wear it there, a little
 * over the high rise's band.
 */
export const SHEET_BOTTOMS_TEE_HEM = 0.42;
/** HIS OUTFITS' COLOURS (GAME TUNING): plain menswear colours. */
export const MALE_COLOURS = Object.freeze({ black: '#232326', navy: '#26324f', charcoal: '#45464c', white: '#e6e6e2', heather: '#9a9ca2' });
/**
 * One layer of a built-in outfit: a template and its fabric, a pack colour or a custom one (`tint`, fabricTint.ts).
 * `edging`: a drawn top's bands in a colour of their own (`fabricLibrary.edgingOf`); without one they match its fabric.
 */
export interface PaintedLayer {
  readonly template: string; readonly fabric: { readonly family: FabricFamilyId; readonly colour: number; readonly tint?: string }; readonly edging?: { readonly family: FabricFamilyId; readonly colour: number; readonly tint?: string };
  /** The template's sliders set for this outfit (`paintTemplates.withDial`, by a dial's id): a crop tee's HEM higher than its style's own. */
  readonly dials?: Readonly<Partial<Record<'rise' | 'riseBack' | 'legCut' | 'legEnd' | 'legStart' | 'hem' | 'length' | 'neck' | 'neckline' | 'neckWidth' | 'sleeve', number>>>;
  /** A one-piece's or the catsuit's NECK SHAPE, at its own depth (before `dials`). */
  readonly neckShape?: NeckStyle | null;
}
/**
 * THE CLOTH TOPS (Joshua, 2026-11-16: "Can we instead convert all the painted tops to the cloth sim ones? We have a few
 * sliders already to help with that"; of which, and how: "Just add, don't replace. Just the 10 is fine"). Ten of the
 * painted tops as the procedural tee simulated as cloth, each a setting of the sliders it already has -- its neckline's
 * depth, width and shape, its sleeves' length, its own length -- in the colour its painted twin wears: nothing new is
 * cut or sewn. The ones that want cloth the tee does not have yet stay painted alone: a square neck, a second colour
 * for bands, plackets and collars, a mock neck, a wrap; and the sports bra and the camisole, which are skin-tight.
 * GAME TUNING, by eye on her: metres under her front neck point and across her shoulders, and the sliders' own stops.
 */
export const CLOTH_TOPS: readonly (readonly [name: string, tint: string | null, cut: Partial<GarmentSettings>, construction?: 'raglan' | 'setIn'])[] = Object.freeze([
  ['cloth crew tee + leggings', null, { neckDepth: 0.025, neckWidth: 0.18, length: 17 }],
  ['cloth U-neck tee + leggings', null, { neckDepth: 0.11, neckWidth: 0.2, neckCurve: 0 }],
  ['cloth V-neck tee + leggings', null, { neckDepth: 0.13, neckWidth: 0.2, neckCurve: 1, length: 17 }],
  ['cloth scoop-neck tee + leggings', SHEET_PLUM, { neckDepth: 0.12, neckWidth: 0.26, neckCurve: 0.15 }],
  // (these two SET-IN: MEASURED in the room on the base model, a raglan cut off at her shoulder leaves its armhole open
  // down her side to her waist; a set-in's armhole lies round her arm -- and is still deep, seen from her side)
  ['cloth sleeveless tee + leggings', SHEET_TOPS.olive, { neckDepth: 0.06, neckWidth: 0.2, sleeve: 0 }, 'setIn'],
  ['cloth cap-sleeve tee + leggings', SHEET_TOPS.rose, { neckDepth: 0.06, neckWidth: 0.2, sleeve: 20 }, 'setIn'],
  ['cloth three-quarter tee + leggings', SHEET_TOPS.heather, { neckDepth: 0.04, sleeve: 80 }],
  ['cloth long-sleeve tee + leggings', SHEET_DENIM, { neckDepth: 0.025, sleeve: 100, length: 17 }],
  ['cloth crop tee + leggings', SHEET_TOPS.lilac, { neckDepth: 0.04, length: 0 }],
  ['cloth tunic + leggings', SHEET_TOPS.burgundy, { neckDepth: 0.08, neckWidth: 0.22, length: 50 }],
]);
/** A modelled garment's fabric in a built-in outfit, as the editor's FABRIC would set it. */
export type OutfitFabric = PaintedLayer['fabric'];
/**
 * THE SKIRTS' PILOT (Joshua, 2026-11-16: "a combination of paint and cloth for like skirts, etc… that are loose and
 * flowing"; "have the top of the skirt above or below the belly, with adjustable length all the way down to the ground
 * and you can select how tight/close it is to the body"): [its name, its colour, its top, length, flare and fit]
 * (`skirt/skirtDraft.ts`). GAME TUNING, to be his.
 *
 * A SKIRT IS A GARMENT OF ITS OWN, WITH NO PAINT UNDER IT (Joshua, 2026-11-17, of the short painted under each: "Did
 * you remove all the paint under the skirts? That would allow more flexibility for undergarments or none for birth,
 * etc…"; "basically create a shell around the body as the skirt"). Until then each was a short painted on her in its
 * colour -- its waistband, and what of her stood through a skirt that lies on her was in its colour -- with the sheet
 * hung from just under that band. Now the sheet is all of it: a shell round her at FIT 0, cloth at 1, and what she
 * wears under it is whatever else the outfit has (nothing, in these seven). Its colour is its own (`skirtTint`).
 */
/** GAME TUNING: an over-belly skirt's top, on her trunk: in the crease at the base of her breasts (his, 2026-11-17;
 *  MEASURED 0.61 to 0.64 on her body file), and the tee over it ends a little under that (ended AT it, a sliver of her
 *  skin showed between the two -- MEASURED in the room). */
export const SKIRT_OVER_BAND = 0.63;
/**
 * AN UNDER-BELLY SKIRT'S TOP IS THE UNDER-BELLY LEGGINGS' OWN LINE (Joshua, 2026-11-17, of the skirts moved under her
 * belly at three heights on her trunk: "how the skirt should sit is like how we did the lower rider leggings, just
 * above her pelvis, below her belly following that same curved lines…"). That style's waistband -- his line, a hoop
 * that swings down under her belly as it grows (`bottomCut.ts` `planeAt`) -- is where its ring is laid
 * (`skirt/skirtDraft.ts` `SKIRT_LINE`, `fabricPanel.hoopOn`): the STYLE's line, whether or not she wears it.
 */
export const SKIRT_UNDER_BAND = 'leggingsUnder';
export const SKIRTS: readonly (readonly [string, string, SkirtSettings])[] = Object.freeze([
  // (ALL FOUR SIT LOW since 2026-11-17 -- Joshua: "Leave it sit low, most don't actually ride high… For now, only do
  //  under the belly since that's how most skirts sit, lol, we can come back to the look over later": the A-line and
  //  the maxi were over her belly, in the crease under her bust. An over-belly skirt is still the probe's to put on)
  // LENGTH IS ON HIS DRAWING'S SCALE since the same day (`skirtDraft.SKIRT_CUT.shortest`: 0 where her legs part, a half
  // a hand under her knee, 1 the floor). The A-line, the pencil and the maxi end where they did (0.17, 0.4 and 1 on the
  // scale there was: within 3 mm); THE MINI IS A MINI NOW, at her mid-thigh, 17 cm over her knee -- on the old scale it
  // could be no shorter than 8 cm over it. GAME TUNING, his to set: the sliders are to come.
  ['cloth A-line skirt (under belly)', '#3d5a80', { top: 'under', length: 0.36, flare: 0.55, tucked: false }],
  ['cloth mini skirt (under belly)', '#8a2f45', { top: 'under', length: 0.15, flare: 0.75, tucked: false }],
  ['cloth maxi skirt (under belly)', '#2f5d50', { top: 'under', length: 1, flare: 0.4, tucked: false }],
  ['cloth pencil skirt (under belly)', '#3a3a40', { top: 'under', length: 0.54, flare: 0, fit: 0, tucked: false }],
] as const);
/**
 * A CLOTH TEE WITH A CLOTH SKIRT (Joshua, 2026-11-16: "have you tried both cloth shirt over a cloth skirt yet?"; "an
 * option for a high waisted skirt to be above or under the shirt, while under the belly is always under the shirt";
 * 3 mm between the two cloths: `clothLayers.ts`): [its name, the skirt's colour, the skirt, the tee's own cut]. TUCKED,
 * the tee is the cropped one, so there is a hand of it under the skirt and not a hip-length shirt. GAME TUNING.
 */
export const TEE_SKIRTS: readonly (readonly [string, string, SkirtSettings, Partial<GarmentSettings>])[] = Object.freeze([
  // (low as well since 2026-11-17, and under her belly the tee is always over the skirt: these two were the tee tucked
  //  into a high A-line, and over a high one)
  ['cloth tee over A-line skirt (under belly)', '#3d5a80', { top: 'under', length: 0.36, flare: 0.55, tucked: false }, { neckDepth: 0.04 }],
  ['cloth tee over maxi skirt (under belly)', '#2f5d50', { top: 'under', length: 1, flare: 0.4, tucked: false }, { neckDepth: 0.04 }],
  ['cloth tee over mini skirt (under belly)', '#8a2f45', { top: 'under', length: 0.15, flare: 0.75, tucked: false }, { neckDepth: 0.04 }],
] as const);
/** The cloth tee over the PENCIL skirt (2026-12-03): the pencil's own skirt (`SKIRTS`), the tee as `TEE_SKIRTS` wear it. */
export const TEE_PENCIL: readonly [string, string, SkirtSettings, Partial<GarmentSettings>] = Object.freeze(['cloth tee over pencil skirt (under belly)', '#3a3a40', { top: 'under', length: 0.54, flare: 0, fit: 0, tucked: false }, { neckDepth: 0.04 }] as const);
/**
 * A built-in outfit. `procedural`: its tee is the PROCEDURAL GARMENT (`garment/roomGarment.ts`) in that construction,
 * simulated as cloth and wearing the light tee's own material (so `garments` names the light tee, whose file carries
 * the material and its FABRIC, and `fabrics` dyes it), in place of the light tee and its cloth copy. `trims`: a
 * modelled garment's edging in a fabric of its own, where it has an edging (`<garment>Trim`); without one its edging
 * follows its fabric (the editor's MATCH).
 */
/**
 * WHAT SHE WEARS UNDER A SKIRT (Joshua, 2026-11-19: "for all skirts add the Athletic Bikini 👙 Bottom… so she has underwear
 * but can be removed if wanted later"): her athletic bikini bottom, its edging under its fill -- two paint layers of six,
 * each a piece the editor's REMOVE PIECE takes off. IN THE SKIRT'S OWN COLOUR (the same day: "can we try and match by
 * default the color of the panties to the skirt, but like with top and bottom or the edgings, you can change if you
 * want?"): its fill and its edging the skirt's tint of the ATHLETIC knit, the very fabric the skirt is dyed as
 * (`BuiltInOutfit.skirtTint`); each is a piece whose fabric the Outfit tab changes, as any other's.
 */
export const skirtUnderwear = (tint: string): readonly PaintedLayer[] => Object.freeze([
  { template: 'athleticBottomEdge', fabric: { family: 'athletic' as const, colour: 0, tint } },
  { template: 'athleticBottom', fabric: { family: 'athletic' as const, colour: 0, tint } },
]);
export interface BuiltInOutfit { readonly name: string; readonly description?: string; readonly garments: readonly Garment[]; readonly paint?: readonly PaintedLayer[]; readonly fabrics?: Partial<Record<Garment, OutfitFabric>>; readonly trims?: Partial<Record<Garment, OutfitFabric>>; readonly procedural?: 'raglan' | 'setIn';
  /** A procedural tee's own settings where they are not the approved tee's (`garment/settings.ts`): its neckline, its sleeves, its length. */
  readonly cut?: Partial<GarmentSettings>;
  /** A SKIRT (`skirt/skirtDraft.ts`): its top, its length, its flare, its fit. */
  readonly skirt?: SkirtSettings;
  /** Its skirt's colour (a tint of the pack's ATHLETIC knit, as its painted part was dyed): a skirt has no paint of its own to take one from. */
  readonly skirtTint?: string;
  /** HIS (the male base model's): offered on him and only on him (`offeredOutfits`); every other outfit is hers. */
  readonly his?: true;
  /** A MODELLED SET it wears (`MODELLED_SETS`): one file of modelled pieces refitted to her, fetched as it is first worn. */
  readonly modelled?: ModelledSet }
/**
 * THE MODELLED SETS: the new female model's clothes refitted to the female base model (her file out of the site since
 * 2026-12-02: `scripts/newFemale/make.mjs` makes it again) (Joshua, 2026-12-01: "use the work
 * they did, but maybe trying to apply the clothing and some of the methods to our model"; `scripts/newFemale/fitGarment.mts`).
 * Each one file of pieces skinned to her skeleton, carrying her morphs by name; `shoes`: it has shoes of its own (her
 * sneakers stand aside for them). NONE YET: her tee, leggings and sneakers, the pilot, were passed on (Joshua, 2026-12-01:
 * "Let's pass on this shirt as we have the cloth and painted one that looks good… The bellybutton looks too big and we
 * already have something that works"); her coat set is to come ("I think the coat is fine though as we don't have one yet").
 */
export interface ModelledSetFile { readonly path: string; readonly shoes: boolean }
export const MODELLED_SETS: Readonly<Record<string, ModelledSetFile>> = Object.freeze({});
export type ModelledSet = string;
export const OUTFITS: readonly BuiltInOutfit[] = [
  { name: 'tee + leggings', garments: ['shirtAthletic', 'leggings'] },
  { name: 'top + low leggings', garments: ['shirtAthletic', 'leggingsLow'] },
  // (HER SET: its bottom painted -- the athletic bottom's black edging under its red, his reference's colours, MEASURED
  // off it: its lit red about (220, 47, 64) and its edging about (23, 11, 12) -- and its top in the same knit and
  // colours, its cords the edging's black: BIKINI_FABRIC above)
  { name: 'bikini', garments: ['bikini'], ...(BIKINI_BOTTOM_SOURCE === 'paint' ? { paint: [{ template: 'athleticBottomEdge', fabric: BIKINI_EDGING_FABRIC }, { template: 'athleticBottom', fabric: BIKINI_FABRIC }], fabrics: { bikini: BIKINI_FABRIC }, trims: { bikini: BIKINI_EDGING_FABRIC } } : {}) },
  { name: 'swimsuit', garments: ['swimsuit'] },
  { name: 'none', garments: [] },
  { name: 'spandex + high leggings', garments: ['shirtSpandexHigh', 'leggings'] },
  { name: 'spandex + low leggings', garments: ['shirtSpandexLow', 'leggingsLow'] },
  // PAINTED OUTFITS (Joshua, 2026-10-21: "try body paint for all the clothing"): the same white tee over grey
  // leggings, in both rises, as paint on her skin -- no garment file to download, no morphs of its own (it follows
  // every belly and breast shape for free). Layers paint bottom first. Only on the approved v2 body.
  // SARAH'S OUTFIT (Joshua, 2026-10-23, from his reference picture: "match and make the default outfit for Sarah, this
  // one"): a red tee over charcoal leggings, both custom colours measured off the picture. The picture's neckline is a
  // round scoop; a scoop painted on her today draws a wavy edge across the large triangles of her upper chest, so she
  // wears the crew, whose edge is clean, until a scoop can be drawn as cleanly
  // ...and the same outfit in the modelled spandex tee, light enough to offer: its round scoop neck and curved hem are
  // the picture's, its red is the same dye on jersey; the leggings stay painted under it
  // ...and THE NEW TEE, the procedural garment drafted from her (Joshua, 2026-10-27: "Make the new shirt the default,
  // and the other shirt as the second option to compare"): a raglan tee simulated as cloth, in her red, over the same
  // painted leggings. The light tee's cloth copy (CLOTH SIM) stays the next outfit, to compare
  { name: 'red raglan tee + charcoal leggings', garments: ['shirtSpandexLite'], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 0, tint: SARAH_LEGGINGS } }], fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0, tint: SARAH_RED } }, procedural: 'raglan' },
  { name: 'red spandex tee + charcoal leggings', garments: ['shirtSpandexLite'], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 0, tint: SARAH_LEGGINGS } }], fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0, tint: SARAH_RED } } },
  { name: 'red tee + charcoal leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 0, tint: SARAH_LEGGINGS } }, { template: 'teeShort', fabric: { family: 'jersey', colour: 0, tint: SARAH_RED } }] },
  { name: 'painted tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeShort', fabric: { family: 'jersey', colour: 0 } }] },
  { name: 'painted tee + low leggings', garments: [], paint: [{ template: 'leggingsUnder', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeShort', fabric: { family: 'jersey', colour: 0 } }] },
  { name: 'painted U-neck tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeU', fabric: { family: 'jersey', colour: 0 } }] },
  { name: 'painted V-neck tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeV', fabric: { family: 'jersey', colour: 0 } }] },
  // DRAWN TOPS from his sheet of sixteen (Joshua, 2026-11-14: "I actually went smarter and had ChatGPT do 16 styles...
  // Hopefully these will help to get started and have more than our list"; `topCut.ts`), each in his sheet's colour:
  // 04 the scoop, 02 the ringer -- its collar's and its sleeves' bands in its EDGING colour, his navy on his cream --
  // and 05 the long sleeve with its cuffs. (01 the crew and 03 the V are the tees above.)
  { name: 'painted scoop-neck tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeScoop', fabric: { family: 'jersey', colour: 0, tint: SHEET_PLUM } }] },
  { name: 'painted ringer tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeRinger', fabric: { family: 'jersey', colour: 0, tint: SHEET_CREAM }, edging: { family: 'jersey', colour: 0, tint: SHEET_NAVY } }] },
  { name: 'painted long-sleeve tee + leggings', garments: [], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template: 'teeLong', fabric: { family: 'jersey', colour: 0, tint: SHEET_DENIM } }] },
  // THE REST OF HIS SIXTEEN (Joshua, 2026-11-14: "finish all 10 remaining shirt tops"; 2026-11-15: "finish... the
  // remaining clothes"), in his sheet's order and colours: 06 the tank, 07 the sports bra, 08 the raglan -- its sleeves,
  // shoulders and neckband in its EDGING, his maroon on his heather grey -- 09 the henley, 10 the polo, 11 the mock neck,
  // 12 the square neck, 13 the camisole, 14 the boxy crop tee, 15 the wrap and 16 the button-up
  ...([
    ['painted tank top + leggings', 'tank', SHEET_TOPS.olive], ['painted sports bra + leggings', 'sportsBra', SHEET_TOPS.navy],
    ['painted raglan tee + leggings', 'teeRaglan', SHEET_TOPS.heather, SHEET_TOPS.maroon], ['painted henley + leggings', 'henley', SHEET_TOPS.oatmeal],
    ['painted polo shirt + leggings', 'polo', SHEET_TOPS.forest], ['painted mock-neck top + leggings', 'mockNeck', SHEET_TOPS.burgundy],
    ['painted square-neck tee + leggings', 'teeSquare', SHEET_TOPS.blue], ['painted camisole + leggings', 'camisole', SHEET_TOPS.rose],
    ['painted crop tee + leggings', 'cropTee', SHEET_TOPS.lilac], ['painted wrap top + leggings', 'wrap', SHEET_TOPS.rust],
    ['painted button-up shirt + leggings', 'buttonUp', SHEET_TOPS.chambray],
  ] as const).map(([name, template, tint, edging]): BuiltInOutfit => ({
    name, garments: [],
    // (the leggings every painted outfit here has. TRIED 2026-11-15 under the two that leave her middle bare, the sports
    // bra and the boxy crop: the leggings that sit under her belly, as his sheet's sit low -- on her at 0% their front
    // is a deep V down to her pubic bone, cut for a bump)
    paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }, { template, fabric: { family: 'jersey', colour: 0, tint }, ...(edging ? { edging: { family: 'jersey' as const, colour: 0, tint: edging } } : {}) }],
  })),
  { name: 'painted swimsuit', garments: [], paint: [{ template: 'swimsuit', fabric: { family: 'athletic', colour: 14 } }] },
  { name: 'painted leotard', garments: [], paint: [{ template: 'bodysuit', fabric: { family: 'athletic', colour: 15 } }] },
  // HIS SHEET OF BOTTOMS, THE TIGHT ONES (Joshua, 2026-11-15: "Let's work on all the bottoms…"; "Here is 16 bottoms
  // ChatGPT did... let's still fix the ragged edges for the painted bottoms to still work like pantyhose or tighter
  // bottoms"; `bottomCut.ts`), in his sheet's order and colours, each under the grey crop tee his figures wear: 01 the
  // high-rise leggings, 02 the low rise, 03 over her belly, 04 under it, 05 the capri, 06 the bike shorts. Put after
  // everything there was: no outfit has moved.
  ...([
    ['painted high-rise leggings', 'leggingsHigh', SHEET_BOTTOMS.black], ['painted low-rise leggings', 'leggingsLow', SHEET_BOTTOMS.slate],
    ['painted over-belly leggings', 'leggingsFull', SHEET_BOTTOMS.plum], ['painted under-belly leggings', 'leggingsUnder', SHEET_BOTTOMS.green],
    ['painted capri leggings', 'leggingsCapri', SHEET_BOTTOMS.charcoal], ['painted bike shorts', 'shortsBike', SHEET_BOTTOMS.maroon],
  ] as const).map(([name, template, tint]): BuiltInOutfit => ({
    name, garments: [],
    paint: [{ template, fabric: { family: 'athletic', colour: 0, tint } }, { template: 'cropTee', fabric: { family: 'jersey', colour: 0, tint: SHEET_BOTTOMS.tee }, dials: { hem: SHEET_BOTTOMS_TEE_HEM } }],
  })),
  // THE CLOTH TOPS (`CLOTH_TOPS`), over the grey painted leggings their painted twins wear. Put after everything there
  // was: no outfit has moved.
  ...CLOTH_TOPS.map(([name, tint, cut, construction]): BuiltInOutfit => ({
    name, garments: ['shirtSpandexLite'], paint: [{ template: 'leggingsFull', fabric: { family: 'athletic', colour: 1 } }],
    fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0, ...(tint ? { tint } : {}) } }, procedural: construction ?? 'raglan', cut,
  })),
  // THE SKIRTS' PILOT (`SKIRTS`): paint and cloth together. Put after everything there was: no outfit has moved.
  ...SKIRTS.map(([name, tint, skirt]): BuiltInOutfit => ({
    name, garments: [], skirt, skirtTint: tint,
    paint: [
      ...skirtUnderwear(tint),
      { template: 'cropTee', fabric: { family: 'jersey', colour: 0, tint: SHEET_BOTTOMS.tee }, dials: { hem: skirt.top === 'under' ? SHEET_BOTTOMS_TEE_HEM : SKIRT_OVER_BAND - 0.03 } },
    ],
  })),
  // ...AND WITH THE CLOTH TEE (`TEE_SKIRTS`): the new tee over or under the skirt, the skirt's painted short under both.
  ...TEE_SKIRTS.map(([name, tint, skirt, cut]): BuiltInOutfit => ({
    name, garments: ['shirtSpandexLite'], skirt, skirtTint: tint, procedural: 'raglan', cut,
    fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0 } }, paint: skirtUnderwear(tint),
  })),  // HIS OUTFITS (Joshua, 2026-11-20: "start on some clothing options for the male model"; the order he passed: his
  // underwear first, so he never loads bare, then the painted basics), all paint, offered on him alone. Put after
  // everything there was: no outfit has moved.
  ...([
    ['his boxer briefs', [['boxerBriefs', MALE_COLOURS.navy]]],
    ['his trunks', [['trunks', MALE_COLOURS.charcoal]]],
    ['his tee + athletic shorts', [['shortsMale', MALE_COLOURS.black], ['teeShort', MALE_COLOURS.white]]],
    ['his V-neck tee + athletic shorts', [['shortsMale', MALE_COLOURS.charcoal], ['teeV', MALE_COLOURS.heather]]],
    ['his sleeveless shirt + athletic shorts', [['shortsMale', MALE_COLOURS.navy], ['sleeveless', MALE_COLOURS.white]]],
    ['his long-sleeve shirt + tights', [['tightsMale', MALE_COLOURS.black], ['teeLong', MALE_COLOURS.navy]]],
  ] as const).map(([name, layers]): BuiltInOutfit => ({
    name, garments: [], his: true,
    paint: layers.map(([template, tint]) => ({ template, fabric: { family: template === 'teeShort' || template === 'teeV' || template === 'sleeveless' || template === 'teeLong' ? 'jersey' : 'athletic', colour: 0, tint } })),
  })),
  // HIS CLOTH TEES (Joshua, 2026-11-20: "focus on his cloth tee now"): the procedural tee tailored to him, over his
  // athletic shorts -- crew, V-neck and long sleeve. Put after his painted six
  ...([
    ['his cloth tee + athletic shorts', MALE_COLOURS.heather, MALE_COLOURS.black, { neckDepth: 0.025, neckWidth: 0.18, length: 17 }],
    ['his cloth V-neck tee + athletic shorts', MALE_COLOURS.navy, MALE_COLOURS.charcoal, { neckDepth: 0.13, neckWidth: 0.2, neckCurve: 1, length: 17 }],
    ['his cloth long-sleeve tee + athletic shorts', MALE_COLOURS.charcoal, MALE_COLOURS.black, { neckDepth: 0.025, sleeve: 100, length: 17 }],
  ] as const).map(([name, tee, shorts, cut]): BuiltInOutfit => ({
    name, garments: [], his: true, procedural: 'raglan', cut,
    paint: [{ template: 'shortsMale', fabric: { family: 'athletic', colour: 0, tint: shorts } }],
    fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0, tint: tee } },
  })),
  // HIS TRUE BRIEFS (Joshua, 2026-11-30): a leg opening shaped round his thigh (paintTemplates `briefsMale`). Put after
  // everything there was
  { name: 'his briefs', garments: [], his: true, paint: [{ template: 'briefsMale', fabric: { family: 'athletic', colour: 0, tint: MALE_COLOURS.black } }] },
  // THE CLOTH TEE OVER THE PENCIL SKIRT (Joshua, 2026-12-03: "hide all the other skirts while we fix it, leave the pencil
  // skirt"; the tee over a skirt as `TEE_SKIRTS` wear it, its skirt the pencil's own). Put after everything there was
  ...[TEE_PENCIL].map(([name, tint, skirt, cut]): BuiltInOutfit => ({
    name, garments: ['shirtSpandexLite'], skirt, skirtTint: tint, procedural: 'raglan', cut,
    fabrics: { shirtSpandexLite: { family: 'jersey', colour: 0 } }, paint: skirtUnderwear(tint),
  })),
  ...SPACE_OUTFITS,
];
/**
 * OUTFITS KEPT OFF THE MENU (Joshua, 2026-12-03, of the A-line, the mini and the maxi, the cloth tee over them cut off and
 * their tops wavy: "For now, hide all the other skirts while we fix it, leave the pencil skirt as it also allow custom
 * length and wavy on it"). Not on the Outfits tab's cards nor stepped by OUTFIT (`onMenu`, `menuOutfits`, `nextOutfit`);
 * still OFFERED (`offeredOutfits`): a character saved in one opens in it, and its card picture is baked as before.
 */
export const OUTFITS_OFF_MENU: ReadonlySet<string> = new Set([
  'cloth A-line skirt (under belly)', 'cloth mini skirt (under belly)', 'cloth maxi skirt (under belly)',
  'cloth tee over A-line skirt (under belly)', 'cloth tee over maxi skirt (under belly)', 'cloth tee over mini skirt (under belly)',
]);
/** Whether outfit `index` is on the menu (its card, and OUTFIT's steps): every outfit but those `OUTFITS_OFF_MENU` names. */
export const onMenu = (index: number): boolean => !!OUTFITS[index] && !OUTFITS_OFF_MENU.has(OUTFITS[index].name);
/**
 * NAMES THE BUILT-IN OUTFITS HAD (Joshua, 2026-11-13: "let's remove the word Sarah and keep everything generic"): the
 * three in her red tee were "Sarah · ..." until then, and a character or a look saved before holds that name. A saved
 * name is looked up through here (`outfitNamed`), so what was saved still opens in the outfit it was saved in.
 */
export const OUTFIT_FORMER_NAMES: Readonly<Record<string, string>> = Object.freeze({
  'Sarah · red raglan tee + charcoal leggings': 'red raglan tee + charcoal leggings',
  'Sarah · red spandex tee + charcoal leggings': 'red spandex tee + charcoal leggings',
  'Sarah · red tee + charcoal leggings': 'red tee + charcoal leggings',
  // (the skirts that sat over her belly until 2026-11-17, v0.9.41 and v0.9.42)
  'cloth A-line skirt (over belly)': 'cloth A-line skirt (under belly)',
  'cloth maxi skirt (over belly)': 'cloth maxi skirt (under belly)',
  'cloth tee tucked into A-line skirt': 'cloth tee over A-line skirt (under belly)',
  'cloth tee over high A-line skirt': 'cloth tee over maxi skirt (under belly)',
});
/** The built-in outfit of this name, or of a name it used to have; -1 for none. */
export function outfitNamed(name: string | null | undefined): number {
  if (!name) return -1;
  const now = OUTFIT_FORMER_NAMES[name] ?? name;
  return OUTFITS.findIndex((o) => o.name === now);
}
/** The red tee and charcoal leggings, all painted: nothing to download. */
export const PAINTED_DEFAULT_OUTFIT = OUTFITS.findIndex((o) => o.name === 'red tee + charcoal leggings');
/**
 * The outfit the room opens in on the approved v2 body: the NEW TEE, the procedural raglan tee simulated as cloth, in
 * her red, over the painted charcoal leggings (Joshua, 2026-10-27: "Make the new shirt the default"). Until then it was
 * the modelled spandex tee, light (2026-10-23: "use that shirt ChatGPT used, but ... compress it"), whose cloth copy
 * is now the second option (SIM_TEE_OUTFIT).
 */
export const SARAH_DEFAULT_OUTFIT = OUTFITS.findIndex((o) => o.name === 'red raglan tee + charcoal leggings');
/**
 * The light tee simulated as cloth (CLOTH SIM), the room's default until 2026-10-27, when Joshua made the new
 * procedural tee the default and kept this one "as the second option to compare". A look saved in it (her own,
 * `sarahLook.ts`) opens in the new tee, with its fabrics.
 */
export const SIM_TEE_OUTFIT = OUTFITS.findIndex((o) => o.name === 'red spandex tee + charcoal leggings');
/** Painted outfits are masks on the approved v2 body's own vertices: offered only where that body is (its recovered shirts are listed). */
export const paintedOutfitsAvailable = (available: readonly Garment[]): boolean => available.includes('shirtRelaxedHigh');
/**
 * THE ATHLETIC FIT IS THE TEE (Joshua, 2026-10-14: "keep Athletic Fit as the default
 * shirt; remove the old Relaxed Fit option once Athletic Fit is validated"). The grown
 * tee (`shirt`) stays in the file only for a model with no athletic tee yet (v2), which
 * wears it in its place.
 */
export function wornGarments(index: number, available: readonly Garment[]): Garment[] {
  return wantedGarments(index, available).filter((g) => available.includes(g));
}
/** What outfit `index` asks for on a model offering `available` (on the approved v2 body, its first two wear the recovered relaxed shirts). */
function wantedGarments(index: number, available: readonly Garment[]): Garment[] {
  const outfit = OUTFITS[((index % OUTFITS.length) + OUTFITS.length) % OUTFITS.length];
  if (available.includes('shirtRelaxedHigh') && (index === 0 || index === 1)) return index === 0 ? ['shirtRelaxedHigh', 'leggings'] : ['shirtRelaxedLow', 'leggingsLow'];
  return outfit.garments.map((g) => (g === 'shirtAthletic' && !available.includes(g) ? 'shirt' : g));
}
/**
 * An outfit a model cannot dress (v1 has no under-the-belly leggings) is skipped, not shown
 * half-worn. With no list of what the model carries, every outfit is offered.
 */
export function nextOutfit(index: number, available: readonly Garment[] = []): number {
  for (let step = 1; step <= OUTFITS.length; step += 1) {
    const next = (index + step) % OUTFITS.length;
    if (offered(next, available) && onMenu(next)) return next;
  }
  return (index + 1) % OUTFITS.length;
}
/** Whether a model offering `available` offers outfit `index` (what OUTFIT steps through, and the WEAR cards show). */
function offered(index: number, available: readonly Garment[]): boolean {
  if (OUTFITS[index].his) return false;
  const wanted = wantedGarments(index, available);
  if (OUTFITS[index].paint && available.length && !paintedOutfitsAvailable(available)) return false;
  // where painted outfits are, the modelled clothes that need their own files are kept but never offered, so never
  // downloaded (Joshua, 2026-10-22: "keep the modeled clothing, but not load them"); the bikini stays (its design is
  // protected, and its top is in her own file)
  if (paintedOutfitsAvailable(available) && recoveredPartsFor(wanted).some((part) => !LIGHT_PARTS.includes(part))) return false;
  return !available.length || wanted.every((g) => available.includes(g));
}
/**
 * The outfit a model offering `available` wears when asked for outfit `index`: that one where the model offers it, and
 * otherwise the outfit the room opens that model in (on the approved v2 body her red raglan tee; elsewhere the first).
 *
 * A FAULT FOUND 2026-11-13, there since this site was split from TRADDOMIUM: MODEL pressed round to v2-body again left
 * her in outfit 0 -- which a model without her painted outfits is put in -- and on her approved body outfit 0 is the
 * recovered relaxed shirt, whose 66 MB file is the game's and was never this site's. MEASURED in the room: "Her outfit
 * could not be downloaded", and RETRY asked for the same file again; only BACK got her back. An outfit OUTFIT never
 * steps to is not one she is left in.
 */
export function outfitWorn(index: number, available: readonly Garment[]): number {
  const i = ((Math.trunc(index) % OUTFITS.length) + OUTFITS.length) % OUTFITS.length;
  return offered(i, available) ? i : paintedOutfitsAvailable(available) ? SARAH_DEFAULT_OUTFIT : 0;
}
/** Every outfit a model offering `available` offers, in OUTFITS order, without 'none' (a blank outfit is NEW OUTFIT's). */
export function offeredOutfits(available: readonly Garment[], his = false): number[] {
  return OUTFITS.map((_, i) => i).filter((i) => OUTFITS[i].name !== 'none' && !!OUTFITS[i].his === his && (his || offered(i, available)));
}
/** The outfits whose cards the Outfits tab shows: those offered, less those kept off the menu (`OUTFITS_OFF_MENU`). */
export function menuOutfits(available: readonly Garment[], his = false): number[] {
  return offeredOutfits(available, his).filter(onMenu);
}
/** The outfit the MALE BASE MODEL opens in: his boxer briefs (he never loads bare). */
export const HIS_DEFAULT_OUTFIT = OUTFITS.findIndex((o) => o.name === 'his boxer briefs');
/** Where a built-in outfit's baked card picture is served (`scripts/bakeOutfitThumbs.mjs` writes it). */
export const outfitThumbPath = (name: string): string => `sarahlab/outfits/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.jpg`;
/**
 * THE v2 OUTFIT (Joshua, 2026-10-16/17): a white tank over grey maternity leggings, in two
 * rises, over the belly and under it. Each edge is a bound trim, its own primitive named
 * `<garment>Trim` (`.scratch/outfit/trim.mjs`), shown with its garment; the high leggings'
 * waistband is under the tank, so its trim is not drawn while the tank is worn.
 */
export function trimShown(material: string, shown: readonly Garment[]): boolean | null {
  if (!material.endsWith('Trim')) return null;
  const of = material.slice(0, -4) as Garment;
  if (!(GARMENTS as readonly string[]).includes(of)) return null;
  if (of === 'leggings' && (shown.includes('shirt') || shown.includes('shirtRelaxedHigh') || shown.includes('shirtSpandexHigh') || shown.includes('shirtSpandexLite'))) return false;
  return shown.includes(of);
}
export function outfitLine(index: number): string {
  return `OUTFIT · ${OUTFITS[((index % OUTFITS.length) + OUTFITS.length) % OUTFITS.length].name}`;
}

/**
 * The bump slider reads as how much bump there is. Each target's weight: the two
 * keys either side of the slider share it, every other target is 0.
 */
/** The bump slider's top: twice the model's own belly. */
export const BUMP_MAX_PERCENT = 200;

/**
 * RANDOMIZE's controls (Joshua, 2026-10-22): the bump (in the BELLY group, so the group lock holds it too) and every
 * body-shape control, each with the range RANDOMIZE picks from until it is changed -- the bump its whole slider, a shape
 * control twice its natural spread either side of the approved value (`BodyControlSpec.spread`). A control added to
 * BODY_CONTROLS later (height, hips, waist, arms, face) joins here with no other change.
 */
export const BODY_RANDOM_SPECS: readonly RandomSpec[] = Object.freeze([
  Object.freeze({ key: 'bump', group: 'belly', min: 0, max: BUMP_MAX_PERCENT, step: 1, defaultMin: 0, defaultMax: BUMP_MAX_PERCENT }),
  ...BODY_CONTROLS.map((c) => Object.freeze({ key: c.key, group: c.group, min: c.min, max: c.max, step: c.step, defaultMin: Math.max(c.min, c.fallback - 2 * c.spread), defaultMax: Math.min(c.max, c.fallback + 2 * c.spread) })),
]);


/**
 * SARAH v2'S CURVE, SWITCHABLE (Joshua, 2026-10-13: "If a curvature correction is
 * necessary at 100%, implement it as a separate, reversible shape refinement that can
 * be toggled for comparison"). Her master is 100% and is never reshaped; the bake
 * writes the corrected upper-belly curve at 100% as its own target, and the Lab's
 * CURVE button turns it on. Full at 100%, gone by 85% (the smaller sizes are built
 * from the master) and by 150% (the grown sizes carry the curve themselves).
 * v1 has no such target and the button is not shown for it.
 */
export const BELLY_REFINE_TARGET = 'bellyRefine';

/**
 * THE SEATED CORRECTIVE (Joshua, 2026-10-14: "if the lower belly still has a slight
 * point while sitting, try a subtle pose-specific corrective morph. Do not modify the
 * approved standing geometry"). `scripts/addSeatCorrective.mjs` bakes `bellySeat`,
 * which carries the bump's lower flanks forward over the thighs; it is on only while
 * she sits, scaled by how far into the sit she is (`seated`, 0..1, so a transition can
 * ease it). It is full from 90% to 110% and gone by 50% and by 150%: under 50% the
 * bump is too small to be covered, and past 150% the pelvis weighting
 * (`scripts/protectGrownBump.mjs`) already keeps the underside round, where this shape,
 * written on the 100% body, would flatten a facet into the bigger flank.
 * It is a shape, not soft tissue: nothing here answers to contact.
 */
export const SEAT_TARGET = 'bellySeat';

export function seatCorrectiveWeight(seated: number, bumpPercent: number): number {
  const s = Math.min(1, Math.max(0, Number.isFinite(seated) ? seated : 0));
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  const ease = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
  return s * ease((b - 0.5) / 0.4) * (1 - ease((b - 1.1) / 0.4));
}

/**
 * SARAH v2's SEATED CORRECTIVE (Joshua, 2026-10-14: "As the legs bend upward, gradually
 * reduce the belly's downward tilt only as much as needed to avoid intersection... minimal
 * or no correction when standing"). `bellySeatV2` (scripts/sarahV2Correctives.mjs) eases
 * the lower half of her bump up and a little forward; seated it is nothing by 50%, all of
 * it at 100%, and grows on to twice that at 200%, where the bump hangs lowest. Standing it
 * is nothing at every size. v1 has no such target and ignores it.
 */
export const SEAT_V2_TARGET = 'bellySeatV2';
export function seatCorrectiveV2Weight(seated: number, bumpPercent: number): number {
  const s = Math.min(1, Math.max(0, Number.isFinite(seated) ? seated : 0));
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  const u = Math.min(1, Math.max(0, (b - 0.5) / 0.5));
  return s * (b <= 1 ? u * u * (3 - 2 * u) : b);
}

export function refineWeight(on: boolean, bumpPercent: number): number {
  if (!on) return 0;
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  if (b <= 1) { const u = Math.min(1, Math.max(0, (b - 0.85) / 0.15)); return u * u * (3 - 2 * u); }
  return Math.max(0, 1 - (b - 1) / 0.5);
}

export function refineLine(on: boolean): string {
  return on ? 'CURVE · refined' : 'CURVE · as modelled';
}

/**
 * A value tabulated at the belly keys (largest first), at a belly size, along a belly curve: the approved straight
 * crossfade, or the experiment's (`bellyInterpolation.ts`), which weighs every key.
 */
function keyed(table: readonly (readonly [number, number])[], bumpPercent: number, curve: BellyCurve): number {
  const w = bellyKeyWeights(bumpPercent, curve);
  let v = 0;
  for (const [s, r] of table) { const k = BELLY_KNOTS.indexOf(s); if (k >= 0) v += w[k] * r; }
  return v;
}

/** Each belly key target's weight at a size. `curve` is the experiment (default: exactly the approved slider). */
export function bellyWeights(bumpPercent: number, curve: BellyCurve = 'approved'): Record<string, number> {
  if (curve !== 'approved') {
    const w = bellyKeyWeights(bumpPercent, curve), out: Record<string, number> = {};
    for (const [s, name] of BELLY_KEYS) if (name) out[name] = w[BELLY_KNOTS.indexOf(s)];
    return out;
  }
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  const out: Record<string, number> = {};
  for (const [, name] of BELLY_KEYS) if (name) out[name] = 0;
  for (let i = 0; i < BELLY_KEYS.length - 1; i += 1) {
    const [s0, n0] = BELLY_KEYS[i], [s1, n1] = BELLY_KEYS[i + 1];
    if (b > s0 || b < s1) continue;
    const f = (s0 - b) / (s0 - s1);
    if (n0) out[n0] = 1 - f;
    if (n1) out[n1] = f;
    break;
  }
  return out;
}

/**
 * Original bust at zero. Research-informed nominal volume targets are 1.30 at
 * belly 100 and an optional larger 1.55 at 200. Width is capped at +10%.
 * These are artistic shape targets, not measured anatomy or predictions.
 */
export const BREAST_TARGETS = Object.freeze({ small: 'breast0', big: 'breast100', bob: 'breastBob' });
/** Nominal volume target, not measured mesh volume or a medical prediction. */
export function breastVolumeRatio(bumpPercent: number): number {
  const p = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100));
  return p <= 100 ? 1 + 0.30 * p / 100 : 1.30 + 0.25 * (p - 100) / 100;
}
export function breastPercent(bumpPercent: number): number {
  return (breastVolumeRatio(bumpPercent) - 1) / 0.55 * 100;
}
/**
 * The breasts' own spring: lighter than the bump, so a little quicker and a little
 * looser. GAME TUNING.
 */
export const BREAST_SPRING = Object.freeze({ hz: 2.8, damping: 0.28, maxM: 0.012, maxAccel: 40 });
/** One step of the breasts' spring, in place (the same body motion as the bump's). */
export function stepBreastSpring(s: BellySpring, dt: number, upAccel: number, leftAccel: number): BellySpring {
  return stepSpring(s, dt, upAccel, leftAccel, BREAST_SPRING);
}
/** How much of their spring's travel the breasts show (Joshua, 2026-10-08: "reduce the breast bounce by 55%"). GAME TUNING. */
export const BREAST_SWING = 0.45;
/** breastBob's weight: the spring's drop, bigger breasts swinging more. */
export function breastBobWeight(bumpPercent: number, s: BellySpring): number {
  return BREAST_SWING * breastVolumeRatio(bumpPercent) * (s.y / BELLY_MOTION.bobM);
}

export function breastWeights(bumpPercent: number): Record<string, number> {
  const b = breastPercent(bumpPercent);
  return {
    [BREAST_TARGETS.small]: 0,
    [BREAST_TARGETS.big]: b / 100,
  };
}

/**
 * THE BUST GROWS THE WAY THE BELLY DOES (Joshua, 2026-10-15: "make the breasts look more
 * rounded from the front... do the breasts similar to the belly and how it gets bigger and
 * smaller"). `breastGrow` (scripts/sarahV2Refine.mjs) is her own 0% breast scaled evenly in
 * every direction to BREAST_GROW_MAX_VOLUME; a blend of one even scaling is an even scaling,
 * so each size is her round 0% shape, at the same nominal volume targets as before
 * (`breastVolumeRatio`). A model that carries it uses it in place of `breast100`; one that
 * does not (v1) keeps `breast100` exactly.
 */
export const BREAST_GROW_TARGET = 'breastGrow';

/**
 * Sarah v2 sits the settled way (`SeatedPose.settled`, Joshua, 2026-10-15: "refine the seated
 * pose so it still looks natural and comfortable with the belly"); v1 keeps the sit it was
 * tuned with.
 */
export function settledSitFor(modelId: string): boolean {
  return modelId.startsWith('v2');
}
export const BREAST_GROW_MAX_VOLUME = 1.55;
export function breastGrowWeight(bumpPercent: number): number {
  return (Math.cbrt(breastVolumeRatio(bumpPercent)) - 1) / (Math.cbrt(BREAST_GROW_MAX_VOLUME) - 1);
}
export function breastWeightsFor(bumpPercent: number, grows: boolean): Record<string, number> {
  if (!grows) return breastWeights(bumpPercent);
  return { [BREAST_TARGETS.small]: 0, [BREAST_TARGETS.big]: 0, [BREAST_GROW_TARGET]: breastGrowWeight(bumpPercent) };
}

/**
 * THE UPPER BELLY, A LITTLE TALLER AND FULLER (Joshua, 2026-10-15: "from around the belly
 * button upward, by about 5% more height/fullness... keep this subtle"). `bellyUpper`
 * (scripts/sarahV2Refine.mjs) is written on the 100% bump; each size takes it by how big its
 * own upper bump is against 100%'s, crossfaded between the keys the way `bellyWeights` is.
 * Measured on v2 by the script and stamped in the file (`bellyUpperScale`); the test holds
 * this table to the file.
 */
export const BELLY_UPPER_TARGET = 'bellyUpper';
export const BELLY_UPPER_SCALE: readonly (readonly [number, number])[] = [
  [2, 1.649], [1.5, 1.32], [1, 1], [0.75, 0.513], [0.6, 0.306], [0.5, 0.169], [0.3, 0.042], [0.25, 0.01], [0, 0],
];
export function bellyUpperWeight(bumpPercent: number, curve: BellyCurve = 'approved'): number {
  if (curve !== 'approved') return keyed(BELLY_UPPER_SCALE, bumpPercent, curve);
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  for (let i = 0; i < BELLY_UPPER_SCALE.length - 1; i += 1) {
    const [s0, r0] = BELLY_UPPER_SCALE[i], [s1, r1] = BELLY_UPPER_SCALE[i + 1];
    if (b > s0 || b < s1) continue;
    const f = (s0 - b) / (s0 - s1);
    return r0 * (1 - f) + r1 * f;
  }
  return 0;
}

/** 0.075 mm per percent, capped at the baked 10.5 mm projection (140%). */
export function navelWeights(bumpPercent: number, navelPercent = 0): Record<string, number> {
  const p=Math.min(BUMP_MAX_PERCENT,Math.max(0,Number.isFinite(bumpPercent)?bumpPercent:100));
  // v1's own navel shapes, with the NAVEL control added on (Sarah v2's navel is `navelFlat`, below)
  const n = Number.isFinite(navelPercent) ? navelPercent / 100 : 0, out = Math.min(1, p / 140) + n;
  return {navelIn:Math.min(1,Math.max(0,-out)),navelOut:Math.min(1,Math.max(0,out))};
}

/**
 * Sarah v2's outie arrives at 75% (Joshua, 2026-10-14: "starts protruding at
 * approximately 75% belly instead of 50%"). Her outie is modelled into the 100% master;
 * `navelFlat` (scripts/sarahV2Correctives.mjs) settles it into an ordinary navel. Fully
 * on to 75%, eased off by 100%, off past it, so the outie rises smoothly over the last
 * quarter and stays as modelled through 200%. A model without the target ignores it.
 */
export const NAVEL_FLAT_TARGET = 'navelFlat';
export const NAVEL_OUT_FROM_PERCENT = 75;
export function navelFlatWeight(bumpPercent: number): number {
  const p = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100));
  const t = Math.min(1, Math.max(0, (p - NAVEL_OUT_FROM_PERCENT) / (100 - NAVEL_OUT_FROM_PERCENT)));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * THE NAVEL CONTROL (Joshua, 2026-10-24: "a manual bellybutton in/out slider under the body section which is separate
 * from the clothing so I can adjust how much of an innie or outie bellybutton is there independent of the automatic
 * bellybutton size per belly % like the breast size"). Like the bust's SIZE it sits ON TOP of what the belly slider
 * gives. The automatic navel is `navelFlatWeight` (1 an ordinary innie, 0 her modelled outie), so how far OUT she is
 * at a size is `1 - navelFlatWeight(bump)`, and 0 on the control is exactly that.
 *
 * The control slides her from that point toward either end of what her navel can be:
 *   - -100 is the deepest innie: the same `navelFlat` shape carried on inward, `NAVEL_INNIE_EXTRA` of it again;
 *   - +100 is the fullest outie: her modelled outie and `NAVEL_OUTIE_EXTRA` more.
 * Both ends are the same at every belly size, and so is 0. In between it is a straight line each side, so there is
 * no stretch of the slider that moves nothing, at a small belly or a big one. Both limits were chosen from renders.
 *
 * It is her body, not her clothes. NAVEL DETAIL under fabric still settles it as before, and a tee over it never
 * follows it in deeper than an ordinary navel, because fabric bridges an innie.
 */
export const NAVEL_INNIE_EXTRA = 0.6;
export const NAVEL_OUTIE_EXTRA = 0.3;
export function navelFlatFor(bumpPercent: number, navelPercent: number): number {
  const n = Number.isFinite(navelPercent) ? Math.min(100, Math.max(-100, navelPercent)) / 100 : 0;
  const auto = 1 - navelFlatWeight(bumpPercent);
  const outie = n < 0 ? auto + n * (auto + NAVEL_INNIE_EXTRA) : auto + n * (1 + NAVEL_OUTIE_EXTRA - auto);
  return 1 - outie;
}
/** What the NAVEL control's line adds: where her navel stands now, at this belly size. */
export function navelState(bumpPercent: number, navelPercent: number): string {
  const outie = 1 - navelFlatFor(bumpPercent, navelPercent);
  if (outie < -0.02) return `deeper innie (${Math.round(-outie / NAVEL_INNIE_EXTRA * 100)}% of the way)`;
  if (outie < 0.05) return 'innie';
  if (outie <= 1.001) return `outie ${Math.round(outie * 100)}%`;
  return `fuller outie (+${Math.round((outie - 1) / NAVEL_OUTIE_EXTRA * 100)}%)`;
}

/** The BIRTH OPENING slider's line (Joshua, 2026-10-31: "add a slider... where you can see how it looks with the
 * different sizes in the room"): how far open, and how wide that is across (the full opening is 10 cm). */
/** The FOLD BACK slider's line (Joshua, 2026-11-08: "Manually: The skin folds plus the main joints... 1st outer 30°, 2nd
 * mid 30°, 3rd inner {closest to body} 30°, 4th default joints"): how far, and each fold's angle as laid. */
/** The X-RAY slider's line (Joshua, 2026-11-08, Phase 1 step 5: "Add an x-ray view to the room: the skeleton and organs
 * seen through her body" -- her bones see-through by this much; her belly skin, when it comes, under the same switch). */
export function xrayLine(percent: number): string {
  const p = Math.round(Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0)));
  return p === 0 ? 'X-RAY · off' : `X-RAY ${p}% · her bones see-through, her organs and baby solid`;
}

export function foldBackLine(percent: number, angles: { outer: number; mid: number; inner: number; hinge: number } | null): string {
  const p = Math.round(Math.min(100, Math.max(0, percent)));
  if (!angles) return `FOLD BACK ${p}%`;
  const d = (a: number) => `${Math.round(a)}°`;
  return p === 0 && angles.outer < 0.5 ? 'FOLD BACK · closed' : `FOLD BACK ${p}% · lip ${d(angles.outer)} · middle ${d(angles.mid)} · inner ${d(angles.inner)} · hinge ${d(angles.hinge)}`;
}

/**
 * BIRTH OPENING's line: what is set by hand, and what is drawn where that is something else --
 *   `legsPercent`: how open her legs' spread has her (legsOpen.ts; Joshua, 2026-11-14: "to a max of 20% in recline and
 *     squat, legs apart would be 12%"), said when it is more than the slider's;
 *   `inBirth`: a birth has her opening -- the slider is where the birth began (his "I set the start at 40% opening before
 *     I pressed it"), and is hers again once the birth is put back.
 */
export function birthOpenLine(percent: number, heldTo: number | null = null, legsPercent = 0, inBirth = false): string {
  const p = Math.round(Math.min(100, Math.max(0, percent)));
  if (inBirth) return `BIRTH OPENING · with the birth now · it began at ${p}% (RESET to set it)`;
  const legs = Math.round(Math.min(100, Math.max(0, Number.isFinite(legsPercent) ? legsPercent : 0)));
  if (legs > p) return `BIRTH OPENING ${p}% · her legs open her ${legs}% · ${(legs / 10).toFixed(1)} cm across`;
  if (p === 0) return 'BIRTH OPENING · closed';
  // (held back by her legs: what it is, and why -- spread her legs and it goes on)
  if (heldTo !== null) return `BIRTH OPENING ${p}% · held to ${(heldTo * 100).toFixed(1)} cm by her legs`;
  return `BIRTH OPENING ${p}% · ${(p / 10).toFixed(1)} cm across`;
}

/**
 * The birth bulge slider's line (Joshua, 2026-11-02: a separate slider for the area pushing outward, since in a real
 * birth it opens first and only bulges out once the baby's head is low, past her cervix and in the birth canal).
 */
export function birthBulgeLine(percent: number, cmAtFull = 5): string {
  const p = Math.round(Math.min(100, Math.max(0, percent)));
  if (p === 0) return 'BIRTH BULGE · none';
  return `BIRTH BULGE ${p}% · ${((p / 100) * cmAtFull).toFixed(1)} cm out`;
}

/**
 * The belly slider's line. `fullTerm` is her belly % at full term: her BIGGEST as it is in force (baby.ts `herChart`) --
 * the chart's 100% for one baby with no baby count, 120% for a first baby by the rule, more with twins -- so "past full
 * term" is past HERS (2026-11-13: with her BIGGEST at 120% the line said "past full term" beside "her week now 40").
 */
export function bumpLine(bumpPercent: number, fullTerm = 100): string {
  const p = Math.round(Math.min(BUMP_MAX_PERCENT, Math.max(0, bumpPercent)));
  const breasts = ` · bust volume target ${breastVolumeRatio(p).toFixed(2)}×`;
  if (p === 100) return `BUMP 100% · as modelled${breasts}`;
  if (p === 0) return `BUMP 0% · nearly flat${breasts}`;
  return (p > Math.round(Number.isFinite(fullTerm) ? fullTerm : 100) ? `BUMP ${p}% · past full term` : `BUMP ${p}%`) + breasts;
}

/**
 * HOW FAR EACH FINGER JOINT BENDS AT A FULL CURL, degrees, knuckle first (Joshua,
 * 2026-10-08: "add finger limits and try and make sure the fingers bend
 * realistically"). It used to be 80° at every joint, so a fist bent each finger 240°
 * into its own palm, and the thumb half that at all three joints, its base included.
 * BIOLOGICAL SHAPE, eased for a mesh: a hand's knuckle flexes to about 90°, the middle
 * joint 100°, the tip 70°; these stop short of that so a fist closes without the
 * fingertips driving through the palm. The thumb's base barely bends (it swings), so
 * most of its fold is in the two joints past it. Nothing bends backward: the slider
 * runs 0 to 100% and a bend is never below zero.
 */
export const FINGER_LIMITS_DEG = Object.freeze({ finger: [70, 90, 55], thumb: [25, 45, 60] });
/** How much the thumb's fold leans into the palm as well as across it toward the little finger. */
export const THUMB_TO_PALM = 0.6;

/** One finger joint's bend, radians, for a curl percent: never backward, never past its limit. */
export function fingerBend(curlPercent: number, jointInChain: number, thumb: boolean): number {
  const limits = thumb ? FINGER_LIMITS_DEG.thumb : FINGER_LIMITS_DEG.finger;
  const limit = limits[Math.min(limits.length - 1, Math.max(0, jointInChain))];
  const curl = Math.min(100, Math.max(0, Number.isFinite(curlPercent) ? curlPercent : 0)) / 100;
  return curl * limit * (Math.PI / 180);
}

export function fingersLine(curlPercent: number): string {
  const p = Math.round(Math.min(100, Math.max(0, curlPercent)));
  return p === 0 ? 'FINGERS · open' : p === 100 ? 'FINGERS · fist' : `FINGERS · ${p}% curled`;
}

/**
 * The line under her name: which model she is and what it carries. The model on the menu goes by its name (Joshua,
 * 2026-11-13: "call it like it's supposed to 'Female Base Model'"; no character is named by the room itself: "let's
 * remove the word Sarah and keep everything generic"); `named` false leaves that name off, for when it is already the
 * line above (a character not yet given a name of her own).
 */
export function statusLine(loaded: boolean, failed: boolean, garments: readonly string[], hasBelly: boolean, model = 0, named = true): string {
  const m = SARAH_LAB_MODELS[((model % SARAH_LAB_MODELS.length) + SARAH_LAB_MODELS.length) % SARAH_LAB_MODELS.length];
  const called = MODEL_NAMES[m.id];
  if (failed) return `${m.path} did not load`;
  if (!loaded) return `loading ${called ?? m.id}…`;
  // (his clothes are all paint: none of them is in his file, and he is not without clothes)
  const g = garments.length ? `${garments.length} garment${garments.length === 1 ? '' : 's'}` : isMaleModel(m.id) ? 'painted clothes' : 'no clothes in this file yet';
  const rest = `${hasBelly ? 'belly slider' : 'no belly slider'} · ${g}`;
  if (called) return named ? `${called} · ${rest}` : rest;
  return `model ${m.id} · ${rest}`;
}

// ------------------------------------------------------------ the bump's weight

/**
 * THE BUMP HAS WEIGHT (Joshua, 2026-10-07: "add a weight with the belly so it can
 * move and kind of jiggle, but not like jello... it could still tilt the belly
 * downward like 1-3° to look heavy"). The bake writes three motion targets
 * (`scripts/bellyMorph.mjs`), each the full bump moved with its edges held:
 * `bellyTilt` pitches it front-down by `BELLY_MOTION.tiltRad`, `bellyBob` drops it
 * and `bellySway` moves it to her left by `BELLY_MOTION.bobM`. A renderer drives
 * them with `stepBellySpring` and `bellyMotionWeights`; all of it scales with the
 * bump, so a flat belly does not move at all.
 */
export const BELLY_MOTION = Object.freeze({
  tilt: 'bellyTilt',
  bob: 'bellyBob',
  sway: 'bellySway',
  /** bellyTilt at weight 1, radians (the bake's MOTION_TILT_RAD): a true 20° turn */
  tiltRad: (20 * Math.PI) / 180,
  /** bellyBob and bellySway at weight 1, metres (the bake's MOTION_BOB_M) */
  bobM: 0.01,
});

/**
 * The spring: a mass that lags the body and settles. GAME TUNING, chosen to read
 * as heavy rather than as jelly: a low, slow bounce (2.2 Hz) damped so the second
 * swing is about a third of the first (ζ 0.32), and never more than 1.5 cm.
 */
export const BELLY_SPRING = Object.freeze({ hz: 2.2, damping: 0.32, maxM: 0.015, maxAccel: 40 });
/**
 * The weight slider's tilt, degrees front-down, from 0 to this. It was 3°; Joshua
 * asked for more on the big sizes (2026-10-07: "maybe just add a tilt in the belly
 * direction downwards like 10° or so"). A belly smaller than the model's tilts in
 * proportion; the model's and bigger tilt by the slider's degrees.
 */
export const BELLY_TILT_MAX_DEG = 10;
/**
 * Past the model's own belly the weight tilts it by itself (Joshua, 2026-10-07: "no
 * tilt until 100% then 200% = 20°"): rising evenly from none at 100% to 20° at 200%,
 * a fifth of a degree for every percent over 100. The WEIGHT slider adds to it, from 0.
 */
export const SIZE_TILT_DEG_PER_PERCENT = 0.2;
/**
 * THE TILT IS A DIAL (Joshua, 2026-10-15: "add a Belly Tilt control with three comparison
 * presets: 0°... 10°: half of our current 20°... 20°: current shape, preserved exactly").
 * The "degrees" are what the size tilt reaches at 200%; it still begins at 100% and rises
 * evenly, so 20 is the approved behaviour exactly and 10 is half of it at every size.
 * NOT a rotation: the degrees name a weight on `bellyTilt`, a sag shape that drops the
 * bump's lower front (6 cm at weight 1, along a line 30° forward of straight down, a third
 * of that under the bust). See `scripts/bellyMorph.mjs`, `sag`.
 */
export const SIZE_TILT_DEFAULT_DEG = 20;
export const SIZE_TILT_MAX_DEG = 20;
export const SIZE_TILT_PRESETS_DEG = [0, 10, 20] as const;
export function sizeTiltDeg(bumpPercent: number, atFullDeg: number = SIZE_TILT_DEFAULT_DEG): number {
  const p = Math.min(BUMP_MAX_PERCENT, Math.max(100, Number.isFinite(bumpPercent) ? bumpPercent : 100));
  const full = Math.min(SIZE_TILT_MAX_DEG, Math.max(0, Number.isFinite(atFullDeg) ? atFullDeg : SIZE_TILT_DEFAULT_DEG));
  return (p - 100) * SIZE_TILT_DEG_PER_PERCENT * (full / SIZE_TILT_DEFAULT_DEG);
}
/**
 * SEATED, HER THIGHS CARRY THE BUMP (Joshua, 2026-10-15: "Sitting should use an effective
 * belly tilt of approximately 0–5°, regardless of the character's standing tilt... implement
 * this as a pose-dependent adjustment rather than permanently changing the character's
 * selected tilt").
 *
 * The selected tilt is never written: what changes is the tilt USED. Fully seated it is the
 * selected tilt scaled onto 0–5° (20° sits at 5°, 10° at 2.5°, 0° at 0°), so two characters
 * who differ standing still differ seated, by a quarter as much. `seated` is 0 standing and 1
 * fully down; anything between is a sit or a rise in progress, eased (smoothstep) so the tilt
 * leaves and returns with no kink. A future sit animation drives `seated` from its own
 * progress; the Lab, whose legs switch at once, ramps it: quickly going down
 * (`SEATED_TILT_DOWN_SECONDS`), because until it arrives the standing tilt hangs the bump
 * into thighs that are already there, and more slowly coming up (`SEATED_TILT_UP_SECONDS`),
 * where the legs have already left and the bump simply settles back to her own tilt.
 *
 * Measured (sections through each thigh, settled sit): with the standing 20° the bump's
 * underside passes 7-12 mm into the far half of her thighs at 150-200%; at the seated 5°,
 * nothing does. What remains is the fold where her lower belly meets the top of the thigh
 * near the hip, the same at every size and already there on the approved 100% body.
 */
export const SEATED_TILT_MAX_DEG = 5;
export const SEATED_TILT_DOWN_SECONDS = 0.35;
export const SEATED_TILT_UP_SECONDS = 0.8;
export function effectiveTiltDeg(selectedDeg: number, seated: number): number {
  const sel = Math.min(SIZE_TILT_MAX_DEG, Math.max(0, Number.isFinite(selectedDeg) ? selectedDeg : SIZE_TILT_DEFAULT_DEG));
  const u = Math.min(1, Math.max(0, Number.isFinite(seated) ? seated : 0)), e = u * u * (3 - 2 * u);
  return sel + (sel * (SEATED_TILT_MAX_DEG / SIZE_TILT_MAX_DEG) - sel) * e;
}
/** One frame of a sit or a rise: `seated` walks linearly toward its target (0 or 1), the whole way in the down or up time. */
export function stepSeated(seated: number, target: number, dt: number): number {
  const s = Math.min(1, Math.max(0, Number.isFinite(seated) ? seated : 0)), t = target >= 0.5 ? 1 : 0;
  if (!(dt > 0)) return s;
  return t > s ? Math.min(t, s + dt / SEATED_TILT_DOWN_SECONDS) : Math.max(t, s - dt / SEATED_TILT_UP_SECONDS);
}

/** Each centimetre the bump drops also pitches it this many tilt-target weights: it swings, not slides. */
const BOUNCE_TILT = 0.25 * (0.1 / ((20 * Math.PI) / 180)); // the same swing as before the tilt target became 20°

/** The bump's displacement from where it hangs, metres (y down, x to her left), and how fast. */
export interface BellySpring { y: number; vy: number; x: number; vx: number }
export const restingBellySpring = (): BellySpring => ({ y: 0, vy: 0, x: 0, vx: 0 });

/**
 * One step of the spring, in place. `upAccel` and `leftAccel` are the body's own
 * acceleration there (m/s², up and to her left): the bump lags it, so the body
 * rising throws the bump down and a step to the left throws it right. Substeps of
 * at most 1/240 s keep it stable on a slow frame; a jump (a pose change, a
 * teleport) is clamped rather than flung.
 */
export function stepBellySpring(s: BellySpring, dt: number, upAccel: number, leftAccel: number): BellySpring {
  return stepSpring(s, dt, upAccel, leftAccel, BELLY_SPRING);
}

interface SpringTuning { readonly hz: number; readonly damping: number; readonly maxM: number; readonly maxAccel: number }
function stepSpring(s: BellySpring, dt: number, upAccel: number, leftAccel: number, tune: SpringTuning): BellySpring {
  const w = 2 * Math.PI * tune.hz, c = 2 * tune.damping * w;
  const clampA = (a: number) => (Number.isFinite(a) ? Math.max(-tune.maxAccel, Math.min(tune.maxAccel, a)) : 0);
  const ay = clampA(upAccel), ax = clampA(leftAccel);
  const total = Math.min(Math.max(0, Number.isFinite(dt) ? dt : 0), 0.1);
  const steps = Math.max(1, Math.ceil(total / (1 / 240)));
  const h = total / steps;
  for (let k = 0; k < steps && h > 0; k += 1) {
    s.vy += (-w * w * s.y - c * s.vy + ay) * h;
    s.vx += (-w * w * s.x - c * s.vx - ax) * h;
    s.y += s.vy * h;
    s.x += s.vx * h;
    const m = tune.maxM;
    if (Math.abs(s.y) > m) { s.y = Math.sign(s.y) * m; s.vy = 0; }
    if (Math.abs(s.x) > m) { s.x = Math.sign(s.x) * m; s.vx = 0; }
  }
  return s;
}

/**
 * A walk's own bounce, as the acceleration of the body: the hips rise and fall
 * twice a stride, about 2 cm either way (BIOLOGICAL SHAPE: the centre of mass
 * travels some 4 to 5 cm in a walking step), eased to WALK_BOUNCE_M. The lab's walk
 * turns joints and never lifts the body, so it adds this; a body that really moves
 * feeds its own.
 */
/**
 * How far the walk lifts the body each step, metres, for the springs to feel. 2 cm
 * is about a real walk's; it threw the bump about too much to look at (Joshua,
 * 2026-10-08: "the bounce is a little too much while walking... maybe lower 60%
 * less"), so 40% of it. GAME TUNING.
 */
export const WALK_BOUNCE_M = 0.02 * 0.4;

export function walkBounceAccel(phase: number, strideSeconds: number): number {
  if (!(strideSeconds > 0)) return 0;
  const w = (4 * Math.PI) / strideSeconds; // two steps a stride
  return -w * w * WALK_BOUNCE_M * Math.cos(4 * Math.PI * phase);
}

/**
 * How far a walk carries the hips side to side, metres: a real walk shifts the pelvis about 2.5 cm over the standing
 * foot, once each way a stride, and the walk-on-the-spot leaves that out too. Cut to 40% like the bounce, for the same
 * reason. GAME TUNING.
 */
export const WALK_SWAY_M = 0.025 * 0.4;

/** The sideways acceleration of that sway, m/s², toward her left (+x) -- one full cycle a stride. */
export function walkSwayAccel(phase: number, strideSeconds: number): number {
  if (!(strideSeconds > 0)) return 0;
  const w = (2 * Math.PI) / strideSeconds; // one sway a stride
  return -w * w * WALK_SWAY_M * Math.sin(2 * Math.PI * phase);
}

/** How much of the spring's travel the bump shows. GAME TUNING. */
export const BELLY_SWING = 0.45;

/** The three motion targets' weights for a bump size, a resting tilt and the spring. */
export function bellyMotionWeights(bumpPercent: number, tiltDeg: number, s: BellySpring, sizeTiltAtFullDeg: number = SIZE_TILT_DEFAULT_DEG): Record<string, number> {
  // a bigger belly is heavier: it tilts and swings by its size, the model's own being 1
  const size = Math.min(BUMP_MAX_PERCENT, Math.max(0, bumpPercent)) / 100;
  const tilt = Math.min(BELLY_TILT_MAX_DEG, Math.max(0, tiltDeg)) * (Math.PI / 180);
  const bob = s.y / BELLY_MOTION.bobM;
  // how much it swings: grows with the bump to full term and NO further, at half the
  // spring's travel (Joshua, 2026-10-08: "the belly especially past 100% is too
  // exaggerated... lower even more"). A bigger belly is heavier, which moves less.
  const swing = BELLY_SWING * Math.min(1, size);
  return {
    [BELLY_MOTION.tilt]: (Math.min(1, size) * tilt + sizeTiltDeg(bumpPercent, sizeTiltAtFullDeg) * (Math.PI / 180)) / BELLY_MOTION.tiltRad + swing * BOUNCE_TILT * bob,
    [BELLY_MOTION.bob]: swing * bob,
    [BELLY_MOTION.sway]: swing * (s.x / BELLY_MOTION.bobM),
  };
}

/**
 * A REAL T-POSE, AND EVERY ANGLE ON THE WAY (Joshua, 2026-10-15: "test the arms at 0, 30,
 * 45, 60 and 90 degrees... both arms together and individually"). v1 is modelled in a T,
 * so its bind pose already is one; v2 is modelled arms-down. Each chosen upper arm is
 * turned at its shoulder, in the bind pose's world frame, from the direction it was
 * modelled in toward level and straight out, by `fraction` of the way: 1 is the T
 * (about 90 degrees for v2, nothing for v1).
 */
export interface TPoseJoint { readonly x: number; readonly y: number; readonly z: number }
export interface TPoseTurn { readonly joint: number; readonly ax: number; readonly ay: number; readonly az: number; readonly radians: number }
export function tPoseTurns(bind: readonly TPoseJoint[], arms: readonly { shoulder: number; elbow: number; out: 1 | -1; fraction?: number }[]): TPoseTurn[] {
  const turns: TPoseTurn[] = [];
  for (const { shoulder, elbow, out, fraction = 1 } of arms) {
    const s = bind[shoulder], e = bind[elbow];
    if (!s || !e || fraction <= 0) continue;
    const v = [e.x - s.x, e.y - s.y, e.z - s.z], l = Math.hypot(v[0], v[1], v[2]);
    if (!l) continue;
    const u = [v[0] / l, v[1] / l, v[2] / l], t = [out, 0, 0];
    const c = [u[1] * t[2] - u[2] * t[1], u[2] * t[0] - u[0] * t[2], u[0] * t[1] - u[1] * t[0]], sin = Math.hypot(c[0], c[1], c[2]), cos = u[0] * t[0] + u[1] * t[1] + u[2] * t[2];
    if (sin < 1e-6) continue;
    turns.push({ joint: shoulder, ax: c[0] / sin, ay: c[1] / sin, az: c[2] / sin, radians: Math.atan2(sin, cos) * Math.min(1, fraction) });
  }
  return turns;
}
/** Which arms the ARMS slider raises, in the order its button cycles them. */
export const ARM_SIDES = Object.freeze(['both', 'left', 'right'] as const);
export type ArmSide = (typeof ARM_SIDES)[number];
export function armsLine(degrees: number, side: ArmSide = 'both'): string {
  const d = Math.round(Math.min(90, Math.max(0, degrees)));
  return `ARMS · ${d}°${side === 'both' ? '' : ` · ${side} only`}`;
}
/**
 * The raised-arm shapes (armRaiseL for the arm modelled toward +x, armRaiseR toward -x)
 * tuck the skin shared by arm and torso into the armpit. They come in sooner than the
 * angle does, because the web forms early: 1 - (1 - t)^2 of the shape at t of the raise
 * (56% at 30 degrees, 75% at 45, 89% at 60, all of it level). GAME TUNING against renders.
 */
export const ARM_RAISE_TARGETS = Object.freeze({ plusX: 'armRaiseL', minusX: 'armRaiseR' });
export function armRaiseWeight(degrees: number): number {
  const t = Math.min(1, Math.max(0, (Number.isFinite(degrees) ? degrees : 0) / 90));
  return 1 - (1 - t) * (1 - t);
}

// ------------------------------------------------------------ body shape (Joshua, 2026-10-15)

/**
 * The bump's size, in the shape fields' terms: how big each size's bump is against 100%'s,
 * over the whole bump and below the navel (`scripts/sarahV2Shape.mjs` measures and stamps
 * them as `bellyShapeScale` / `bellyLowerScale`; the test holds these to the file). The
 * upper one is `BELLY_UPPER_SCALE`.
 */
export const BELLY_SHAPE_SCALE: readonly (readonly [number, number])[] = [
  [2, 1.565], [1.5, 1.279], [1, 1], [0.75, 0.59], [0.6, 0.397], [0.5, 0.27], [0.3, 0.088], [0.25, 0.044], [0, 0],
];
export const BELLY_LOWER_SCALE: readonly (readonly [number, number])[] = [
  [2, 1.506], [1.5, 1.25], [1, 1], [0.75, 0.643], [0.6, 0.46], [0.5, 0.339], [0.3, 0.12], [0.25, 0.067], [0, 0],
];
function scaleAt(table: readonly (readonly [number, number])[], bumpPercent: number, curve: BellyCurve = 'approved'): number {
  if (curve !== 'approved') return keyed(table, bumpPercent, curve);
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  for (let i = 0; i < table.length - 1; i += 1) {
    const [s0, r0] = table[i], [s1, r1] = table[i + 1];
    if (b > s0 || b < s1) continue;
    const f = (s0 - b) / (s0 - s1);
    return r0 * (1 - f) + r1 * f;
  }
  return 0;
}

/**
 * MANUAL SIZE MAY GO PAST THE SLIDER'S BUST (Joshua, 2026-10-15: "for manual control, allow
 * the breast size to go up to x2.0, but if using the simple slider, only that x1.55 we
 * have... allow manual control to override the normal default max size").
 *
 * The belly slider alone still carries the bust from 1.0x to 1.55x volume. The SIZE control
 * starts from whatever the slider gives: upward, +100% is `BREAST_MANUAL_MAX_VOLUME` at every
 * belly size (+50% is halfway there), so the whole travel of the control does something and
 * its top is the same 2.0x whether she is at 30% or 200%; downward the same way, -100% is
 * 0.5x. All of it is volume against her own unpregnant (0%) bust, the 1.0x the slider starts
 * from (100% belly carries 1.30x).
 * `breastGrow` is one even scaling about the breast's middle, so taking its weight past 1 is
 * that same even scaling, larger: nothing new is invented past 1.55x.
 */
export const BREAST_MANUAL_MAX_VOLUME = 2.0;
/** ...and down to half (Joshua, 2026-10-15: "minimum at 0.5x, max at 2.0x"): -100% is 0.5x at every belly size. */
export const BREAST_MANUAL_MIN_VOLUME = 0.5;
/** How many `breastGrow` units the bust is: 1 at the slider's 1.55x, about 1.81 at 2.0x. */
export function breastGrowUnits(bumpPercent: number, sizePercent = 0): number {
  return (bustScale(bumpPercent, sizePercent) - 1) / (Math.cbrt(BREAST_GROW_MAX_VOLUME) - 1);
}
/** The bust's volume against her own 0% breast: the slider's, with the SIZE control on top. */
export function bustVolume(bumpPercent: number, sizePercent = 0): number {
  const base = breastVolumeRatio(bumpPercent), s = Math.min(100, Math.max(-100, Number.isFinite(sizePercent) ? sizePercent : 0));
  const end = s >= 0 ? BREAST_MANUAL_MAX_VOLUME : BREAST_MANUAL_MIN_VOLUME;
  return base + (end - base) * Math.abs(s) / 100;
}
/** The bust's linear scale against her own 0% breast. */
export function bustScale(bumpPercent: number, sizePercent = 0): number {
  return Math.cbrt(bustVolume(bumpPercent, sizePercent));
}

/**
 * HEIGHT is not a scale, it is a shift, and a shift is not linear: a field written for 1 cm
 * at 100% and multiplied up to 3 cm of a 200% bump turned the bump pointed and ridged. So
 * `scripts/sarahV2Shape.mjs` writes the shift EXACTLY at the slider's ends (2 cm up, 2 cm
 * down) for each size key's own bump (100, 150, 200%), and this crossfades: from nothing to
 * the end by how far the slider is moved, and between the two keys either side of the size
 * shown (below 100% the 100% field, by how big the bump is against 100%'s).
 */
export const BELLY_HEIGHT_END_CM = 2;
export function bellyHeightWeights(heightCm: number, bumpPercent: number, curve: BellyCurve = 'approved'): Record<string, number> {
  const h = Math.min(BELLY_HEIGHT_END_CM, Math.max(-BELLY_HEIGHT_END_CM, Number.isFinite(heightCm) ? heightCm : 0));
  const dir = h >= 0 ? 'Up' : 'Down', other = h >= 0 ? 'Down' : 'Up', t = Math.abs(h) / BELLY_HEIGHT_END_CM;
  const b = Math.min(BUMP_MAX_PERCENT, Math.max(0, Number.isFinite(bumpPercent) ? bumpPercent : 100)) / 100;
  const keys: Record<string, number> = { '': 0, '150': 0, '200': 0 };
  if (curve !== 'approved') {
    // every key's weight: below 100% the 100% field by each key's size, above it the 150% and 200% fields
    const w = bellyKeyWeights(bumpPercent, curve);
    keys[''] = keyed(BELLY_SHAPE_SCALE.filter(([s]) => s <= 1), bumpPercent, curve);
    keys['150'] = w[BELLY_KNOTS.indexOf(1.5)]; keys['200'] = w[BELLY_KNOTS.indexOf(2)];
  } else if (b <= 1) keys[''] = scaleAt(BELLY_SHAPE_SCALE, bumpPercent);
  else if (b <= 1.5) { const u = (b - 1) / 0.5; keys[''] = 1 - u; keys['150'] = u; }
  else { const u = (b - 1.5) / 0.5; keys['150'] = 1 - u; keys['200'] = u; }
  const out: Record<string, number> = {};
  for (const [k, w] of Object.entries(keys)) { out[`shape:bellyHeight${dir}${k}`] = t * w; out[`shape:bellyHeight${other}${k}`] = 0; }
  return out;
}

/**
 * Each shape field's strength for a body and a belly size (`scripts/sarahV2Shape.mjs` writes
 * one field per control at one unit: 10%, 1 cm or 5°). Every belly field is relative to the
 * size shown (a +10% width is 10% of THAT bump), every breast field to the bust as big as it
 * is; position is in centimetres whatever the size. All defaults give all zeros.
 */
export function bodyShapeFieldWeights(shape: BodyShape, bumpPercent: number, curve: BellyCurve = 'approved'): Record<string, number> {
  const S = scaleAt(BELLY_SHAPE_SCALE, bumpPercent, curve), Up = bellyUpperWeight(bumpPercent, curve), Lo = scaleAt(BELLY_LOWER_SCALE, bumpPercent, curve);
  const s = bustScale(bumpPercent, shape.breastSize);
  return {
    ...bellyHeightWeights(shape.bellyHeight, bumpPercent, curve),
    'shape:bellyWidth': (shape.bellyWidth / 10) * S,
    'shape:bellyDepth': (shape.bellyDepth / 10) * S,
    'shape:bellyUpper': (shape.bellyUpper / 10) * Up,
    'shape:bellyLower': (shape.bellyLower / 10) * Lo,
    'shape:breastGrowMore': Math.max(0, breastGrowUnits(bumpPercent, shape.breastSize) - 1),
    // spacing is two fields: apart, and together (held off her midline so the breasts meet, never cross)
    'shape:breastSpacingOut': Math.max(0, shape.breastSpacing),
    'shape:breastSpacingIn': Math.max(0, -shape.breastSpacing),
    'shape:breastWidth': (shape.breastWidth / 10) * s,
    'shape:breastHeight': (shape.breastHeight / 10) * s,
    'shape:breastDepth': (shape.breastDepth / 10) * s,
    'shape:breastPosition': shape.breastPosition,
    'shape:breastDroop': (shape.breastDroop / 5) * s,
    'shape:breastUpper': (shape.breastUpper / 10) * s,
    'shape:breastLower': (shape.breastLower / 10) * s,
    // her nipples out of her breast over 100% (nippleShape.ts; under 100% her normal map's relief eases off instead)
    [NIPPLES_FIELD]: Math.max(0, ((shape.nipples ?? 100) - 100) / 100),
  };
}

/** The bust's own GPU weights with the SIZE control: the same even scaling, to a little more or less volume. */
export function breastWeightsForShape(bumpPercent: number, grows: boolean, sizePercent: number): Record<string, number> {
  if (!grows || !sizePercent) return breastWeightsFor(bumpPercent, grows);
  // past 1.55x the rest of the growth is `shape:breastGrowMore` (bodyShapeFieldWeights), which keeps the cleavage
  return { [BREAST_TARGETS.small]: 0, [BREAST_TARGETS.big]: 0, [BREAST_GROW_TARGET]: Math.min(1, breastGrowUnits(bumpPercent, sizePercent)) };
}
