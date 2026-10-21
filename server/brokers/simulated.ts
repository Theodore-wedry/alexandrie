import {BROKERS, type BrokerId} from '../../src/lib/quantx/model.ts';
import type {BrokerBalance, BrokerHolding, BrokerProvider} from './types.ts';

/**
 * Connecteur simulé : « connecter » un compte le marque comme relié et renvoie des soldes de démonstration fixes.
 * Aucune donnée réelle n’est lue, aucun identifiant n’est demandé.
 */
const DEMO:Record<BrokerId,{cash:number,holdings:BrokerHolding[]}>={
  traderepublic:{cash:310,holdings:[{symbol:'CW8.PA',name:'ETF MSCI World',qty:5,valueEur:3060},{symbol:'AIR.PA',name:'Airbus',qty:4,valueEur:840}]},
  n26:{cash:2640,holdings:[]},
  revolut:{cash:1450,holdings:[{symbol:'AAPL',name:'Apple',qty:2,valueEur:410}]},
  ibkr:{cash:520,holdings:[{symbol:'MSFT',name:'Microsoft',qty:4,valueEur:1780},{symbol:'NVDA',name:'Nvidia',qty:10,valueEur:1680}]},
  coinbase:{cash:90,holdings:[{symbol:'BTC',name:'Bitcoin',qty:.02,valueEur:1860},{symbol:'ETH',name:'Ether',qty:.1,valueEur:340}]},
  binance:{cash:40,holdings:[{symbol:'SOL',name:'Solana',qty:3.6,valueEur:600}]},
};

export const simulatedBroker:BrokerProvider={
  describe:id=>{const b=BROKERS.find(x=>x.id===id)!;return {name:b.name,kind:b.kind}},
  async balances(id):Promise<BrokerBalance>{
    const d=DEMO[id],investedEur=d.holdings.reduce((n,h)=>n+h.valueEur,0);
    return {cashEur:d.cash,investedEur,totalEur:d.cash+investedEur,at:Date.now()};
  },
  async holdings(id){return DEMO[id].holdings},
};
