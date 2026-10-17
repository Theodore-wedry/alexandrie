/**
 * Génère le code personnel de double authentification des comptes theowedry et wedrytheo.
 *   npm run personal:code
 * Le code (20 caractères, lettres et chiffres) s’affiche UNE fois dans ce terminal : note-le.
 * Seule son empreinte (PERSONAL_CODE_HASH) est écrite dans .env.local ; un nouveau code remplace l’ancien.
 * Ensuite : npm run vercel:env, puis redéploie, pour l’appliquer en ligne.
 */
import {randomInt} from 'node:crypto';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {hashAdminPassword} from '../server/auth.ts';

// Sans 0/O ni 1/I/L : impossible de les confondre en recopiant.
const ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ENV_FILE=resolve(process.cwd(),'.env.local');

const code=Array.from({length:20},()=>ALPHABET[randomInt(ALPHABET.length)]).join('');
const hash=await hashAdminPassword(code);
const lines=(existsSync(ENV_FILE)?readFileSync(ENV_FILE,'utf8').split('\n'):[]).filter(l=>!/^PERSONAL_CODE_HASH=/.test(l)&&!l.startsWith('# --- Code personnel'));
while(lines.length&&lines[lines.length-1].trim()==='')lines.pop();
lines.push('','# --- Code personnel (theowedry, wedrytheo) : écrit par npm run personal:code, ne pas modifier à la main ---',`PERSONAL_CODE_HASH=${hash}`,'');
writeFileSync(ENV_FILE,lines.join('\n'),{mode:0o600});

console.log('\n  Ton code personnel (comptes theowedry et wedrytheo) :\n');
console.log(`      ${code.match(/.{5}/g)!.join('-')}\n`);
console.log('  Note-le maintenant dans ton gestionnaire de mots de passe : il ne sera plus jamais affiché.');
console.log('  Tirets et majuscules facultatifs à la saisie.\n');
