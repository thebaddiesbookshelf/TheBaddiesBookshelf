import {safeUrl} from './baddie-post-render.js';
const wrap=(value,mark)=>{const clean=value.trim();if(!clean)return value;return (value.match(/^\s*/)?.[0]||'')+mark+clean+mark+(value.match(/\s*$/)?.[0]||'')};
function convertNode(n,depth=0){
  if(n.nodeType===3)return n.nodeValue||'';
  if(n.nodeType!==1&&n.nodeType!==11)return '';
  const tag=(n.tagName||'').toLowerCase();
  if(['script','style','iframe','object','video','audio'].includes(tag))return '';
  if(tag==='br')return '\n';
  if(tag==='img')return n.getAttribute('alt')||'';
  if(tag==='ul'||tag==='ol'){
    const children=Array.from(n.children).filter(c=>c.tagName==='LI');
    return '\n'+children.map((li,i)=>{
      const content=Array.from(li.childNodes).filter(c=>!['UL','OL'].includes(c.tagName)).map(c=>convertNode(c,depth+1)).join('').trim();
      const nested=Array.from(li.children).filter(c=>['UL','OL'].includes(c.tagName)).map(c=>convertNode(c,depth+1)).join('').trimEnd();
      return '  '.repeat(depth)+(tag==='ol'?String((Number(n.getAttribute('start'))||1)+i)+'. ':'- ')+content+nested;
    }).join('\n')+'\n';
  }
  let t=Array.from(n.childNodes).map(c=>convertNode(c,depth)).join('');
  const style=n.style||{};
  const bold=['b','strong'].includes(tag)||style.fontWeight==='bold'||Number(style.fontWeight)>=600;
  const italic=['i','em'].includes(tag)||/italic|oblique/.test(style.fontStyle||'');
  const underline=tag==='u'||(style.textDecorationLine||style.textDecoration||'').includes('underline');
  const strike=['s','strike','del'].includes(tag)||(style.textDecorationLine||style.textDecoration||'').includes('line-through');
  if(bold&&italic)t=wrap(t,'***');else if(bold)t=wrap(t,'**');else if(italic)t=wrap(t,'*');
  if(underline)t=wrap(t,'__');if(strike)t=wrap(t,'~~');
  if(tag==='a'){const url=safeUrl(n.getAttribute('href'));if(url)t='['+t.trim()+']('+url+')'}
  if(tag==='code')t=wrap(t,String.fromCharCode(96));
  if(/^h[1-6]$/.test(tag))return '\n'+'#'.repeat(Math.min(3,Number(tag[1])))+' '+t.trim()+'\n';
  if(tag==='blockquote')return '\n'+t.trim().split('\n').map(x=>'> '+x).join('\n')+'\n';
  if(tag==='pre')return '\n~~~\n'+n.textContent.trimEnd()+'\n~~~\n';
  if(['p','div','section','article','li'].includes(tag)){const spaces=Math.min(10,Math.max(0,Math.round((parseFloat(style.marginLeft)||parseFloat(style.paddingLeft)||0)/16)*2));return (spaces?' '.repeat(spaces):'')+t+'\n';}
  return t;
}
export function clipboardMarkdown(html){
  const template=document.createElement('template');template.innerHTML=html;
  const formatted=template.content.querySelector('b,strong,i,em,u,s,strike,del,a,ul,ol,blockquote,h1,h2,h3,h4,h5,h6,pre,code,[style*="font-weight"],[style*="font-style"],[style*="text-decoration"],[style*="margin-left"],[style*="padding-left"]');
  if(!formatted)return null;
  return convertNode(template.content).replace(/\r/g,'').replace(/\n{3,}/g,'\n\n').trim();
}
export function wirePostClipboard({body,markMarkdown,preview,notice}){
  function change(value,start,end,selectionStart,selectionEnd){
    if(value.length+body.value.length-(end-start)>body.maxLength){notice('This edit exceeds the 10,000 character limit.',true);return false}
    body.setRangeText(value,start,end,'end');body.focus();
    if(selectionStart!==undefined)body.setSelectionRange(selectionStart,selectionEnd);
    markMarkdown();preview();return true;
  }
  function wrapSelection(mark){
    const a=body.selectionStart,b=body.selectionEnd,val=body.value.slice(a,b);
    if(val.startsWith(mark)&&val.endsWith(mark)&&val.length>=2*mark.length){const inner=val.slice(mark.length,-mark.length);change(inner,a,b,a,a+inner.length);return}
    if(a>=mark.length&&body.value.slice(a-mark.length,a)===mark&&body.value.slice(b,b+mark.length)===mark){change(val,a-mark.length,b+mark.length,a-mark.length,b-mark.length);return}
    change(mark+val+mark,a,b,a+mark.length,b+mark.length);
  }
  function indent(outdent=false){
    const a=body.selectionStart,b=body.selectionEnd,lineStart=a===0?0:body.value.lastIndexOf('\n',a-1)+1;
    let lineEnd=body.value.indexOf('\n',b);if(lineEnd<0)lineEnd=body.value.length;
    const lines=body.value.slice(lineStart,lineEnd).split('\n');
    const next=lines.map(l=>outdent?l.replace(/^(?: {1,2}|\t)/,''):'  '+l).join('\n');
    change(next,lineStart,lineEnd,lineStart,lineStart+next.length);
  }
  body.addEventListener('paste',event=>{
    const html=event.clipboardData?.getData('text/html');
    if(!html)return;const result=clipboardMarkdown(html);
    if(!result)return;event.preventDefault();change(result,body.selectionStart,body.selectionEnd);
  });
  body.addEventListener('keydown',event=>{
    const mod=event.ctrlKey||event.metaKey,key=event.key.toLowerCase();
    const markers={b:'**',i:'*',u:'__'};
    if(mod&&!event.altKey&&!event.shiftKey&&markers[key]){event.preventDefault();wrapSelection(markers[key]);return}
    if(mod&&event.shiftKey&&key==='x'){event.preventDefault();wrapSelection('~~');return}
    if(mod&&(key===']'||key==='[')){event.preventDefault();indent(key==='[');return}
    if(key==='tab'&&!mod&&!event.altKey){
      const start=body.selectionStart===0?0:body.value.lastIndexOf('\n',body.selectionStart-1)+1;
      const isList=/^\s*(?:[-*]|\d+\.)\s/.test(body.value.slice(start));
      if(isList||body.selectionStart!==body.selectionEnd){event.preventDefault();indent(event.shiftKey)}
    }
  });
  document.getElementById('postIndent')?.addEventListener('click',()=>indent(false));
  document.getElementById('postOutdent')?.addEventListener('click',()=>indent(true));
}
