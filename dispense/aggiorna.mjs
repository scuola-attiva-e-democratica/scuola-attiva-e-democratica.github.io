// Aggiorna dispense.json leggendo la cartella pubblica «Dispense pronte» del Drive «Appunti Ficino».
// Gira da solo su GitHub Actions (gratis). Legge SOLO la cartella pubblica: le cartelle private
// (foto degli appunti, gestione) non vengono mai toccate né elencate sul sito.
import { GoogleAuth } from 'google-auth-library';
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = '11j20ohk15lTMcixI0edMsTo0CvqqEOym'; // Dispense pronte (pubblica, sola lettura)
const OUT = 'dispense.json';
if (!process.env.FIREBASE_SA) { console.log('Manca il segreto FIREBASE_SA.'); process.exit(0); }

const auth = new GoogleAuth({ credentials: JSON.parse(process.env.FIREBASE_SA), scopes: ['https://www.googleapis.com/auth/drive.readonly'] });
const client = await auth.getClient();

async function list(parent) {
  const out = []; let pageToken = '';
  do {
    const q = encodeURIComponent(`'${parent}' in parents and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true`
      + `&fields=nextPageToken,files(id,name,mimeType,description,size,createdTime)` + (pageToken ? `&pageToken=${pageToken}` : '');
    const r = (await client.request({ url })).data;
    out.push(...(r.files || [])); pageToken = r.nextPageToken || '';
  } while (pageToken);
  return out;
}

const files = [];
async function walk(id, path, depth) {
  if (depth > 6) return;
  for (const f of await list(id)) {
    if (f.mimeType === 'application/vnd.google-apps.folder') await walk(f.id, [...path, f.name.trim()], depth + 1);
    else if (f.mimeType === 'application/pdf' && path.length >= 3)
      files.push({ id: f.id, n: f.name.trim(), d: (f.description || '').trim(), s: +f.size || 0, t: f.createdTime.replace(/\.\d+Z$/, 'Z'), p: path });
  }
}
try { await walk(ROOT, [], 0); }
catch (e) {
  const m = e?.response?.data?.error?.message || e.message;
  console.log('Non riesco a leggere il Drive:', m);
  if (/has not been used|is disabled/i.test(m)) console.log('Va attivata la Google Drive API nel progetto Firebase.');
  if (/not found|insufficient|permission/i.test(m)) console.log(`Condividi «Dispense pronte» (sola lettura) con: ${JSON.parse(process.env.FIREBASE_SA).client_email}`);
  process.exit(1);
}
files.sort((a, b) => a.p.join('/').localeCompare(b.p.join('/')) || a.n.localeCompare(b.n));
if (!files.length) { console.log('Nessun PDF trovato: non tocco la lista per sicurezza.'); process.exit(0); }

let old = {}; try { old = JSON.parse(readFileSync(OUT, 'utf8')); } catch (_) {}
if (JSON.stringify(old.files) === JSON.stringify(files)) { console.log(`Nessuna novità (${files.length} dispense).`); process.exit(0); }
writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), root: ROOT, files }));
console.log(`Lista aggiornata: ${files.length} dispense (prima ${old.files?.length ?? 0}).`);
