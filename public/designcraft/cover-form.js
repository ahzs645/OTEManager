'use strict';
let coverFeatured=['demo-1','demo-2','demo-3'];
const coverWorkspace=document.documentElement.dataset.workspace==='true'&&new URLSearchParams(location.search).get('panel')==='cover';
const coverControlIds=['release-date','volume','issue-number','cover-line','cover-caption','cover-teasers','focus-x','focus-y'];
const coverTypes={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/tiff':'tif'};
const maxCoverBytes=16*1024*1024;
let heroName='',heroSource='';
const studioCover=()=>coverWorkspace||!!window.oteIssueStudio?.config?.();
const linkedCover=()=>coverWorkspace||issue.layoutPlan?.cover?.frontCover===true;
function coverSettings(){
 const date=$('release-date').value,volume=$('volume').value===''?null:Number($('volume').value),number=$('issue-number').value===''?null:Number($('issue-number').value);
 const allowBlank=studioCover()||issue.sourceIssue||issue.sourceIssueReference;
 if((date||!allowBlank)&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(new Date(date+'T12:00:00Z').getTime())||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date))throw Error('Choose a valid release date.');
 if((volume!==null||!allowBlank)&&(!Number.isInteger(volume)||volume<1)||(number!==null||!allowBlank)&&(!Number.isInteger(number)||number<1))throw Error('Volume and issue must be positive whole numbers.');
 return {
  ...(date?{date}:{}),...(studioCover()&&date&&date!==issue.issue?.date?{dateOverride:date}:{}),
  ...(volume!==null?{volume}:{}),...(number!==null?{number}:{}),
  fit:issue.layoutPlan?.cover?.fit||'cover',line:$('cover-line').value,
  ...(!linkedCover()?{caption:$('cover-caption').value,teasers:coverTeasers()}:{}),
  ...(heroPath?{photoPath:heroPath,photoMimeType:heroMime,photoName:heroName,photoSource:heroSource}:{}),
  focus:{x:Number($('focus-x').value)/100,y:Number($('focus-y').value)/100},
  articleIds:coverFeatured.filter(Boolean),fitTitles:$('cover-fit-titles').checked,
 };
}
// Original-design covers print short teasers; one line per featured article, blank for the headline.
function coverTeasers(){const lines=$('cover-teasers').value.split('\n'),ids=coverFeatured.filter(Boolean),out={};ids.forEach((id,i)=>{const v=(lines[i]||'').trim();if(v)out[id]=v.slice(0,200);});return out;}
// Field formats of the original designs ({WEEKDAY}, {MONTH} {D}, {YYYY}…), as compiler/cover-fields.js resolves them.
function designField(format,c){
 const values={volume:c.volume,number:c.number,line:c.line};
 if(c.date){
  const d=new Date(c.date+'T12:00:00Z'),day=d.getUTCDate();
  const th=day%100>=11&&day%100<=13?'th':{1:'st',2:'nd',3:'rd'}[day%10]||'th';
  const weekday=d.toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'});
  const month=d.toLocaleDateString('en-US',{month:'long',timeZone:'UTC'});
  Object.assign(values,{Weekday:weekday,WEEKDAY:weekday.toUpperCase(),Month:month,MONTH:month.toUpperCase(),
   D:String(day),DD:String(day).padStart(2,'0'),Dth:day+th,YYYY:String(d.getUTCFullYear())});
 }
 return String(format||'').replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');
}
function coverReference(aid){return plannedPages.filter(p=>p.template.kind!=='cover'&&p.articleIds.includes(aid));}
function validateFeatured(ids){
 if(new Set(ids).size!==ids.length)throw Error('Choose distinct featured articles.');
 for(const aid of ids)if(!coverReference(aid).length||(coverReference(aid).length>1&&JSON.stringify(coverReference(aid).map(p=>p.id))!==JSON.stringify(issue.layoutPlan?.articleFlows?.[aid]?.pageIds)))throw Error('Place each featured article on an interior page or a declared continuation chain before exporting.');
}
function renderCoverReferences(){
 for(const name of ['cover-caption','cover-teasers'])$(name).closest('label').hidden=linkedCover();
 const ids=coverFeatured.filter(Boolean);$('cover-reference-status').textContent=ids.length?ids.map(id=>{
  const a=issue.articles.find(a=>a.id===id),pages=coverReference(id);
  return (a?.title||'Unknown article')+' → '+(pages.length?'page '+pages[0].pageNumber:'Waiting for an interior page');
 }).join(' · '):'Choose up to three featured articles in a cover recipe. Their page numbers update when issue pages move.';
 if(coverWorkspace&&$('cover-checklist'))renderCoverChecklist();
}
function applyCover(template,ids){
 const t=copy(template),c=coverSettings(),d=new Date(c.date+'T12:00:00Z');
 if(t.sourceCover){
  const photo=t.slots.find(slot=>slot.id==='cover-photo');
  if(photo&&c.photoPath){
   if(c.photoPath!==photo.asset){photo.asset=c.photoPath;photo.assetRoot='issue';delete photo.pdfPage;if(heroMime.startsWith('image/'))delete photo.previewAsset;}
   photo.fit=c.fit;photo.focus=c.focus;if(issue.layoutPlan?.cover?.zoom>1)photo.zoom=issue.layoutPlan.cover.zoom;else delete photo.zoom;
  }
  return t;
 }
 if(t.design){
  const design=library.designs?.[t.design],numbering=design?.numbering;
  const coverDesign=t.art==='cover'?design:null,rules=coverDesign?.coverFeatureRules;
  for(const s of t.slots){const aid=ids[s.articleIndex],a=issue.articles.find(a=>a.id===aid),pages=coverReference(aid);
   if(coverDesign?.coverDateStyle&&(s.id==='cover-date'||s.id==='cover-year')){
    s.style={...s.style,...coverDesign.coverDateStyle};
    delete s.style.portable;
   }
   const i=s.articleIndex;
   if(rules&&(s.cardPart==='number'||s.field==='featureTitle')&&Number.isInteger(i)&&i>=0&&i<rules.length-1){
    s.rect=[s.rect[0],rules[i]+3,s.rect[2],rules[i+1]-3];s.verticalJustification='center';
   }
   if(s.id==='cover-photo'){s.asset=c.photoPath;delete s.articleIndex;s.fit=c.fit;s.focus=c.focus;if(issue.layoutPlan?.cover?.zoom>1)s.zoom=issue.layoutPlan.cover.zoom;else delete s.zoom;}
   else if(s.cardPart==='number')s.text=a?(pages.length?(numbering==='arabic'?String(pages[0].pageNumber):String(pages[0].pageNumber).padStart(2,'0')):'—'):'';
   else if(s.field==='featureTitle')s.text=a?c.teasers?.[aid]||a.title:'';
   else if(s.field==='coverLine')s.text=c.line;
   else if(s.field&&s.format)s.text=designField(s.format,c);
  }
  return t;
 }
 for(const s of t.slots){
  if(s.id==='cover-date')s.text=c.date?d.toLocaleDateString('en-US',{month:'long',day:'numeric',timeZone:'UTC'}).toUpperCase():'';
  if(s.id==='cover-year')s.text=c.date?String(d.getUTCFullYear()):'';
  if(s.id==='cover-issue')s.text='VOLUME '+c.volume+' · ISSUE '+c.number+(t.family==='framed'&&c.date?' · '+d.getUTCFullYear():'');
  if(s.id==='cover-line')s.text=c.line;
  if(s.id==='cover-photo'){s.asset=c.photoPath;delete s.articleIndex;s.fit=c.fit;s.focus=c.focus;if(issue.layoutPlan?.cover?.zoom>1)s.zoom=issue.layoutPlan.cover.zoom;else delete s.zoom;}
  if(s.id.startsWith('cover-card-')){const aid=ids[s.articleIndex],a=issue.articles.find(a=>a.id===aid),pages=coverReference(aid);s.text=a?(pages.length?String(pages[0].pageNumber).padStart(2,'0'):'Not placed')+' · '+a.title:'';delete s.fields;}
 }
 t.slots=t.slots.filter(s=>s.id!=='cover-caption');
 if(c.caption){
  const framed=t.family==='framed';
  if(framed)for(const s of t.slots)if(s.id.startsWith('cover-card-'))s.rect[1]=Math.max(s.rect[1],616);
  t.slots.push({id:'cover-caption',role:'caption',rect:framed?[42,597,714,612]:[60,518,696,540],text:c.caption,fontSize:8});
 }
 return t;
}
function syncFeaturedCover(){for(const p of plannedPages)if(p.template.kind==='cover')p.articleIds=coverFeatured.filter(Boolean);}
function issueWithCover(){
 const data=copy(issue),c=coverSettings();
 if(!studioCover())data.issue={...data.issue,...(c.date?{date:c.date,year:Number(c.date.slice(0,4))}:{}),...(c.volume!==undefined?{volume:c.volume}:{}),...(c.number!==undefined?{number:c.number}:{})};
 data.layoutPlan||={};
 const cover={...data.layoutPlan.cover};
 for(const key of ['date','dateOverride','photoPath','photoMimeType','photoName','photoSource'])delete cover[key];
 if(linkedCover())for(const key of ['caption','credit','teasers'])delete cover[key];
 data.layoutPlan.cover={...cover,...c,...(coverWorkspace?{frontCover:true}:{})};
 return data;
}
function restoreCover(v,data){
 const c=v.layoutPlan?.cover||{},info=v.issue||{};
 const studio=coverWorkspace||c.frontCover===true,explicit=studio||v.sourceIssue||v.sourceIssueReference;
 $('release-date').value=c.dateOverride??(studio?info.date:(c.date||info.date))??(explicit?'':'2025-09-12');
 $('volume').value=(studio?info.volume:c.volume??info.volume)??(explicit?'':1);
 $('issue-number').value=(studio?info.number:c.number??info.number)??(explicit?'':1);
 $('cover-line').value=c.line??'';$('cover-caption').value=c.caption??'';
 $('cover-fit-titles').checked=c.fitTitles!==false;$('focus-x').value=(c.focus?.x??.5)*100;$('focus-y').value=(c.focus?.y??.5)*100;
 coverFeatured=[...(c.articleIds||plannedPages.find(p=>p.template.kind==='cover')?.articleIds||(coverWorkspace?[]:v.articles.slice(0,3).map(a=>a.id)))];
 $('cover-teasers').value=coverFeatured.map(id=>c.teasers?.[id]||'').join('\n').replace(/\n+$/,'');
 heroPath=c.photoPath||(explicit?'':'assets/source-cover-photo.jpeg');
 heroMime=c.photoMimeType||(/\.png$/i.test(heroPath)?'image/png':/\.pdf$/i.test(heroPath)?'application/pdf':'image/jpeg');
 heroName=c.photoName||'';heroSource=c.photoSource||'';
 if(heroUrl)URL.revokeObjectURL(heroUrl);heroBytes=null;heroUrl=null;
 if(data){heroBytes=data;heroUrl=URL.createObjectURL(new Blob([data],{type:heroMime}));}
 if(coverWorkspace)renderCoverGallery();
}
function setCoverPhoto(data,mime,name,source=''){
 if(data&&!coverTypes[mime])throw Error('Use a JPEG, PNG, WebP or TIFF cover photo.');
 if(data&&(!data.length||(studioCover()&&data.length>maxCoverBytes)))throw Error('Choose a nonempty photo up to 16 MB.');
 if(heroUrl){imageSizes.delete(heroUrl);URL.revokeObjectURL(heroUrl);}
 heroUrl=data?URL.createObjectURL(new Blob([data],{type:mime})):null;
 heroBytes=data;heroMime=mime;heroPath=data?'assets/cover-photo.'+coverTypes[mime]:'';
 heroName=name;heroSource=source;
 const cover=issue.layoutPlan?.cover;
 if(cover){
  for(const key of ['pdfPage','photoPreviewPath','zoom'])delete cover[key];
 }
 $('focus-x').value=50;$('focus-y').value=50;
 $('cover-gallery').value=source;
 $('cover-photo-status').textContent='';
}
async function uploadCoverPhoto(){
 const input=$('cover-photo'),file=input.files[0];
 if(!file)return;
 input.disabled=true;
 try{
  if(studioCover()&&file.size>maxCoverBytes)throw Error('Choose a photo up to 16 MB.');
  setCoverPhoto(new Uint8Array(await file.arrayBuffer()),file.type,file.name);
  renderPage();
 }catch(error){$('cover-photo-status').textContent=error.message;}
 finally{input.value='';input.disabled=false;}
}
function coverPhotos(){
 return issue.articles.flatMap(a=>a.photos.filter(p=>coverTypes[p.mimeType]).map(p=>({
  ...p,name:a.title+' · Photo '+(p.photoNumber??a.photos.indexOf(p)+1),
 })));
}
function renderCoverGallery(){
 const gallery=$('cover-gallery'),photos=coverPhotos();
 gallery.replaceChildren(new Option(photos.length?'Choose an issue photo…':'No issue photos available',''),
  ...photos.map(p=>new Option(p.name,p.path)));
 gallery.disabled=!photos.length;gallery.value=heroSource;
 gallery.onchange=()=>{
  const photo=coverPhotos().find(p=>p.path===gallery.value);
  if(!photo)return;
  try{
   const data=bytes.get(photo.path);
   if(!data)throw Error('This photo file is unavailable. Upload the original to use it on the cover.');
   setCoverPhoto(data,photo.mimeType,photo.name,photo.path);
   renderPage();
  }catch(error){gallery.value=heroSource;$('cover-photo-status').textContent=error.message;}
 };
}
function coverProofNeeds(){
 const ids=coverFeatured.filter(Boolean),needs=[];
 if(!$('release-date').value||!$('release-date').validity.valid)needs.push('Choose a cover date.');
 if(!heroPath)needs.push('Select or upload a cover photo.');
 if(ids.length!==new Set(ids).size)needs.push('Choose each featured article once.');
 return needs;
}
function renderCoverChecklist(){
 const needs=coverProofNeeds(),ids=coverFeatured.filter(Boolean);
 const notes=[...needs];
 if(!ids.length)notes.push(issue.articles.length?'Choose featured articles to show on the cover.':'Add articles to this issue to feature them on the cover.');
 for(const id of new Set(ids))if(!coverReference(id).length)notes.push('Place “'+(issue.articles.find(a=>a.id===id)?.title||'Featured article')+'” on an interior page to fill in its page number.');
 if(issue.coverMediaMissing)notes.push(issue.coverMediaMissing+' issue photo or graphic file(s) are unavailable.');
 const saveProblem=window.oteIssueStudio?.coverSaveProblem();
 if(saveProblem)notes.push(saveProblem);
 $('cover-checklist').replaceChildren(...notes.map(note=>{
  const item=document.createElement('li');item.textContent=note;return item;
 }));
 $('cover-readiness').textContent=needs.length?'Needed for a proof':'Ready for a cover proof';
 $('cover-photo-tools').hidden=!heroPath;
 $('cover-photo-name').textContent=heroName||'Saved cover photo';
 $('cover-reset-date').hidden=!issue.issue?.date||issue.issue.date===$('release-date').value;
 $('cover-line').closest('label').hidden=!selected?.slots.some(s=>s.id==='cover-line');
 window.dispatchEvent(new Event('ote.cover.changed'));
}
async function addCoverMedia(zip){
 if(!heroPath)return;
 if(!heroBytes)heroBytes=bytes.get(heroPath);
 if(!heroBytes){const r=await fetch(heroPath);if(!r.ok)throw Error('Import the recipe ZIP or choose the cover photo to include its original image.');heroBytes=new Uint8Array(await r.arrayBuffer());}
 zip.file(heroPath,heroBytes);
}
