import {orderLabel} from '../src/order-label.mjs';

export const shortageLabels={
 pending:'待確認缺藥',confirmed:'已確認缺藥',sufficient:'開封中足夠',closed:'已結案',
 cancelled:'取消補貨',deferred:'暫不補貨',unknown:'待回覆',available:'可供貨',unavailable:'廠商缺貨'
};

export function shortageHistoryItem(event){
 const time=orderLabel(event.time).slice('訂貨登入-'.length);
 let request=event.request;
 if(typeof request==='string'){
  try{request=JSON.parse(request);}catch{request=null;}
 }
 const kind=event.kind||request?.kind,value=request?.value;
 let action='更新追蹤';
 if(kind==='allocation')action='關聯交易';
 else if(kind==='substitution')action='更新替代候選';
 else if(kind==='record'&&Object.hasOwn(shortageLabels,value?.status)){
  action=(value.revision===0?'登記缺藥 · ':'')+shortageLabels[value.status];
 }
 return {time,actor:event.actor||'未記錄經手人',action,note:typeof value?.note==='string'?value.note:''};
}
