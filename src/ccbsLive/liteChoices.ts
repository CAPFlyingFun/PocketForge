// ccbsLive/liteChoices.ts
// ------------------------------------------------------------
// 🧍 CCBS LITE's choices, read straight from the Character Builder's own lists
// (ccbs/src, a copy of the builder's code): its hairstyles, hair colours, eye
// colours, facial hair and its PAINTED outfits. Used by the object's
// Character options card and by the Character blocks.
// ------------------------------------------------------------
import { HAIR_STYLES, MALE_HAIR_STYLES } from '@ccbs/sarahlab/hairStyles';
import { HAIR_COLOURS } from '@ccbs/sarahlab/hairColours';
import { EYE_COLOURS } from '@ccbs/sarahlab/faceLook';
import { BEARD_STYLE_IDS } from '@ccbs/sarahlab/faceRig';
import { COVERAGE_TEMPLATES, COVERAGE_DIALS, DRAWN_NECK, dialValue as dialValueOf, dialsFor, pieceKind, withDial, type CoverageParams, type PieceKind } from '@ccbs/sarahlab/paintTemplates';
import { CHEST_CUTOUT, NECK_RANGE, takesTurtleneck, type CutoutShape, type NeckStyle } from '@ccbs/sarahlab/topCut';
import { DEFAULT_LAYER_DETAIL } from '@ccbs/sarahlab/detailMaterials';
import type { LitePaint, LitePiece } from '../types';

/** [value, label] pairs, as a <select> or a block's choice wants them. */
export type Choices = [string, string][];

/** Hairstyles for a body ('' her own hair, 'none' bald). */
export function hairChoices(male: boolean): Choices {
  const styles = male ? MALE_HAIR_STYLES : HAIR_STYLES;
  return [['', male ? 'His own' : 'Her own'], ...styles.map((s): [string, string] => [s.id, s.name]), ['none', 'None (bald)']];
}
/** Every hairstyle either body has (for a block, which doesn't know whose head it is). */
export function allHairChoices(): Choices {
  const seen = new Set<string>();
  const out: Choices = [];
  for (const s of [...HAIR_STYLES, ...MALE_HAIR_STYLES]) if (!seen.has(s.id)) { seen.add(s.id); out.push([s.id, s.name]); }
  out.push(['none', 'None (bald)']);
  return out;
}
export const hairColourChoices = (): Choices => [['', 'Own colour'], ...HAIR_COLOURS.map((c): [string, string] => [c.colour, c.name])];
export const eyeChoices = (): Choices => [['', 'Own colour'], ...EYE_COLOURS.map((c): [string, string] => [c.colour, c.name])];
export const beardChoices = (): Choices => BEARD_STYLE_IDS.map((id): [string, string] => [id, id === 'none' ? 'Clean-shaven' : id[0].toUpperCase() + id.slice(1)]);

/** A brand-new character for CCBS Lite: the builder's base body, as its room opens, under a name. */
export function freshBook(name: string, male: boolean): unknown {
  return {
    version: 1,
    characters: [{ name, savedAt: '', body: { model: male ? 'male-base' : 'v2-body', bump: 0, shape: '', refine: false, random: { rules: {}, groups: [] } }, clothes: null }],
    outfits: [],
  };
}
/** What a new character starts in: a painted tee and leggings (hers), his boxer briefs (his). */
export const freshOutfit = (male: boolean): string => (male ? 'his boxer briefs' : 'painted tee + leggings');

/** 🎨 Every painted style the builder has, of one kind (tops, bottoms, one-pieces like the catsuit, legwear). */
export function paintedStyles(kind: PieceKind): Choices {
  return COVERAGE_TEMPLATES.filter((t) => pieceKind(t.id) === kind).map((t): [string, string] => [t.id, t.name]);
}
export const PIECE_ORDER: readonly PieceKind[] = ['legwear', 'bottom', 'onePiece', 'top'];
export const PIECE_LABEL: Record<PieceKind, string> = { legwear: '🧦 Legwear', bottom: '👖 Bottom', onePiece: '🩱 One-piece', top: '👕 Top' };

/**
 * A piece's style with its own settings laid on (as the builder's editor lays them: its NECK SHAPE, its CHEST CUTOUT,
 * then each slider) -- null for a style the builder hasn't.
 */
export function pieceParams(piece: LitePiece): CoverageParams | null {
  const t = COVERAGE_TEMPLATES.find((x) => x.id === piece.id);
  if (!t) return null;
  let p: CoverageParams = t.params;
  if (takesTurtleneck(p)) {
    if (piece.neck === 'turtle') p = { ...p, neckFront: NECK_RANGE.dial };
    else if (piece.neck && piece.neck in DRAWN_NECK) p = { ...p, neckShape: piece.neck as NeckStyle, neckFront: DRAWN_NECK[piece.neck as NeckStyle] };
    if (piece.cutout) p = { ...p, cutout: piece.cutout === 'none' ? null : { ...(p.cutout ?? CHEST_CUTOUT.default), shape: piece.cutout as CutoutShape } };
  }
  for (const [id, v] of Object.entries(piece.dials ?? {})) {
    if (dialsFor(p).includes(id as never)) p = withDial(p, id as never, v);
  }
  return p;
}

/** A piece's sliders: the builder's name for each, its range and its value now. */
export function pieceDials(piece: LitePiece): { id: string; name: string; min: number; max: number; value: number }[] {
  const p = pieceParams(piece);
  if (!p) return [];
  return dialsFor(p).map((id) => {
    const d = COVERAGE_DIALS.find((x) => x.id === id)!;
    return { id, name: d.name, min: d.min, max: d.max, value: piece.dials?.[id] ?? dialValueOf(p, id) };
  });
}
/** Whether a piece takes a NECK SHAPE and a CHEST CUTOUT (the catsuit, the leotard, the swimsuit). */
export const takesNeckShape = (piece: LitePiece): boolean => { const p = pieceParams(piece); return !!p && takesTurtleneck(p); };
/** Its NECK SHAPE now, and its CUTOUT now. */
export function neckShapeOf(piece: LitePiece): string {
  const p = pieceParams(piece);
  if (!p) return 'crew';
  if (p.neckFront !== null && p.neckFront > 1) return 'turtle';
  return piece.neck ?? (p.neckShape as string | undefined) ?? 'crew';
}
export const cutoutOf = (piece: LitePiece): string => pieceParams(piece)?.cutout?.shape ?? 'none';

/** A painted outfit made in PocketForge as the builder keeps clothes: a paint layer a piece, legwear lowest, the top highest. */
export function paintClothes(p: LitePaint): unknown {
  const layers = PIECE_ORDER.map((k) => p[k]).filter((x): x is NonNullable<typeof x> => !!x).map((piece) => {
    const t = COVERAGE_TEMPLATES.find((x) => x.id === piece.id);
    if (!t) return null;
    return {
      choice: { fabric: { family: piece.fabric ?? 'athletic', colour: 0, tint: piece.colour }, match: true, trim: null, stitch: 1, opacity: null },
      detail: DEFAULT_LAYER_DETAIL,
      template: { id: t.id, params: pieceParams(piece) ?? t.params },
      mask: '',
    };
  }).filter(Boolean);
  return { outfit: 'none', shirtLength: 0, layers, garments: {} };
}
