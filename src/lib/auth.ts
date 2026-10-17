/** Interface de raccordement : le fournisseur doit créer une session serveur sécurisée.
 * Aucun email ni mot de passe n’est conservé par le prototype. */
export type AuthResult={status:'authenticated';user:{id:string;email:string}}|{status:'unavailable'|'error';message:string}
  /** Mot de passe correct, code envoyé par email : la session s’ouvre après vérification du code. */
  |{status:'twoFactor';challenge:string;email:string;method:'email'|'personal'};
export interface AuthProvider {
  signUp(input:{email:string;password:string;name?:string}):Promise<AuthResult>;
  signIn(input:{email:string;password:string}):Promise<AuthResult>;
  google():Promise<AuthResult>;
}
let provider:AuthProvider|null=null;
export function configureAuth(next:AuthProvider){provider=next}
const unavailable=():Promise<AuthResult>=>Promise.resolve({status:'unavailable',message:'L’authentification n’est pas encore connectée. Aucun compte n’a été créé et tes identifiants n’ont pas été envoyés.'});
export const auth={
  signUp:(input:{email:string;password:string;name?:string})=>provider?provider.signUp(input):unavailable(),
  signIn:(input:{email:string;password:string})=>provider?provider.signIn(input):unavailable(),
  google:()=>provider?provider.google():unavailable(),
};
