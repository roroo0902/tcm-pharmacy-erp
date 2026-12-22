import {checksFor,checkType} from './inventory-checks.mjs';

const canonical=s=>s.trim().normalize('NFKC').toUpperCase();

export function correctionPlan(row,all,values){
 const {name,gid,row:number,drug,code,stockRaw}=row;
 const changes=[],errors={};
 for(const key of checksFor(row)){
  const text=(values[key]??'').trim();
  if(!text)continue;
  if(checkType(key).column==='B'){
   const hit=all.find(other=>other.gid===gid&&other.row!==number&&canonical(other.code)===canonical(text));
   if(!/^[a-z0-9][a-z0-9._/-]{0,59}$/i.test(text))errors[key]='請輸入英文字母或數字開頭的藥品編號。';
   else if(canonical(code)===canonical(text))errors[key]='請輸入與原本不同的編號。';
   else if(hit)errors[key]='編號已由「'+hit.drug+'」使用（B'+hit.row+'），請再核對。';
   else changes.push({key,value:text});
  }else if(!/^\d+$/.test(text)||Number(text)>1000000)errors[key]='請填 0 至 1000000 的整數瓶數。';
  else changes.push({key,value:Number(text)});
 }
 return {canSubmit:changes.length>0&&!Object.keys(errors).length,errors,input:{name,gid,row:number,drug,code,stockRaw,changes}};
}

export function matchesCorrection(input,row){
 if(!row||!['gid','name','row','drug'].every(k=>input[k]===row[k]))return false;
 const code=input.changes.find(x=>checkType(x.key).column==='B');
 const qty=input.changes.find(x=>checkType(x.key).column==='G');
 const problems=checksFor(row);
 if(row.code!==(code?.value??input.code))return false;
 if(code&&problems.some(k=>checkType(k).column==='B'))return false;
 if(!qty)return row.stockRaw===input.stockRaw;
 return row.stockRaw!==''&&row.bottles===qty.value&&Number(row.stockRaw)===qty.value&&
   !problems.some(k=>checkType(k).column==='G');
}

export function remainingChecks(all){
 return all.filter(r=>checksFor(r).length).length;
}

export function nextCheck(before,after,id){
 const available=new Set(after.filter(r=>checksFor(r).length).map(r=>r.id));
 if(available.has(id))return id;
 const pos=before.findIndex(r=>r.id===id);
 return [...before.slice(pos+1),...before.slice(0,pos+1)].find(r=>available.has(r.id))?.id;
}

// Only carry a draft across the single code change just confirmed by the sheet.
export function moveDraft(previous,next,old,fresh,key,maps){
 const from=key(old),to=key(fresh);
 if(from===to||!maps.some(m=>m.has(from)))return;
 if(previous.filter(r=>key(r)===from).length!==1||next.filter(r=>key(r)===to).length>1||maps.some(m=>m.has(to)))
  throw Error('多筆資料使用相同識別，請先核對已填的數量和單價。');
 if(old.name!==fresh.name||old.drug!==fresh.drug||old.gid!==fresh.gid||old.row!==fresh.row||
    !next.some(r=>r.row===fresh.row&&r.gid===fresh.gid&&key(r)===to))
  throw Error('原表位置已變動，請先核對數量和單價。');
 for(const m of maps)if(m.has(from)){m.set(to,m.get(from));m.delete(from)}
}
