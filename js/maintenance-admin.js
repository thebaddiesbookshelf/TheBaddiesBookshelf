import {db,getAccess} from './auth.js';
import {MAINTENANCE_TABLE,FEATURES,DEFAULT_MESSAGE,statusLabel,describe} from './maintenance-model.js?v=20270101-retire';
let mounted=false;
export async function mountMaintenanceControl(){
  if(mounted)return;
  mounted=true;
  const $=id=>document.getElementById(id),form=$('maintenanceForm'),mode=$('maintenanceMode'),message=$('maintenanceMessage'),reopen=$('maintenanceReopen'),status=$('maintenanceAdminStatus'),featureFields=$('maintenanceFeatureFields');
  let saved=null,busy=false;
  function say(text,error=false){status.textContent=text;status.className=error?'error':'hq-small';}
  function checked(){return [...$('maintenanceFeatureList').querySelectorAll('input:checked')].map(i=>i.value);}
  for(const [key,feature] of Object.entries(FEATURES)){
    const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.value=key;label.append(check,document.createTextNode(feature.label));$('maintenanceFeatureList').append(label);
  }
  function sync(){
    featureFields.hidden=mode.value!=='limited';
    const preview=$('maintenancePreview');
    preview.hidden=mode.value==='live';
    if(!preview.hidden){
      const draft={mode:mode.value,message:message.value||DEFAULT_MESSAGE,blocked_features:checked(),expected_reopen_at:reopen.value?new Date(reopen.value).toISOString():null};
      preview.replaceChildren();
      const title=document.createElement('strong'),copy=document.createElement('p'),detail=document.createElement('small');
      title.textContent='✦ Bookshelf Maintenance';copy.textContent=draft.message;detail.textContent=describe(draft);preview.append(title,copy,detail);
    }
    for(const e of form.elements)e.disabled=busy;
    $('maintenanceSave').disabled=busy||!saved;
    $('maintenanceGoLive').disabled=busy||!saved||saved.mode==='live';
  }
  function localValue(value){
    const date=new Date(value);if(!value||!Number.isFinite(date.getTime()))return '';
    return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
  async function load(){
    busy=true;sync();say('Loading maintenance settings…');
    try{
      const access=await getAccess();if(!access.user||access.status!=='approved'||!access.admin)throw new Error('Approved admin required.');
      const {data,error}=await db.from(MAINTENANCE_TABLE).select('*').eq('id',1).single();
      if(error)throw error;saved=data;mode.value=data.mode;message.value=data.message;reopen.value=localValue(data.expected_reopen_at);
      for(const check of $('maintenanceFeatureList').querySelectorAll('input'))check.checked=(data.blocked_features||[]).includes(check.value);
      $('maintenanceAdminState').textContent='Current website status: '+statusLabel(data.mode);
      say('Ready. Changes only go live when you save.');
    }catch(error){saved=null;say('Could not load maintenance settings. '+error.message,true);}
    finally{busy=false;sync();}
  }
  async function publish(goLive=false){
    if(busy||!saved)return;
    let target=goLive?'live':mode.value,body=goLive?saved.message:message.value.trim(),features=goLive?saved.blocked_features:checked();
    if(!body)body=DEFAULT_MESSAGE;
    if(target==='limited'&&!features.length){say('Choose at least one feature to make unavailable.',true);return;}
    const when=goLive?null:(reopen.value?new Date(reopen.value).toISOString():null);
    if(target==='limited'&&!confirm('Publish limited access? Members will be sent to a maintenance notice when they next open the selected destinations. Admins can still enter.'))return;
    if(goLive&&!confirm('Return the website to normal access now?'))return;
    busy=true;sync();say('Saving website status…');
    try{
      const {error}=await db.rpc('tbb_admin_save_maintenance',{p_mode:target,p_message:body,p_expected_reopen_at:when,p_blocked_features:features});
      if(error)throw error;
      busy=false;await load();say('Saved. Website status: '+statusLabel(target)+'.');
    }catch(error){say(error.message||'Unable to publish maintenance settings.',true);}
    finally{busy=false;sync();}
  }
  form.addEventListener('input',sync);form.addEventListener('change',sync);form.addEventListener('submit',e=>{e.preventDefault();void publish()});
  $('maintenanceReload').onclick=()=>void load();$('maintenanceGoLive').onclick=()=>void publish(true);
  await load();
}
