// All rich text is rendered from an explicit allowlist. No arbitrary HTML is inserted.
const allowed=new Set('P DIV SPAN BR STRONG B EM I U S STRIKE DEL H1 H2 H3 H4 H5 H6 OL UL LI BLOCKQUOTE PRE CODE A IMG SMALL'.split(' '));
const discard=new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH FORM INPUT BUTTON VIDEO AUDIO LINK META TEMPLATE'.split(' '));
const classes=/^ql-(?:font-(?:serif|monospace)|size-(?:small|large|huge)|align-(?:center|right|justify)|indent-[1-8])$/;
function https(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
export function sanitizePostHtml(html){
  const template=document.createElement('template');template.innerHTML=String(html||'');
  const fragment=document.createDocumentFragment();
  function walk(n,parent,depth=0){
    if(depth>50)return;
    if(n.nodeType===3){parent.append(document.createTextNode(n.nodeValue||''));return}
    if(n.nodeType!==1||discard.has(n.tagName))return;
    let target=parent;
    if(allowed.has(n.tagName)){
      if(n.tagName==='IMG'&&!https(n.getAttribute('src')))return;
      target=document.createElement(n.tagName.toLowerCase());
      for(const cls of n.classList)if(classes.test(cls))target.classList.add(cls);
      if(n.tagName==='A'){const url=https(n.getAttribute('href'));if(url){target.href=url;target.target='_blank';target.rel='noopener noreferrer'}}
      if(n.tagName==='IMG'){target.src=https(n.getAttribute('src'));target.alt=n.getAttribute('alt')||'';target.loading='lazy';target.referrerPolicy='no-referrer'}
      if(n.tagName==='OL'&&/^\d{1,5}$/.test(n.getAttribute('start')||''))target.start=Number(n.getAttribute('start'));
      for(const prop of ['color','backgroundColor']){const v=n.style[prop];if(/^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\)|[a-z]{3,24})$/i.test(v))target.style[prop]=v}
      if(['left','center','right','justify'].includes(n.style.textAlign))target.style.textAlign=n.style.textAlign;
      if(['serif','monospace','Georgia'].includes(n.style.fontFamily))target.style.fontFamily=n.style.fontFamily;
      if(/^(?:\d{1,2}(?:\.\d+)?(?:px|pt)|small|large|x-large)$/.test(n.style.fontSize))target.style.fontSize=n.style.fontSize;
      for(const prop of ['marginLeft','paddingLeft']){const v=n.style[prop];if(/^\d{1,2}(?:\.\d+)?(?:px|em)$/.test(v)&&parseFloat(v)<=72)target.style[prop]=v}
      parent.append(target);
    }
    for(const c of n.childNodes)walk(c,target,depth+1);
  }
  for(const child of template.content.childNodes)walk(child,fragment);
  return fragment;
}
function clean(html){const div=document.createElement('div');div.append(sanitizePostHtml(html));return div}
function loadQuill(){
  if(window.Quill)return Promise.resolve(window.Quill);
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/quill@2.0.3/dist/quill.js';
    script.onload=()=>window.Quill?resolve(window.Quill):reject(new Error('Visual editor library unavailable.'));
    script.onerror=()=>reject(new Error('Visual editor library unavailable.'));document.head.append(script);
  });
}
export function createVisualEditor({body,renderPostBody,preview,notice,getFormat,setFormat}){
  const $=id=>document.getElementById(id),shell=$('postVisualShell'),toolbar=$('postMarkdownToolbar'),select=$('postBodyFormat');
  let quill=null,syncing=false;
  function saveRich(){
    if(!quill||syncing||getFormat()!=='rich')return;
    body.value=clean(quill.getSemanticHTML()).innerHTML;preview();
  }
  function show(mode){
    const active=mode==='rich'&&!!quill;
    shell.hidden=!active;body.hidden=active;toolbar.hidden=active;
    if(active){syncing=true;try{const html=clean(body.value).innerHTML;quill.setContents(quill.clipboard.convert({html,text:''}),'silent')}finally{syncing=false}}
  }
  function switchTo(next){
    const prev=getFormat();if(next===prev)return;
    if(next==='rich'&&!quill){select.value=prev;notice('Visual editor is still loading. Discord Markdown is available.',true);return}
    if(prev==='rich'&&body.value.trim()){
      if(!confirm('Switch writing mode? Visual colors and fonts may be lost.')){select.value=prev;return}
      const original=clean(body.value);
      // Convert visible formatting using the same clipboard adapter as Discord.
      const text=next==='plain'?original.innerText||original.textContent:markdownFromHtml(original);
      body.value=text;
    }else if(next==='rich'&&body.value.trim()){
      if(prev==='markdown'&&/\|\||`|!\[/.test(body.value)&&!confirm('Advanced Discord spoilers, code and image markup may change in Visual mode. Continue?')){select.value=prev;return}
      body.value=prev==='markdown'?renderPostBody(body.value,'markdown').innerHTML:renderPostBody(body.value,'plain').innerHTML;
    }
    setFormat(next);show(next);preview();
  }
  function markdownFromHtml(root){
    function node(n){
      if(n.nodeType===3)return n.nodeValue;
      let value=Array.from(n.childNodes).map(node).join('');
      const t=n.tagName;
      if(t==='BR')return '\n';
      if(t==='STRONG'||t==='B')return '**'+value+'**';
      if(t==='EM'||t==='I')return '*'+value+'*';
      if(t==='U')return '__'+value+'__';
      if(t==='S'||t==='DEL'||t==='STRIKE')return '~~'+value+'~~';
      if(t==='A'&&https(n.getAttribute('href')))return '['+value+']('+https(n.getAttribute('href'))+')';
      if(t==='IMG')return '!['+(n.alt||'Image')+']('+n.src+')';
      if(t==='LI')return (n.parentElement?.tagName==='OL'?'1. ':'- ')+value.trim()+'\n';
      if(/^H[1-6]$/.test(t))return '#'.repeat(Math.min(3,Number(t[1])))+' '+value.trim()+'\n';
      if(t==='BLOCKQUOTE')return value.trim().split('\n').map(x=>'> '+x).join('\n')+'\n';
      if(['P','DIV','UL','OL','PRE'].includes(t))return value+'\n';
      return value;
    }
    return Array.from(root.childNodes).map(node).join('').trimEnd();
  }
  async function init(){
    try{
      const Quill=await loadQuill();
      quill=new Quill('#postVisualEditor',{theme:'snow',placeholder:'Write something for the Baddies…',modules:{toolbar:'#postVisualToolbar'},formats:['font','size','header','bold','italic','underline','strike','color','background','align','blockquote','list','indent','link','code','code-block','image']});
      quill.on('text-change',saveRich);
      quill.root.addEventListener('paste',event=>{
        const text=event.clipboardData?.getData('text/plain')||'';
        if(!/(?:\*\*[^*]+\*\*|\*[^*\n]+\*|__[^_]+__|~~[^~]+~~|^\s*(?:#{1,3} |[-*] |\d+\. |>{1,3} )|\[[^\]]+\]\(https:\/\/)/m.test(text))return;
        // If raw Discord syntax was copied, render it first; insert only sanitized formatting.
        event.preventDefault();event.stopImmediatePropagation();
        const rich=renderPostBody(text,'markdown'),html=clean(rich.innerHTML).innerHTML;
        const selection=quill.getSelection(true)||{index:quill.getLength()-1,length:0};
        const delta=quill.clipboard.convert({html,text});
        if(selection.length)quill.deleteText(selection.index,selection.length,'user');
        quill.updateContents(new (Quill.import('delta'))().retain(selection.index).concat(delta),'user');
        quill.setSelection(Math.min(quill.getLength()-1,selection.index+delta.length()),0,'silent');
      },true);
      quill.root.addEventListener('keydown',event=>{
        const mod=event.ctrlKey||event.metaKey;if(!mod)return;
        if(event.shiftKey&&event.key.toLowerCase()==='x'){event.preventDefault();quill.format('strike',!quill.getFormat().strike,'user')}
        if(event.key==='['||event.key===']'){event.preventDefault();const value=Math.max(0,Math.min(8,(Number(quill.getFormat().indent)||0)+(event.key===']'?1:-1)));quill.format('indent',value||false,'user')}
      });
      if(!body.value&&getFormat()==='markdown')setFormat('rich');
      show(getFormat());preview();
    }catch(error){console.warn(error);show(getFormat());notice('Visual editor unavailable. You can still write and paste in Discord Markdown.',true)}
  }
  return {get ready(){return !!quill},show,switchTo,init,insert(value){if(!quill)return;const range=quill.getSelection(true)||{index:quill.getLength()-1,length:0};quill.insertText(range.index,value,'user');quill.setSelection(range.index+value.length,0,'silent')},hasContent(){const node=clean(body.value);return !!node.textContent.trim()||!!node.querySelector('img')}};
}
