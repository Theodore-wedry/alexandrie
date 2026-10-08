import {read, type Conversation, type Message} from '../storage';
import {createStore, useStore} from './store';

/** Message d’erreur de stockage, affiché par l’interface. */
export const storageErrorStore=createStore('');

export const convStore=createStore<Conversation[]>(read<Conversation[]>('alex-conversations',[]),{
  key:'alex-conversations',
  delay:300,
  onError:()=>storageErrorStore.set('Stockage local plein : les dernières modifications ne seront pas conservées après fermeture. Supprime des conversations avec des images.'),
});
export const useConversations=()=>useStore(convStore);

export const updateConversation=(id:string,fn:(c:Conversation)=>Conversation)=>convStore.set(cs=>cs.map(c=>c.id===id?fn(c):c));
export const updateMessage=(convId:string,msgId:string,patch:Partial<Message>)=>updateConversation(convId,c=>({...c,messages:c.messages.map(m=>m.id===msgId?{...m,...patch}:m)}));

export const lastActivity=(c:Conversation)=>c.updated??c.created;

export type HistoryGroup={label:string,items:Conversation[]};

/** Épinglées, puis Aujourd’hui / Hier / 7 derniers jours / Plus ancien, selon la dernière activité. */
export function groupConversations(convs:Conversation[],now=new Date()):HistoryGroup[]{
  const today=new Date(now).setHours(0,0,0,0);
  const day=86400000;
  const sorted=[...convs].sort((a,b)=>lastActivity(b)-lastActivity(a));
  const groups:HistoryGroup[]=[
    {label:'Épinglées',items:sorted.filter(c=>c.pinned)},
    {label:'Aujourd’hui',items:[]},{label:'Hier',items:[]},{label:'7 derniers jours',items:[]},{label:'Plus ancien',items:[]},
  ];
  for(const c of sorted){
    if(c.pinned)continue;
    const t=lastActivity(c);
    groups[t>=today?1:t>=today-day?2:t>=today-6*day?3:4].items.push(c);
  }
  return groups.filter(g=>g.items.length);
}
