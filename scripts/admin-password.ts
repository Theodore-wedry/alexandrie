/**
 * Crée ou change les identifiants de l’administrateur, sur cette machine uniquement.
 *   npm run admin:password
 *   npm run admin:password -- toi@exemple.fr
 * Écrit ADMIN_EMAIL et l’empreinte du mot de passe (jamais le mot de passe lui-même) dans .env.local.
 */
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createInterface} from 'node:readline/promises';
import {hashAdminPassword} from '../server/auth.ts';

const ENV_FILE=resolve(process.cwd(),'.env.local');
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Saisie masquée : rien ne s’affiche pendant qu’on tape le mot de passe. */
function askHidden(question:string){
  return new Promise<string>((done,fail)=>{
    const input=process.stdin;
    if(!input.isTTY)return fail(new Error('Lance cette commande dans un terminal.'));
    process.stdout.write(question);
    let value='';
    input.setRawMode(true);input.resume();input.setEncoding('utf8');
    const onData=(chunk:string)=>{
      for(const ch of chunk){
        if(ch==='\r'||ch==='\n'){input.setRawMode(false);input.pause();input.off('data',onData);process.stdout.write('\n');return done(value)}
        if(ch==='\u0003'){process.stdout.write('\n');process.exit(130)}
        if(ch==='\u007f'||ch==='\b')value=value.slice(0,-1);
        else if(ch>=' ')value+=ch;
      }
    };
    input.on('data',onData);
  });
}

async function main(){
  let email=(process.argv[2]??'').trim().toLowerCase();
  if(!email){
    const rl=createInterface({input:process.stdin,output:process.stdout});
    email=(await rl.question('Email de l’administrateur : ')).trim().toLowerCase();
    rl.close();
  }
  if(!EMAIL.test(email))throw new Error('Adresse email invalide.');
  const password=await askHidden('Mot de passe admin (12 caractères minimum, différent de tes autres mots de passe) : ');
  if(password.length<12)throw new Error('Mot de passe trop court : 12 caractères minimum.');
  if(await askHidden('Confirme le mot de passe : ')!==password)throw new Error('Les deux mots de passe ne correspondent pas.');

  const hash=await hashAdminPassword(password);
  const previous=existsSync(ENV_FILE)?readFileSync(ENV_FILE,'utf8').split('\n'):[];
  // On retire l’ancien bloc admin (et les anciens réglages ADMIN_EMAILS / ADMIN_SIGNUP_CODE), le reste du fichier est conservé tel quel.
  const kept=previous.filter(line=>!/^(ADMIN_EMAIL|ADMIN_PASSWORD_HASH|ADMIN_EMAILS|ADMIN_SIGNUP_CODE)=/.test(line)&&!line.startsWith('# --- Administrateur')&&!line.startsWith('# Ton adresse d’administrateur')&&!line.startsWith('# Code secret que tu choisis'));
  while(kept.length&&kept[kept.length-1].trim()==='')kept.pop();
  kept.push('','# --- Administrateur : écrit par npm run admin:password, ne pas modifier à la main ---',`ADMIN_EMAIL=${email}`,`ADMIN_PASSWORD_HASH=${hash}`,'');
  writeFileSync(ENV_FILE,kept.join('\n'),{mode:0o600});
  console.log(`\nAdministrateur enregistré : ${email}`);
  console.log('Relance « npm start », puis connecte-toi sur /connexion avec cet email et ce mot de passe.');
}

main().catch(error=>{console.error(`\n${error instanceof Error?error.message:error}`);process.exit(1)});
