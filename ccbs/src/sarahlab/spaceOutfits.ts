// Paint only: all palette values, cuts and layer order below are GAME TUNING.
// The neutral white swatch (index 0) takes the custom dye without shifting it.
import type { BuiltInOutfit, PaintedLayer } from './sarahLabTool';

const ink = '#23242b', wine = '#70263e', ice = '#e0e4ea', steel = '#51596b';
const gold = '#dca963', teal = '#65c7bf', red = '#ac393e', navy = '#273552';
const fabric = (tint: string) => ({ family: 'athletic' as const, colour: 0, tint });
const piece = (template: string, tint: string, edge: string, dials?: PaintedLayer['dials']): PaintedLayer =>
  ({ template, fabric: fabric(tint), edging: fabric(edge), dials });
const look = (name: string, description: string, paint: PaintedLayer[], his = false): BuiltInOutfit =>
  ({ name, description, garments: [], paint, ...(his ? { his: true } : {}) });

export const SPACE_OUTFITS = [
  // Reference sheets in docs/reference/gdm-outfits, in filename and panel order.
  look('Crimson Relay', 'A cropped wine flight jacket over charcoal low-slung leggings.', [
    piece('leggingsUnder', ink, wine), piece('cropTee', wine, ice, { hem: 0.58, sleeve: 1, neckline: 1.04 }), piece('socks', wine, steel)]),
  look('Polar Courier', 'An ice-white flight suit with wine shoulder panels and dark waist binding.', [
    piece('bodysuitFull', ice, wine), piece('teeRaglan', ice, wine, { sleeve: 0.2, hem: 0.12 }), piece('socks', ice, steel)]),
  look('Latchwing', 'A steel-blue harness set with pale bindings and matching thigh highs.', [
    piece('athleticBottom', steel, ice), piece('mockNeck', steel, ice, { hem: 0.58 }), piece('stockings', steel, ice)]),
  look('Shadow Operative', 'A graphite reconnaissance suit with low-visibility oxblood cuffs.', [
    piece('bodysuitFull', ink, wine), piece('teeLong', '#303037', wine, { neckline: 1.04 }), piece('socks', ink, red)]),
  look('Orbit Heroine', 'A dark leotard with an ivory breast panel and white thigh-high gaiters.', [
    piece('bodysuit', navy, gold), piece('cropTee', ice, gold, { hem: 0.61 }), piece('stockings', ice, gold)]),
  look('Star Knight', 'A wine-and-gold wrap cuirass over dark leggings and greaves.', [
    piece('leggingsHigh', ink, gold), piece('wrap', wine, gold), piece('socksKnee', ink, gold)]),
  look('Cobalt Vanguard', 'A cobalt patrol suit with red raglan shoulders and gold-bound greaves.', [
    piece('bodysuitFull', navy, gold), piece('teeRaglan', navy, red), piece('socksKnee', red, gold)]),
  // Original female uniforms.
  look('Tideglass', 'A sea-green survey tank over deep-water capris.', [piece('leggingsCapri', navy, teal), piece('tank', '#316966', teal)]),
  look('Amber EVA', 'A charcoal pressure suit with amber collar and matching boot cuffs.', [piece('bodysuitFull', ink, gold), piece('socksKnee', '#684838', gold)]),
  look('Violet Signal', 'A lilac ringer tee and plum cycling shorts for the comms deck.', [piece('shortsBike', '#422e50', ice), piece('teeRinger', '#ae8cbf', '#553064')]),
  look('Dawn Medic', 'An ivory wrap tunic and copper-bound slate leggings for the infirmary.', [piece('leggingsFull', steel, gold), piece('wrap', ice, '#bd6b51')]),
  look('Glacier Skiff', 'A blue three-quarter deck shirt over frost-trimmed knee shorts.', [piece('shortsKnee', navy, ice), piece('teeThreeQuarter', '#487c9a', ice)]),
  look('Dust Meridian', 'A rust mock-neck crop over sand-trimmed field leggings.', [piece('leggingsLow', '#433e39', gold), piece('mockNeck', '#a3523c', gold, { hem: 0.42 })]),
  // Original male uniforms: only offered on the male base.
  look('Dock Lantern', 'A safety-amber raglan over graphite dockworker tights.', [piece('tightsMale', ink, steel), piece('teeRaglan', ink, gold)], true),
  look('Deep Array', 'A teal-bound navy survey shirt and charcoal compression tights.', [piece('tightsMale', steel, teal), piece('teeLong', navy, teal)], true),
  look('Solar Sprint', 'A copper training tank with pale trim and dark athletic shorts.', [piece('shortsMale', ink, gold), piece('sleeveless', '#aa664c', ice)], true),
];
