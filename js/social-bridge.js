// Classic script runs before feature modules. Embedded views retain original access checks.
(function(){
 const params=new URLSearchParams(location.search);
 const routeModule=new URL('social-routes.js',document.currentScript.src).href;
 let embedded=false;
 try{embedded=parent!==window&&parent.location.origin===location.origin&&/\/(my-storyline|inner-circle)\.html$/.test(parent.location.pathname)&&params.get('tbbSocial')==='1';}catch{}
 if(embedded){
  document.documentElement.setAttribute('data-tbb-social-frame','');
  document.documentElement.dataset.socialFeature=location.pathname.split('/').pop().replace('.html','');
  document.documentElement.dataset.socialView=params.get('view')||'';
  // Route ordinary links out to the parent; keep local interactive hashes and new-window links.
  document.addEventListener('click',async event=>{
   const a=event.target.closest('a[href]');if(!a||event.defaultPrevented||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||a.target==='_blank'||a.hasAttribute('download'))return;
   const href=a.getAttribute('href');if(!href||href.startsWith('#'))return;
   const url=new URL(href,location.href);if(url.origin!==location.origin||!['http:','https:'].includes(url.protocol))return;
   event.preventDefault();
   try{const {legacyDestination}=await import(routeModule);parent.postMessage({type:'tbb-social-navigate',href:legacyDestination(url.href,location.href)||url.href},location.origin);}catch{location.assign(url.href);}
  });
  window.addEventListener('focus',()=>parent.postMessage({type:'tbb-social-refresh-badges'},location.origin));
 }else if(window===parent&&!params.has('standalone')&&!document.documentElement.hasAttribute('data-native-storyline')&&!location.pathname.endsWith('/baddie-directory.html')){
  // The standalone directory stays a valid independent page; other legacy
  // entry points resolve to the appropriate workspace tab.
  import(routeModule).then(({legacyDestination})=>{
   const dest=legacyDestination(location.href,location.href);if(dest)location.replace(dest);
  }).catch(()=>{});
 }
})();
