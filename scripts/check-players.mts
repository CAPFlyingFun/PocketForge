// scripts/check-players.mts
// ------------------------------------------------------------
// 🔨 GitHub's check of the game players (.github/workflows/players.yml): a real game made from a player by
// PocketForge's OWN export code (src/export), as a phone makes it -- then Android's apksigner and aapt2, an Android
// emulator and a Windows PC run it there.
//   npx tsx scripts/check-players.mts android <player.apk> <out.apk>
//   npx tsx scripts/check-players.mts windows <player.exe> <out.exe>
// The game is the 🏎 Racer template, in PocketForge as built (dist/index.html: run `npm run build` first).
// A signing key is made for the check and forgotten: nothing here is anyone's.
// ------------------------------------------------------------
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { gameHtml, partsOfPage } from '../src/export/playHtml';
import { apkFor, versionCodeNow } from '../src/export/apk';
import { makeSigningKey, signerOf } from '../src/export/apkSign';
import { exeFor } from '../src/export/exe';
import { icoFromPngs } from '../src/export/icons';

const [kind, playerPath, outPath] = process.argv.slice(2);
if (!kind || !playerPath || !outPath) { console.error('usage: check-players.mts android|windows <player> <out>'); process.exit(2); }

const parts = partsOfPage(readFileSync('dist/index.html', 'utf8'));
if (!parts) { console.error('dist/index.html has no inline code: run npm run build first'); process.exit(1); }
const { racer } = await import('../src/samples/templates');
const project = racer();
const title = 'Racer 🏎';
const html = gameHtml(parts, project, title);
const player = new Uint8Array(readFileSync(playerPath));
mkdirSync(dirname(outPath), { recursive: true });

if (kind === 'android') {
  const signer = await signerOf(await makeSigningKey());
  const apk = await apkFor(player, {
    appId: 'com.pocketforge.check.racer', label: title, versionCode: versionCodeNow(), versionName: '1.0', hold: 'sideways', html,
  }, signer);
  writeFileSync(outPath, apk);
  console.log(`made ${outPath}: ${apk.length} bytes (the game ${html.length})`);
} else if (kind === 'windows') {
  const png = new Uint8Array(readFileSync('public/icon-192.png'));
  const exe = await exeFor(player, html, {
    id: 'com.pocketforge.check.racer', title, version: '1.0', width: project.settings.width, height: project.settings.height,
    fullscreen: false, ico: icoFromPngs([{ size: 192, png }]),
  });
  writeFileSync(outPath, exe);
  console.log(`made ${outPath}: ${exe.length} bytes (the game ${html.length})`);
} else {
  console.error('android or windows');
  process.exit(2);
}
