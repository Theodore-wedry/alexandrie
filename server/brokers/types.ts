import type {BrokerId} from '../../src/lib/quantx/model.ts';

/**
 * Connecteur d’un compte externe (courtier, néobanque, plateforme crypto) : LECTURE SEULE.
 * Cette interface n’a volontairement aucune méthode pour passer un ordre ou déplacer de l’argent :
 * QuantX ne peut rien envoyer à un courtier, quel que soit le connecteur branché.
 *
 * Plus tard : Interactive Brokers ou Alpaca (API officielles), et un agrégateur bancaire de type Powens ou Bridge
 * pour les comptes courants. Trade Republic n’a pas d’API publique officielle : il passera par l’agrégateur ou restera manuel.
 */
export type BrokerBalance={cashEur:number,investedEur:number,totalEur:number,at:number};
export type BrokerHolding={symbol:string,name:string,qty:number,valueEur:number};
export type BrokerProvider={
  /** Nom affiché et nature du compte. */
  describe:(id:BrokerId)=>{name:string,kind:string},
  balances:(id:BrokerId)=>Promise<BrokerBalance>,
  holdings:(id:BrokerId)=>Promise<BrokerHolding[]>,
};
