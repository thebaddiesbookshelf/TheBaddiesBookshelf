export function localDate(date=new Date()){
 return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function yearlyProgress(entries,sessions,year){
 const prefix=String(year)+'-';
 const completed=entries.filter(e=>e.reading_status==='finished'&&String(e.finished_at||'').startsWith(prefix));
 const valid=v=>Number.isInteger(Number(v))&&Number(v)>0?Number(v):0;
 return {books:completed.length,pages:completed.reduce((n,e)=>n+valid(e.total_pages),0),
  minutes:sessions.filter(s=>String(s.session_date||'').startsWith(prefix)).reduce((n,s)=>n+valid(s.minutes),0),
  missingPageCounts:completed.filter(e=>!valid(e.total_pages)).length,
  undatedFinished:entries.filter(e=>e.reading_status==='finished'&&!e.finished_at).length};
}
export function milestone(value,target){
 if(!target)return '';
 const pct=value/target*100;
 return pct>=100?'Goal achieved!':pct>=75?'75% milestone reached':pct>=50?'Halfway there!':pct>=25?'25% milestone reached':'';
}
export function positiveTarget(value,max){
 if(value===''||value==null)return null;
 const n=Number(value);
 if(!Number.isInteger(n)||n<1||n>max)throw new Error('Enter a whole number within the indicated limit.');
 return n;
}
