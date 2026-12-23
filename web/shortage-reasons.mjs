const reasons={
 closed:{title:'結案原因',choices:['已到貨補足','已調貨補足','現有庫存足夠','已無需求','其他廠商已供貨']},
 cancelled:{title:'取消補貨原因',choices:['重複登記','登記有誤','已無需求','現有庫存足夠','已向他廠訂貨']},
 deferred:{title:'暫不補貨原因',choices:['開封量足夠','廠商缺貨','已訂待到貨','下次一併訂貨','用量少，先觀察']}
};

// The sheet and history already store a single plain-text note. Only interpret
// a whole first line that matches a preset for this status.
export function readTrackingNote(status,note){
 const group=reasons[status];
 if(!group||!note)return {reason:'',detail:note};
 const [first,...rest]=note.split(/\r?\n/);
 return group.choices.includes(first)?{reason:first,detail:rest.join('\n')}:{reason:'other',detail:note};
}

export function trackingNote(status,reason,detail){
 const group=reasons[status];
 if(!group||reason==='other')return detail;
 if(!group.choices.includes(reason))return '';
 return detail.trim()?reason+'\n'+detail:reason;
}

export function bindTrackingReasons(form){
 const {status,note}=form.elements;
 const box=form.querySelector('.sh-reasons'),caption=form.querySelector('[data-note-caption]');
 const initial=readTrackingNote(status.value,note.value);
 note.value=initial.detail;
 const selections=new Map([[status.value,initial.reason]]);
 let current;
 function refresh(){
  const group=reasons[status.value];
  if(current!==status.value){
   if(current)selections.set(current,box.querySelector('input:checked')?.value);
   current=status.value;
   box.hidden=!group;
   box.innerHTML=group?'<legend>'+group.title+' <small>必選一項</small></legend><div>'+
    [...group.choices,'other'].map(value=>'<label><input type="radio" name="reason" required value="'+value+'"'+
     (selections.get(current)===value?' checked':'')+'><span>'+(value==='other'?'其他（自填）':value)+'</span></label>').join('')+'</div>':'';
  }
  const selected=box.querySelector('input:checked');
  if(group)box.querySelector('input').setCustomValidity(selected?'':'請選擇'+group.title);
  note.required=selected?.value==='other';
  note.setCustomValidity(note.required&&!note.value.trim()?'請填寫其他原因':'');
  caption.textContent=note.required?'其他原因（必填）':group?'補充備註（選填）':'備註（選填）';
 }
 form.addEventListener('change',refresh);
 form.addEventListener('input',refresh);
 refresh();
}
