import {sanitizePostHtml} from './post-visual-editor.js';
const zone='America/Chicago';
const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function centralInput(value){
  if(!value)return '';
  const parts=Object.fromEntries(fmt.formatToParts(new Date(value)).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute;
}
export function centralChoices(value){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return [];
  return ['-05:00','-06:00'].map(z=>new Date(value+z)).filter(d=>Number.isFinite(d.getTime())&&centralInput(d)===value).map(d=>d.toISOString()).sort();
}
export function centralTime(value){return value?new Date(value).toLocaleString('en-US',{timeZone:zone,dateStyle:'medium',timeStyle:'short'})+' CT':'—'}
export function safeUrl(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}
}
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
function addLink(parent,text,url){
  const safe=safeUrl(url);if(!safe){parent.append(document.createTextNode(text));return}
  const a=el('a',text);a.href=safe;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
}
function inline(parent,text,depth=0){
  if(depth>4){parent.append(document.createTextNode(text));return}
  // Supported Markdown/Discord markers. Never interpret raw HTML or unsafe URLs.
  const rx=/!\[([^\]\n]*)\]\((https:\/\/[^\s)]+)\)|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|(\*\*\*|\*\*|__|~~|\|\||\*|_|`)([^\n]+?)\5|(https:\/\/[^\s<>]+)/g;
  let pos=0;
  for(const m of text.matchAll(rx)){
    parent.append(document.createTextNode(text.slice(pos,m.index)));
    if(m[1]!==undefined){
      const url=safeUrl(m[2]);if(url){const img=el('img');img.src=url;img.alt=m[1];img.loading='lazy';img.referrerPolicy='no-referrer';parent.append(img)}else parent.append(document.createTextNode(m[0]));
    }else if(m[3]!==undefined)addLink(parent,m[3],m[4]);
    else if(m[5]){
      if(m[5]==='***'){const strong=el('strong'),em=el('em');inline(em,m[6],depth+1);strong.append(em);parent.append(strong)}
      else if(m[5]==='||'){const button=el('button','Reveal spoiler');button.type='button';button.className='tbb-post-spoiler';button.onclick=()=>{button.replaceWith(el('span',m[6]))};parent.append(button)}
      else if(m[5]===String.fromCharCode(96))parent.append(el('code',m[6]));
      else{const child=el({'**':'strong','__':'u','~~':'s','*':'em','_':'em'}[m[5]]);inline(child,m[6],depth+1);parent.append(child)}
    }else if(m[7]){
      const clean=m[7].replace(/[.,!?;:)\]]+$/,'');addLink(parent,clean,clean);parent.append(document.createTextNode(m[7].slice(clean.length)));
    }
    pos=m.index+m[0].length;
  }
  parent.append(document.createTextNode(text.slice(pos)));
}
export function renderPostBody(body,format='plain'){
  const box=el('div');box.className='tbb-post-rich';
  const source=String(body||'');
  if(format==='rich'){box.append(sanitizePostHtml(source));return box}
  if(format!=='markdown'){
    const p=el('p');p.className='tbb-post-plain';
    const match=source.match(/\n\nDiscord: (https:\/\/discord\.com\/channels\/1353176666171641917\/1452474198474625055\/[0-9]{17,20})$/);
    p.textContent=match?source.slice(0,match.index):source;box.append(p);
    if(match)addLink(box,'View original Discord announcement ↗',match[1]);return box;
  }
  const lists=[];let fence=null,codeLines=[],multiQuote=false;
  const closeCode=()=>{const pre=el('pre');pre.append(el('code',codeLines.join('\n')));box.append(pre);codeLines=[];fence=null};
  for(const raw of source.replace(/\r\n/g,'\n').split('\n')){
    const line=raw.replace(/\t/g,'  ');
    if(/^\s*(?:```|~~~)/.test(line)){lists.length=0;if(fence)closeCode();else fence=true;continue}
    if(fence){codeLines.push(line);continue}
    if(!line.trim()&&!multiQuote){lists.length=0;box.append(el('div'));box.lastChild.className='tbb-post-gap';continue}
    if(line.startsWith('>>> '))multiQuote=true;
    const listMatch=line.match(/^(\s*)([-*]|\d+\.)\s+(.+)$/);
    if(listMatch&&!multiQuote){
      let level=Math.min(5,Math.floor(listMatch[1].length/2));
      level=Math.min(level,lists.length);
      const tag=/^\d/.test(listMatch[2])?'OL':'UL';
      while(lists.length>level+1)lists.pop();
      if(lists[level]?.tagName!==tag){lists.length=level;const l=el(tag.toLowerCase());const host=level>0?lists[level-1].lastChild:box;(host||box).append(l);lists.push(l)}
      const item=el('li');inline(item,listMatch[3]);lists[level].append(item);continue;
    }
    lists.length=0;
    const h=line.match(/^(#{1,3})\s+(.+)$/),q=line.match(/^>{1,3}\s?(.*)$/),small=line.match(/^-#\s+(.+)$/);
    const node=el(h?'h'+Math.min(5,h[1].length+2):q||multiQuote?'blockquote':small?'small':'p');
    if(!q&&!h&&!multiQuote){const leading=line.match(/^ +/);if(leading)node.style.marginInlineStart=Math.min(5,Math.floor(leading[0].length/2))+'em'}
    inline(node,h?h[2]:q?q[1]:small?small[1]:line.trimStart());box.append(node);
  }
  if(fence)closeCode();
  return box;
}
export async function appendPostImage(parent,item,db){
  let url=safeUrl(item.image_url);
  if(item.image_path){
    const {data,error}=await db.storage.from('tbb-post-artwork').createSignedUrl(item.image_path,3600);
    if(!error)url=safeUrl(data?.signedUrl);
  }
  if(!url){if(item.image_path)parent.append(el('p','Announcement image temporarily unavailable.'));return}
  const img=el('img');img.className='tbb-post-image';img.src=url;img.alt='Announcement artwork';img.loading='lazy';img.referrerPolicy='no-referrer';parent.append(img);
}
