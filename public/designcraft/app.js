'use strict';
const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
const copy=v=>JSON.parse(JSON.stringify(v));
const recipeShellArgument=value=>"'"+String(value).replaceAll("'","'\\''")+"'";
let library,documents,selected,limit=16,blocks=[],sharedFields={},assignments=['demo-1','demo-2','demo-3'];
let photoCaptionTools;
import('./compiler/photo-caption.js').then(module=>{
 photoCaptionTools=module;
 if(selected)renderPage();
});
let issue={schemaVersion:'ote.designcraft.issue.v1',issue:{id:'demo',volume:32,number:1,date:'2025-09-12',year:2025,title:'Illustrative issue'},articles:[
 {id:'demo-1',title:'The spaces we share',author:'Illustrative author',body:'A campus newspaper makes room for the conversations around us. This illustrative copy is ready to be replaced by a real OTEManager article. Import an issue to keep the complete source text and photographs together.',photos:[]},
 {id:'demo-2',title:'A new perspective on campus',author:'Illustrative author',body:'This second story demonstrates how a page balances two articles. The original body is saved without shortening it. Native composition checks whether the chosen space is large enough.',photos:[]},
 {id:'demo-3',title:'Small stories, shared space',author:'Illustrative author',body:'A third story adds another voice. Choose smaller photos, move them beside the copy, or select a layout without images. This is illustrative content rather than an existing OTE story.',photos:[]}
],layoutPlan:{pages:[],cover:{mode:'preserve'},truck:{mode:'preserve',pageIds:[]}}};
const bytes=new Map(),urls=new Map();let heroBytes=null,heroUrl=null,heroPath='assets/source-cover-photo.jpeg',heroMime='image/jpeg';
const imageSizes=new Map([['assets/source-cover-photo.jpeg',[3421,1771]]]);
function imageSize(url){if(imageSizes.has(url))return imageSizes.get(url);imageSizes.set(url,null);const img=new Image();img.onload=()=>{imageSizes.set(url,[img.naturalWidth,img.naturalHeight]);renderPage();};img.src=url;return null;}
const controls=['page-number','release-date','volume','issue-number','cover-line','cover-caption','cover-teasers','focus-x','focus-y','page-count','truck-ids'];
const colors={photo:'#c9ddd1',body:'#f0f0e9',headline:'#dce7db',byline:'#edf0e9',caption:'#edf0e9',piece:'#e6dfcf',ad:'#eee0c6',folio:'#e9eee9'};
function el(tag,attrs={},text=''){const n=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>n.setAttribute(k,v));if(text)n.textContent=text;return n;}
function text(svg,value,r,size=12,family='Source Sans',max=99,leading=null,appearance={}){
 const lineHeight=leading||size*1.22;
 const chars=Math.max(5,Math.floor((r[2]-r[0]-(appearance.exact?0:12))/(size*.5))),lines=[];let line='';
 for(const word of String(value).split(/\s+/)){if((line+' '+word).trim().length>chars&&line){lines.push(line);line=word;}else line=(line+' '+word).trim();}if(line)lines.push(line);
 const centered=appearance.align==='center',displayLines=appearance.singleLine?[String(value).replace(/\n/g,' ')]:lines;
 const visible=displayLines.slice(0,Math.max(0,Math.min(max,Math.floor((r[3]-r[1]-(appearance.exact?0:4))/lineHeight))));
 const baseline=appearance.verticalJustification==='center'?(r[1]+r[3]+size*.72-(visible.length-1)*lineHeight)/2:r[1]+(appearance.exact?size*.82:size+4);
 visible.forEach((v,i)=>svg.append(el('text',{x:centered?(r[0]+r[2])/2:r[0]+(appearance.exact?0:6),y:baseline+i*lineHeight,'font-size':size,'font-family':family,'font-weight':appearance.bold?'700':'400',...(centered?{'text-anchor':'middle'}:{}),fill:appearance.fill||'#183f30'},v)));
}
function piecePreviewText(value){
 if(Array.isArray(value))return value.map(piecePreviewText).join('\n\n');
 if(value&&typeof value==='object')return Object.values(value).filter(v=>v!==null&&v!==undefined&&v!=='').map(piecePreviewText).join(' · ');
 return String(value??'');
}
function mediaPreviewUrl(path){if(urls.has(path))return urls.get(path);try{validateMediaPath(path);return path;}catch{return null;}}
// The photograph a slot shows: its photoIndex, else the next of its article's photos in slot order (as the compiler counts).
function slotPhotoIndex(t,s){if(Number.isInteger(s.photoIndex))return s.photoIndex;let n=0;for(const o of t.slots){if(o===s||o.id===s.id)return n;if(o.role==='photo'&&!o.asset&&o.enabled!==false&&(o.articleIndex??0)===(s.articleIndex??0))n=(Number.isInteger(o.photoIndex)?o.photoIndex:n)+1;}return 0;}
function candidateArticles(){const seen=new Set();return [...issue.articles,...(issue.articlePool||[])].filter(article=>{if(seen.has(article.id))return false;seen.add(article.id);return true;});}
function articles(){return (selected?.kind==='cover'?coverFeatured.filter(Boolean):assignments).map(id=>candidateArticles().find(a=>a.id===id)).filter(Boolean);}
function contentBox(t){return t?.design&&library.designs?.[t.design]?.content||[36,100,720,744];}
// Return every disjoint usable region in deliberate top-to-bottom reading order.
// Insets are applied around each reservation once, including its corners.
function freeRegions(reserved=blocks,box=[36,100,720,744],gutter=8,minimum=80){
 let free=[[...box]];
 for(const block of reserved){
  const q=[block.rect[0]-gutter,block.rect[1]-gutter,block.rect[2]+gutter,block.rect[3]+gutter],next=[];
  for(const a of free){
   const l=Math.max(a[0],q[0]),top=Math.max(a[1],q[1]),r=Math.min(a[2],q[2]),b=Math.min(a[3],q[3]);
   if(l>=r||top>=b){next.push(a);continue;}
   if(a[1]<top)next.push([a[0],a[1],a[2],top]);
   if(b<a[3])next.push([a[0],b,a[2],a[3]]);
   if(a[0]<l)next.push([a[0],top,l,b]);
   if(r<a[2])next.push([r,top,a[2],b]);
  }
  free=next;
 }
 return free.filter(a=>a[2]-a[0]>=minimum&&a[3]-a[1]>=minimum).sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
}
const regionArea=r=>(r[2]-r[0])*(r[3]-r[1]);
function freeArea(reserved=blocks,box=[36,100,720,744]){return freeRegions(reserved,box)[0];}
function assertUniqueSlots(t){const ids=new Set();for(const s of t.slots){if(typeof s.id!=='string'||!s.id||ids.has(s.id))throw Error('Every frame needs a unique nonempty ID.');ids.add(s.id);}}
function unresolved(template){
 const t=copy(template),layout=t.reservationLayout;if(!layout)return t;
 if(layout.reservationOnly){t.slots=copy(layout.sourceSlots);delete t.reservationLayout;return t;}
 const c=layout.contentBox,r=layout.primary;
 t.slots=t.slots.filter(s=>!layout.addedSlotIds.includes(s.id));
 for(const s of t.slots)if(s.role!=='folio'&&s.role!=='text')s.rect=[c[0]+(s.rect[0]-r[0])*(c[2]-c[0])/(r[2]-r[0]),c[1]+(s.rect[1]-r[1])*(c[3]-c[1])/(r[3]-r[1]),c[0]+(s.rect[2]-r[0])*(c[2]-c[0])/(r[2]-r[0]),c[1]+(s.rect[3]-r[1])*(c[3]-c[1])/(r[3]-r[1])];
 if(layout.originalBodyFlows)t.bodyFlows=layout.originalBodyFlows;else delete t.bodyFlows;
 delete t.reservationLayout;return t;
}
function resolved(template){
 let t=copy(template);assertUniqueSlots(t);
 const artworkSlot=b=>{
  const {asset,defaultAsset,rect:[l,top,r,bottom]}=b.artwork;
  const [x,y,right,base]=b.rect,w=right-x,h=base-y;
  return {id:b.id+'-artwork',role:'piece',rect:[x+l*w,y+top*h,x+r*w,y+bottom*h],
   asset:asset||defaultAsset,assetRoot:asset?'issue':'library',fit:'contain'};
 };
 const contentLayout=b=>copy(b.contentLayout).map(part=>{
  if(part.style?.chars?.fill==='OTE 2025 Green'&&!library.designs?.[t.design]?.swatches?.some(s=>s.name==='OTE 2025 Green'))part.style.chars.fill='OTE Green';
  return part;
 });
 const blockSlots=b=>[
  ...(b.background?[{id:b.id+'-background',role:'piece',rect:copy(b.rect),fit:'contain',...copy(b.background)}]:[]),
  {id:b.id,role:b.type==='ad'?'ad':'piece',blockType:b.type,rect:copy(b.rect),text:b.name,
   ...(b.asset?{asset:b.asset,fit:b.fit||'contain',focus:b.focus||{x:.5,y:.5}}:{}),
   ...(b.previewAsset?{previewAsset:b.previewAsset}:{}),
   ...(b.contentLayout?{contentLayout:contentLayout(b)}:{}),
   ...(b.sectionInputs?{sectionInputs:copy(b.sectionInputs)}:{}),
   ...(b.source?{source:copy(b.source)}:{}),fields:copy(sharedFields[b.fieldKey]||{})},
  ...(b.artwork?[artworkSlot(b)]:[]),
 ];
 const signature=JSON.stringify({blocks,sharedFields,contentBox:contentBox(t)});
 // Checked candidates are already resolved. Keep their exact checked geometry,
 // including headline fitting, through selection, save and reload.
 if(t.reservationLayout?.signature===signature)return t;
 if(t.reservationLayout?.reservationOnly&&(t.kind==='story'||t.reservationLayout.measured)){
  // Measured editorial regions already flow around the reservation. Replacing
  // the artwork must not run the automatic frame transformation over them.
  const {sourceSlots}=t.reservationLayout;
  const intersects=([x,y,r,b],[a,c,d,e])=>x<d&&r>a&&y<e&&b>c;
  const editorial=sourceSlots.filter(slot=>slot.enabled!==false&&['headline','byline','body','caption','photo'].includes(slot.role));
  if(blocks.some(block=>editorial.some(slot=>intersects(block.rect,slot.rect))))
   throw Error('Move the reservation clear of the saved article frames, or choose a layout that can reflow around it.');
  t.slots=[...copy(sourceSlots),...blocks.flatMap(blockSlots)];
  t.reservationLayout.signature=signature;
  assertUniqueSlots(t);
  return t;
 }
 if(t.reservationLayout)t=unresolved(t);
 if(t.source&&blocks.length)throw Error('This source page keeps its measured frames and reservations. Remove added pieces, or choose a general story recipe to arrange new reservations.');
 if(t.kind==='story'&&blocks.length){
  const c=contentBox(t),regions=freeRegions(blocks,c),r=regions[0];
  if(!r)throw Error('No usable story area remains. Move or remove a piece.');
  const w=c[2]-c[0],h=c[3]-c[1],addedSlotIds=[],originalBodyFlows=t.bodyFlows?copy(t.bodyFlows):null;
  if(originalBodyFlows)throw Error('Apply reservations to an unreserved single-region pattern first.');
  for(const s of t.slots)if(s.role!=='folio'&&s.role!=='text')s.rect=[r[0]+(s.rect[0]-c[0])/w*(r[2]-r[0]),r[1]+(s.rect[1]-c[1])/h*(r[3]-r[1]),r[0]+(s.rect[2]-c[0])/w*(r[2]-r[0]),r[1]+(s.rect[3]-c[1])/h*(r[3]-r[1])];
  const bodies=t.slots.filter(s=>s.role==='body'&&s.enabled!==false),bodyFlows={};
  for(const body of bodies)bodyFlows[body.articleIndex??0]=[body.id];
  // Additional regions become explicit linked body frames. Copy stays in the
  // opening frame; the compiler threads the rest without duplicating the story.
  for(const [index,region] of regions.entries())if(region!==r&&!region.every((v,i)=>v===r[i])){
   const body=[...bodies].sort((a,b)=>Math.max(0,Math.min(b.rect[2],region[2])-Math.max(b.rect[0],region[0]))-Math.max(0,Math.min(a.rect[2],region[2])-Math.max(a.rect[0],region[0])))[0];
   if(!body)continue;
   const id=body.id+'-region-'+(index+1);addedSlotIds.push(id);t.slots.push({...copy(body),id,rect:[...region],columns:1});bodyFlows[body.articleIndex??0].push(id);
  }
  for(const b of blocks)for(const slot of blockSlots(b)){addedSlotIds.push(slot.id);t.slots.push(slot);}
  t.bodyFlows=bodyFlows;
  const eligibleArea=regions.reduce((n,a)=>n+regionArea(a),0),physicalFreeArea=freeRegions(blocks,c,0,0).reduce((n,a)=>n+regionArea(a),0);
  t.reservationLayout={signature,contentBox:[...c],primary:[...r],regions:copy(regions),addedSlotIds,originalBodyFlows,physicalFreeArea,eligibleArea,allocatedRegionArea:bodies.length?eligibleArea:regionArea(r),unallocatedArea:physicalFreeArea-(bodies.length?eligibleArea:regionArea(r))};
  assertUniqueSlots(t);
 }
 if(['ad','custom'].includes(t.kind)&&blocks.length){
  const sourceSlots=copy(t.slots);
  const fullPageAd=blocks.some(b=>b.type==='ad'&&b.rect[0]===0&&b.rect[1]===0&&b.rect[2]===library.page.width&&b.rect[3]===library.page.height);
  t.slots=fullPageAd?[]:t.slots.filter(s=>!['ad','piece'].includes(s.role));
  for(const b of blocks)t.slots.push(...blockSlots(b));
  t.reservationLayout={signature,reservationOnly:true,sourceSlots,regions:freeRegions(blocks,contentBox(t))};assertUniqueSlots(t);
 }
 if(t.kind==='cover')return applyCover(t,coverFeatured.filter(Boolean));
 for(const slot of t.slots)if(slot.field==='issueDate'&&slot.format&&$('release-date').value)slot.text=designField(slot.format,coverSettings());
 return t;
}
function draw(t,mini=false){
 const photoTextRects=new Map();
 if(!mini&&photoCaptionTools)for(const slot of t.slots.filter(s=>s.role==='photo'&&s.captionClose&&s.enabled!==false)){
  const photo=articles()[slot.articleIndex??0]?.photos?.[slotPhotoIndex(t,slot)];
  const url=slot.asset?mediaPreviewUrl(slot.asset):urls.get(photo?.path);
  if(!url)continue;
  const size=imageSize(url);
  for(const [id,rect] of photoCaptionTools.closePhotoText(slot,t.slots,size?{width:size[0],height:size[1]}:null,photo))photoTextRects.set(id,rect);
 }
 const svg=el('svg',{viewBox:'0 0 756 792',role:'img','aria-label':t.name});svg.append(el('rect',{x:0,y:0,width:756,height:792,fill:'#fffefa'}));if(t.border)svg.append(el('rect',{x:30,y:30,width:696,height:732,fill:'none',stroke:'#28624f','stroke-width':3}));
 const issueRule=t.kind==='cover'&&t.art==='cover'&&!t.sourceCover?library.designs?.[t.design]?.coverIssueRule:null;
 if(issueRule&&!mini){
  const {x1,x2,y,weight,dash}=issueRule;
  svg.append(el('line',{x1,x2,y1:y,y2:y,stroke:'#292929','stroke-width':weight,'stroke-dasharray':dash}));
 }
 for(const source of t.slots){const s=photoTextRects.has(source.id)?{...source,rect:photoTextRects.get(source.id)}:source;
  const [x,y,r,b]=s.rect;if(s.enabled===false||s.role==='wrap'||![x,y,r,b].every(Number.isFinite)||r<=x||b<=y)continue;const a=articles()[s.articleIndex],p=a?.photos?.[slotPhotoIndex(t,s)],logo=s.asset?.includes('logo');const url=logo?(s.asset.endsWith('.pdf')?'assets/ote-stacked-logo.png':mediaPreviewUrl(s.asset)):s.id==='cover-photo'?(heroMime==='application/pdf'?mediaPreviewUrl(s.previewAsset||issue.layoutPlan?.cover?.photoPreviewPath):heroUrl||s.previewAsset||(heroPath?mediaPreviewUrl(heroPath):null)):s.previewAsset?mediaPreviewUrl(s.previewAsset):s.asset&&!s.asset.endsWith('.pdf')?mediaPreviewUrl(s.asset):p?urls.get(p.path):null;
  if(s.side&&s.side!==(Number($('page-number').value)%2===0?'left':'right'))continue;
  // Headlines measured by Pretext (pretext-fit.js) are drawn with their real line breaks and face.
  const exact=!mini&&s.role==='headline'&&t.pretextLines?.[s.id];
  if(exact){svg.append(el('rect',{x,y,width:r-x,height:b-y,fill:colors.headline,stroke:'#b6c9ba','stroke-width':.5}));exact.lines.forEach((line,i)=>svg.append(el('text',{x,y:y+exact.size*.82+i*exact.leading,'font-size':exact.size,'font-family':exact.family,'letter-spacing':exact.spacing||0,fill:'#183f30'},line)));continue;}
  if(['photo','piece','ad'].includes(s.role)&&url&&!mini&&(!s.asset?.endsWith('.pdf')||s.previewAsset)){const cid='clip-'+s.id.replace(/[^a-zA-Z0-9-]/g,'');const clip=el('clipPath',{id:cid});clip.append(el('rect',{x,y,width:r-x,height:b-y}));svg.append(clip);const f=s.focus||(!s.asset&&p?.focus)||{x:.5,y:.5},zoom=s.zoom||(!s.asset&&p?.zoom)||1,size=logo?null:imageSize(url);let transform={x,y,width:r-x,height:b-y,preserveAspectRatio:logo?'xMidYMid meet':s.fit==='contain'?'xMidYMid meet':'xMidYMid slice'};if(size&&s.fit!=='contain'){const scale=Math.max((r-x)/size[0],(b-y)/size[1])*zoom,tx=Math.max(r-x-size[0]*scale,Math.min(0,(r-x)/2-f.x*size[0]*scale)),ty=Math.max(b-y-size[1]*scale,Math.min(0,(b-y)/2-f.y*size[1]*scale));transform={x:x+tx,y:y+ty,width:size[0]*scale,height:size[1]*scale,preserveAspectRatio:'none'};}svg.append(el('image',{href:url,...transform,'clip-path':'url(#'+cid+')'}));continue;}
  if(!mini&&s.role==='piece'&&s.fields&&s.contentLayout){for(const part of s.contentLayout){const q=part.rect,rect=[x+q[0]*(r-x),y+q[1]*(b-y),x+q[2]*(r-x),y+q[3]*(b-y)],style=typeof part.style==='object'?part.style:{},fill=style.chars?.fill,sourceColor=/^Source ([0-9a-f]{6})$/i.exec(fill||'');const appearance={exact:true,singleLine:s.blockType==='source-text',align:style.para?.align,bold:/bold|black/i.test(style.fontStyle||''),fill:fill==='[Paper]'?'#fff':fill==='[Black]'?'#111':sourceColor?'#'+sourceColor[1]:undefined};text(svg,piecePreviewText(s.fields[part.field]),rect,part.fontSize||style.size||11,style.fontFamily==='Salted'?'OTE Salted':/Minion|Serif/.test(style.fontFamily||'')?'Source Serif':'Source Sans',999,part.leading||style.leading,appearance);}continue;}
  const issueLabel=issueRule&&(s.id==='cover-issue'||s.id==='cover-volume')&&s.style?.fontFamily==='Salted';
  const dateLabel=(s.id==='cover-date'||s.id==='cover-year')&&s.style?.fontFamily==='Helvetica Neue'&&s.style.fontStyle==='Condensed Black';
  if(!mini&&(issueLabel||dateLabel)){
   const value=s.style.chars?.capitalization==='allCaps'?s.text?.toUpperCase():s.text;
   const size=s.fontSize??s.style.size,center=s.style.para?.align==='center';
   // Match the font ascents that DesignCraft uses for these cover frames.
   if(value)svg.append(el('text',{x:center?(x+r)/2:x,y:y+size*(issueLabel ? .8 : .972),
    'font-size':size,'font-family':issueLabel?'OTE Salted':'OTE Helvetica Display',
    'font-weight':issueLabel?400:700,'text-anchor':center?'middle':'start',fill:issueLabel?'#29532d':'#111'},value));
   continue;
  }
  svg.append(el('rect',{x,y,width:r-x,height:b-y,fill:colors[s.role]||'#eceee9',stroke:'#b6c9ba','stroke-width':mini?2:.5}));if(mini)continue;
  if(s.verticalJustification==='center'&&s.style&&(s.cardPart==='number'||s.field==='featureTitle')){
   if(s.text)text(svg,s.text,s.rect,s.style.size,s.cardPart==='number'?'OTE Helvetica Condensed':'OTE Helvetica',4,s.style.leading,{exact:true,bold:true,verticalJustification:'center',fill:'#111'});
   continue;
  }
  if(s.id.startsWith('cover-card-')&&!s.text||s.id==='cover-line'&&!s.text)continue;
  const style=typeof s.style==='object'?s.style:{};
  let value=s.text||s.role.toUpperCase(),size=12,family='Source Sans',max=8;
  if(s.role==='headline'){value=a?.title||value;size=24;max=3;}
  if(s.role==='byline'){value=a?(s.bylinePrefix??'By ')+a.author:value;size=10;max=2;}
  if(s.role==='body'){
   value=t.bodyFlows?.[s.articleIndex??0]?.[0]!==s.id&&t.bodyFlows?.[s.articleIndex??0]?.length>1?'Continued copy · DesignCraft checks the complete story flow':a?.body||'Article copy';
   size=library.designs?.[t.design]?.styles?.['OTE Body']?.size||10;
   family=!style.fontFamily||/Minion|Serif/i.test(style.fontFamily)?'Source Serif':'Source Sans';max=999;
  }
  if(s.role==='caption'){
   value=s.captionPart==='credit'?p?.credit??s.text??'':s.captionPart==='caption'?p?.captionText??p?.caption??s.text??'':p?.caption||s.text||'Photo caption';
   size=9;max=2;
  }
  if(s.role==='piece'&&s.fields){value=Object.values(s.fields).filter(v=>v!==null&&v!==undefined&&v!=='').map(piecePreviewText).join('\n\n');max=99;}
  if(s.role==='folio'){value='OVER THE EDGE · '+$('page-number').value;size=9;max=1;}
  if(style.chars?.capitalization==='allCaps')value=value.toUpperCase();
  const short=['headline','byline','caption'].includes(s.role),fontSize=s.fontSize||style.size||size;
  const previewSize=short?Math.min(fontSize,Math.max(4,b-y-8)):fontSize;
  const leading=s.leading||style.leading,previewLeading=short?Math.min(leading||previewSize*1.22,Math.max(4,b-y-4)):leading;
  text(svg,value,s.rect,previewSize,family,max,previewLeading,{bold:/bold|black/i.test(style.fontStyle||'')});
 }return svg;
}
function readPDF(d){$('pdf-title').textContent=d.displayTitle||d.title;$('pdf-download').href=d.pdf;$('pdf-frame').src=d.pdf;$('pdf-dialog').showModal();}
function renderPDFs(){const q=$('pdf-search').value.toLowerCase(),kind=$('pdf-category').value;$('pdf-grid').replaceChildren();for(const d of documents.documents.filter(d=>(kind==='all'||d.category===kind)&&((d.displayTitle||d.title)+' '+(d.sourcePaths||[]).join(' ')).toLowerCase().includes(q))){const card=document.createElement('article');card.className='pdf-card';const cover=document.createElement('button');cover.className='pdf-cover';cover.setAttribute('aria-label','Open '+(d.displayTitle||d.title));const img=document.createElement('img');img.src=d.thumbnail;img.alt='';img.loading='lazy';cover.append(img);cover.onclick=()=>readPDF(d);card.append(cover);const tag=document.createElement('span');tag.className='tag';tag.textContent=d.category==='reconstructed'?'Reconstructed · new proof':d.category==='issue'?'Recovered original issue':'Recovered linked artwork';card.append(tag);const h=document.createElement('h3');h.textContent=d.displayTitle||d.title;card.append(h);const p=document.createElement('p');p.textContent=d.pages+' pages'+(d.optimizedReadingCopy?' · optimized reading copy':'');card.append(p);const actions=document.createElement('div');actions.className='pdf-actions';const view=document.createElement('button');view.textContent='Read PDF →';view.onclick=()=>readPDF(d);const a=document.createElement('a');a.href=d.pdf;a.download='';a.className='text-link';a.textContent='Download ↗';actions.append(view,a);card.append(actions);$('pdf-grid').append(card);}if(!$('pdf-grid').children.length)$('pdf-grid').textContent='No matching PDFs.';}
function templates(){const f=$('story-filter').value,d=$('design-filter').value,q=$('template-search').value.toLowerCase();return library.templates.filter(t=>(f==='all'||(t.kind==='story'&&String(t.storyCount)===f)||t.kind===f)&&(d==='all'||(d==='classic'?!t.design:t.design===d))&&(t.name+' '+t.id).toLowerCase().includes(q));}
function renderTemplates(){const ts=templates();$('template-grid').replaceChildren();for(const t of ts.slice(0,limit)){const button=document.createElement('button');button.className='template-card'+(selected?.id===t.id?' active':'');button.append(draw(t,true));const h=document.createElement('h3');h.textContent=t.name;const p=document.createElement('p');p.textContent=t.kind==='story'?t.storyCount+' stories · '+t.photoCount+' photo slots':t.kind+' recipe';button.append(h,p);button.onclick=()=>{choose(t.id);$('planner').scrollIntoView({behavior:'smooth'});};$('template-grid').append(button);}$('show-more').hidden=limit>=ts.length;}
function renderAssignments(){
 $('assignments').replaceChildren();const available=candidateArticles(),isCover=selected.kind==='cover',count=isCover?(selected.sourceCover?0:3):selected.storyCount;
 for(let i=0;i<count;i++){
  const label=document.createElement('label');label.textContent=(isCover?'Featured article ':'Story ')+(i+1);
  const select=document.createElement('select');if(isCover){const o=document.createElement('option');o.value='';o.textContent='No featured article';select.append(o);}
  for(const a of available){const o=document.createElement('option');o.value=a.id;const page=isCover&&coverWorkspace?coverReference(a.id)[0]:null;o.textContent=(issue.articles.some(active=>active.id===a.id)?'':'Replacement: ')+a.title+(page?' · Page '+page.pageNumber:'');select.append(o);}
  const ids=isCover?coverFeatured:assignments;
  if(!available.some(a=>a.id===ids[i]))ids[i]=isCover?'':available[i]?.id||available[0]?.id;
  select.value=ids[i]||'';select.onchange=()=>{ids[i]=select.value;if(isCover&&!coverWorkspace)syncFeaturedCover();renderPage();if(typeof renderSlotEditor==='function')renderSlotEditor();};label.append(select);$('assignments').append(label);
 }
}
function choose(id,template=null){const source=template||library.templates.find(t=>t.id===id);if(!source)throw Error('Unknown template');selected=copy(source);$('selected-template').value=id;renderAssignments();renderPage();renderTemplates();if(typeof renderEditor==='function')renderEditor();if(typeof renderSourceOptions==='function')renderSourceOptions();if(typeof renderSourceIssueOverview==='function')renderSourceIssueOverview();}
function renderPage(){renderCoverReferences();try{const t=resolved(selected);$('page-preview').replaceChildren(draw(t));$('preview-name').textContent=t.name;$('planner-status').textContent=t.reservationLayout&&!t.reservationLayout.reservationOnly?'Estimated geometry · '+t.reservationLayout.regions.length+' editorial region(s), '+Math.round(t.reservationLayout.eligibleArea/t.reservationLayout.physicalFreeArea*100)+'% of free area eligible after gutters and minimum widths. DesignCraft composition checks complete text fit.':'Estimated geometry. DesignCraft composition checks text fit.';}catch(e){$('planner-status').textContent=e.message;}const n=Number($('page-count').value);$('truck-status').textContent=n>=4&&n%4===0?'Centre spread: pages '+n/2+' and '+(n/2+1)+'. Keep both pages continuous.':'A print-ready centre spread needs a page count divisible by four.';}
function validateBlock(b,existing=blocks){if(!b||!Array.isArray(b.rect)||b.rect.length!==4||!b.rect.every(Number.isFinite))throw Error('Every block needs four finite boundary coordinates.');const [x,y,r,bottom]=b.rect;if(x<0||y<0||r>756||bottom>792||r-x<30||bottom-y<30)throw Error('Keep boundaries within the 756 × 792pt page, at least 30pt in each direction.');if(typeof b.id!=='string'||!b.id||existing.some(a=>a.id===b.id))throw Error('Reserved pieces need unique IDs.');if(existing.some(a=>x<a.rect[2]&&r>a.rect[0]&&y<a.rect[3]&&bottom>a.rect[1]))throw Error('Reserved pieces must not overlap each other.');}
function renderBlocks(){
 $('pieces-list').replaceChildren();
 for(const b of blocks){
  const row=document.createElement('div');row.className='piece-item';const h=document.createElement('strong');h.textContent=b.name;row.append(h);
  const fields=sharedFields[b.fieldKey]||={};
  if(typeof renderPieceFields==='function')renderPieceFields(row,fields,renderPage,{sectionInputs:b.sectionInputs});
  if(b.artwork&&typeof editorAssetControl==='function')editorAssetControl(row,b.artwork,'QR code image',{imageOnly:true,onChange:renderBlocks});
  const group=document.createElement('div');group.className='boundary-inputs';const values=[b.rect[0],b.rect[1],b.rect[2]-b.rect[0],b.rect[3]-b.rect[1]],inputs=[];
  for(const [i,labelText] of ['Left (pt)','Top (pt)','Width (pt)','Height (pt)'].entries()){
   const label=document.createElement('label');label.textContent=labelText;const input=document.createElement('input');input.type='number';input.step='.1';input.value=String(Math.round(values[i]*100)/100);inputs.push(input);label.append(input);group.append(label);
   input.oninput=()=>{try{
    let [x,y,w,h]=inputs.map(n=>Number(n.value));
    if(inputs.some(n=>n.value===''))return;
    if(b.background){
     const ratio=(b.rect[2]-b.rect[0])/(b.rect[3]-b.rect[1]);
     if(i===2)h=w/ratio;
     if(i===3)w=h*ratio;
    }
    const next={...b,rect:[x,y,x+w,y+h]};
    validateBlock(next,blocks.filter(item=>item!==b));b.rect=next.rect;
    if(b.background&&i===2)inputs[3].value=String(Math.round(h*100)/100);
    if(b.background&&i===3)inputs[2].value=String(Math.round(w*100)/100);
    input.setCustomValidity('');renderPage();if(typeof renderEditor==='function')renderEditor();
   }catch(error){input.setCustomValidity(error.message);$('planner-status').textContent=error.message;}};
  }
  row.append(group);
  if(b.source&&typeof sourceReference==='function')sourceReference(row,b.source);
  const remove=document.createElement('button');remove.textContent='Remove piece';remove.onclick=()=>{blocks=blocks.filter(x=>x.id!==b.id);renderBlocks();renderPage();};row.append(remove);$('pieces-list').append(row);
 }
 if(typeof renderEditor==='function')renderEditor();
}
function addBlock(){try{
 const type=$('piece-type').value,position=$('piece-position').value,x=Number($('piece-x').value),y=Number($('piece-y').value),c=contentBox(selected),w=c[2]-c[0],h=c[3]-c[1],rects={bottom:[c[0],c[1]+h*.525,c[2],c[3]],top:[c[0],c[1],c[2],c[1]+h/3],left:[c[0],c[1],c[0]+w/3,c[3]],right:[c[2]-w/3,c[1],c[2],c[3]]},rect=position==='custom'?[x,y,x+Number($('piece-w').value),y+Number($('piece-h').value)]:rects[position],fieldKey=type+'-'+crypto.randomUUID(),b={id:'block-'+crypto.randomUUID(),type,name:type==='president-qa'?'President’s Question of the Month':type==='board-members'?'Meet the board':type==='ad'?'Reserved advertisement':'Custom piece',fieldKey,rect};
 if(selected.kind==='cover')throw Error('Choose an interior recipe before reserving a piece.');
 if(selected.source)throw Error('Source pages keep their measured reservations. Choose a general story recipe to add new pieces.');
 validateBlock(b);sharedFields[fieldKey]=type==='president-qa'?{heading:b.name,question:'Your question',answer:'The president’s answer',president:'',closing:''}:type==='ad'?{}:{heading:b.name,body:type==='board-members'?'Member name · Role · Introduction':'Your content'};blocks.push(b);renderBlocks();renderPage();
 }catch(e){$('planner-status').textContent=e.message;}}
function validateIssue(v){if(v?.schemaVersion!=='ote.designcraft.issue.v1'||!Array.isArray(v.articles)||(v.articlePool!==undefined&&!Array.isArray(v.articlePool)))throw Error('Choose an OTEManager DesignCraft issue export.');const ids=new Set();for(const a of [...v.articles,...(v.articlePool||[])]){if(!a||typeof a.id!=='string'||ids.has(a.id)||typeof a.title!=='string'||typeof a.body!=='string'||!Array.isArray(a.photos))throw Error('Each article needs a unique ID, title, full text and photos array.');ids.add(a.id);}}
function clearMedia(){for(const u of urls.values())URL.revokeObjectURL(u);urls.clear();bytes.clear();if(heroUrl)URL.revokeObjectURL(heroUrl);heroBytes=null;heroUrl=null;heroPath='assets/source-cover-photo.jpeg';heroMime='image/jpeg';}
function validateMediaPath(path){if(typeof path!=='string'||!path||path.startsWith('/')||path.includes('\\')||path.split('/').some(s=>s==='..'||s==='.')||/^[a-z]+:/i.test(path))throw Error('Media paths must stay inside the recipe ZIP.');}
function requireMedia(data){for(const p of plannedPages)for(const s of p.template?.slots||[])if(s.asset?.startsWith('assets/user-')&&!bytes.has(s.asset))throw Error('Missing saved page artwork: '+s.asset);for(const s of selected?.slots||[])if(s.asset?.startsWith('assets/user-')&&!bytes.has(s.asset))throw Error('Missing frame artwork: '+s.asset);for(const a of data.articles)for(const p of a.photos){validateMediaPath(p.path);if(!bytes.has(p.path))throw Error('Import the issue ZIP to include original media: '+p.path);}for(const b of blocks)if(b.asset&&(b.asset.startsWith('assets/user-')||b.assetRoot==='issue')&&!bytes.has(b.asset))throw Error('Missing piece artwork: '+b.asset);}
function baseFromSaved(page){
 if(page.baseTemplate)return copy(page.baseTemplate);
 if(page.template?.reservationLayout)return copy(page.template);
 const t=copy(page.template),saved=page.blocks||[];
 if(saved.length&&t.kind==='story'){const r=freeArea(saved,contentBox(t));if(!r)throw Error('Saved recipe has no usable story area.');t.slots=t.slots.filter(s=>!saved.some(b=>b.id===s.id));
  const c=contentBox(t);if(t.kind==='story')for(const s of t.slots)if(s.role!=='folio'&&s.role!=='text')s.rect=[c[0]+(s.rect[0]-r[0])*(c[2]-c[0])/(r[2]-r[0]),c[1]+(s.rect[1]-r[1])*(c[3]-c[1])/(r[3]-r[1]),c[0]+(s.rect[2]-r[0])*(c[2]-c[0])/(r[2]-r[0]),c[1]+(s.rect[3]-r[1])*(c[3]-c[1])/(r[3]-r[1])];}
 return t;
}
async function importIssue(file){if(!file)return;try{
 let v,plan,loaded=[],coverBytes=null,recipeLibrary;
 if(file.name.toLowerCase().endsWith('.zip')){
  const zip=await JSZip.loadAsync(file),record=zip.file('issue.json');if(!record)throw Error('The ZIP must contain issue.json at its root.');
  v=JSON.parse(await record.async('string'));validateIssue(v);
  for(const a of [...v.articles,...(v.articlePool||[])])for(const p of a.photos){validateMediaPath(p.path);const entry=zip.file(p.path);if(!entry)throw Error('Missing original media: '+p.path);const data=await entry.async('uint8array');if(!data.length)throw Error('Empty original media: '+p.path);loaded.push([p,data]);}
  if(zip.file('page-plan.json'))plan=JSON.parse(await zip.file('page-plan.json').async('string'));
  if(zip.file('templates.json'))recipeLibrary=JSON.parse(await zip.file('templates.json').async('string'));
  const path=v.layoutPlan?.cover?.photoPath||'assets/source-cover-photo.jpeg';validateMediaPath(path);if(zip.file(path))coverBytes=await zip.file(path).async('uint8array');
  for(const entry of Object.values(zip.files))if(!entry.dir&&(entry.name.startsWith('assets/user-')||entry.name.startsWith('source-art/')||entry.name.startsWith('original-art/')||entry.name.startsWith('source-issues/'))){validateMediaPath(entry.name);if(!loaded.some(([p])=>p.path===entry.name))loaded.push([{path:entry.name,mimeType:entry.name.endsWith('.png')?'image/png':entry.name.endsWith('.pdf')?'application/pdf':'application/octet-stream'},await entry.async('uint8array')]);}
 }else{v=JSON.parse(await file.text());if(v.schemaVersion==='ote.designcraft.plan.v1'){plan=v;v=plan.issueBundle;}validateIssue(v);}
 const cover=v.layoutPlan?.cover||{};
 if(cover.articleIds!==undefined&&(!Array.isArray(cover.articleIds)||cover.articleIds.length>3||new Set(cover.articleIds).size!==cover.articleIds.length||cover.articleIds.some(id=>!v.articles.some(a=>a.id===id))))throw Error('Invalid saved cover article references.');
 for(const key of ['line','caption'])if(cover[key]!==undefined&&typeof cover[key]!=='string')throw Error('Cover '+key+' must be text.');
 if(cover.focus&&(!Number.isFinite(cover.focus.x)||!Number.isFinite(cover.focus.y)||cover.focus.x<0||cover.focus.x>1||cover.focus.y<0||cover.focus.y>1))throw Error('Cover focus must be within the image.');
 const info=v.issue||{};
 const savedDate=cover.date||info.date;if(savedDate&&(!/^\d{4}-\d{2}-\d{2}$/.test(savedDate)||!Number.isFinite(new Date(savedDate+'T12:00:00Z').getTime())||new Date(savedDate+'T12:00:00Z').toISOString().slice(0,10)!==savedDate))throw Error('Invalid saved cover release date.');
 for(const key of ['volume','number']){const value=cover[key]??info[key];if(value!==undefined&&value!==null&&(!Number.isInteger(value)||value<1))throw Error('Invalid saved cover '+key+'.');}
 if(cover.fit!==undefined&&!['cover','contain'].includes(cover.fit))throw Error('Invalid saved cover fitting.');
 const stagedBlocks=[];for(const block of plan?.blocks||[]){validateBlock(block,stagedBlocks);stagedBlocks.push(copy(block));}
 const stagedPages=(plan?.savedPages||v.layoutPlan?.pages?.filter(p=>p.templateId).map(p=>({...p,template:copy(recipeLibrary?.templates.find(t=>t.id===p.templateId)||library.templates.find(t=>t.id===p.templateId)||null),controls:{},blocks:[],sharedFields:{}}))||[]).filter(p=>p.template);
 for(const p of stagedPages){if(!p.template.id||!Array.isArray(p.template.slots)||!Array.isArray(p.articleIds))throw Error('Invalid saved page recipe.');for(const block of p.blocks||[])validateBlock(block,(p.blocks||[]).filter(b=>b!==block));baseFromSaved(p);}
 const stagedSelected=plan?.baseTemplate||recipeLibrary?.templates.find(t=>t.id===plan?.templateId)||library.templates.find(t=>t.id===plan?.templateId)||selected;
 const baseSelected=plan?.baseTemplate?copy(plan.baseTemplate):baseFromSaved({template:stagedSelected,blocks:stagedBlocks});
 if(!baseSelected?.id||!Array.isArray(baseSelected.slots))throw Error('Invalid selected template.');
 const newUrls=new Map();try{for(const [p,data] of loaded)newUrls.set(p.path,URL.createObjectURL(new Blob([data],{type:p.mimeType||'application/octet-stream'})));}catch(e){for(const url of newUrls.values())URL.revokeObjectURL(url);throw e;}
 // Commit only after the complete import is valid. Rejected files leave current work intact.
 if(recipeLibrary?.designs)library={...library,designs:{...library.designs,...copy(recipeLibrary.designs)}};
 clearMedia();for(const [p,data] of loaded)bytes.set(p.path,data);for(const [path,url] of newUrls)urls.set(path,url);
 issue=v;plannedPages=stagedPages;assignments=plan?.articleIds||v.articles.slice(0,3).map(a=>a.id);blocks=stagedBlocks;sharedFields=copy(plan?.sharedFields||{});
 if(plan)for(const [k,val] of Object.entries(plan.controls||{}))if($(k))$(k).value=val;
 restoreCover(v,coverBytes);renderIssuePlan();
 if(!library.templates.some(t=>t.id===baseSelected.id)){library.templates.push(copy(baseSelected));const o=document.createElement('option');o.value=baseSelected.id;o.textContent=baseSelected.name||baseSelected.id;$('selected-template').append(o);}
 choose(baseSelected.id,baseSelected);renderBlocks();renderPage();$('import-status').textContent=v.articles.length+' articles imported · '+bytes.size+' media files loaded.'+(coverWorkspace?'':' Full source text retained.');
 }catch(e){$('import-status').textContent=e.message;}}

function save(name,data,mime){const u=URL.createObjectURL(new Blob([data],{type:mime})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
// Design layers of the original designs a recipe uses, so the recipe composes anywhere.
function designArt(templates){const paths=new Set();for(const t of templates){const art=t.design&&library.designs?.[t.design]?.art;if(!art)continue;for(const layer of Object.values(art))for(const part of [layer,layer.over].filter(Boolean))for(const k of ['original','portable'])paths.add(part[k]);}return [...paths];}
async function addDesignArt(zip,templates){
 const paths=new Set(designArt(templates).filter(path=>!bytes.has(path)&&!zip.file(path)));
 for(const template of templates)for(const slot of template.slots||[])for(const path of [slot.asset,slot.previewAsset].filter(Boolean))if(!bytes.has(path)&&!zip.file(path)&&slot.assetRoot!=='issue'){validateMediaPath(path);paths.add(path);}
 for(const path of paths){const r=await fetch(path);if(!r.ok)throw Error('Template artwork unavailable: '+path);zip.file(path,await r.arrayBuffer());}
}
const DESIGN_README='\n\nOriginal-design templates (OTE 2024–25, OTE 2025–26) need the JavaScript compiler: node tools/designcraft/compile.mjs with the same arguments, or this planner\'s browser composer. The Python compilers decline them.\n';
async function buildPageZip({coverProof=false}={}){const t=resolved(selected),count=t.kind==='cover'?(t.sourceCover?0:coverFeatured.filter(Boolean).length):t.storyCount,ids=(t.kind==='cover'?(t.sourceCover?[]:coverFeatured.filter(Boolean)):assignments.slice(0,count)),n=Number($('page-number').value);if(ids.length!==count||new Set(ids).size!==count||ids.some(id=>!candidateArticles().some(a=>a.id===id)))throw Error('Select a distinct article for every story/reference.');if(!Number.isInteger(n)||n<1||n>9999)throw Error('Use a valid page number.');if(coverProof){
  if(t.kind!=='cover'||!coverWorkspace)throw Error('Choose a front cover template first.');
  const needs=coverProofNeeds();if(needs.length)throw Error(needs.join(' '));
 }else if(t.kind==='cover')validateFeatured(ids);else if(ids.some(id=>issue.layoutPlan?.articleFlows?.[id]?.pageIds?.length>1))throw Error('Generate the saved whole issue for a continued article; its story needs every allocated frame.');const data=issueWithCover(),all=candidateArticles();data.articles=[...ids.map(id=>all.find(a=>a.id===id)),...data.articles.filter(a=>!ids.includes(a.id))];if(data.articlePool)data.articlePool=data.articlePool.filter(a=>!ids.includes(a.id));if(coverProof){
  data.articles=data.articles.filter(a=>ids.includes(a.id)).map(a=>({...a,photos:[]}));
  delete data.articlePool;
 }else requireMedia(data);
 data.layoutPlan||={};data.layoutPlan.pages=plannedPages.filter(p=>p.pageNumber!==n).map(p=>({id:p.id,pageNumber:p.pageNumber,templateId:p.template.id,kind:p.template.kind,articleIds:p.articleIds}));data.layoutPlan.pages.push({id:'planned-page-'+n,pageNumber:n,templateId:t.id,kind:t.kind,articleIds:ids});data.layoutPlan.blocks=Object.fromEntries(blocks.map(b=>[b.id,{type:b.type,rect:b.rect,fieldKey:b.fieldKey,fields:sharedFields[b.fieldKey]}]));data.layoutPlan.cover.mode=t.kind==='cover'?'editable':'preserve';data.layoutPlan.truck={mode:'preserve',pageCount:Number($('page-count').value),pageIds:$('truck-ids').value.split(',').map(x=>x.trim()).filter(Boolean)};const plan={schemaVersion:'ote.designcraft.plan.v1',templateId:t.id,articleIds:ids,baseTemplate:copy(selected),blocks,sharedFields,controls:Object.fromEntries(controls.map(k=>[k,$(k).value])),savedPages:plannedPages,issueBundle:data};const zip=new JSZip();zip.file('issue.json',JSON.stringify(data,null,2));zip.file('page-plan.json',JSON.stringify(plan,null,2));zip.file('templates.json',JSON.stringify({...library,templates:[t]},null,2));if(!coverProof)for(const [path,data] of bytes)zip.file(path,data);for(const path of ['assets/ote-horizontal-logo.png','assets/ote-stacked-logo.pdf']){const r=await fetch(path);if(!r.ok)throw Error('Brand asset unavailable');zip.file(path,await r.arrayBuffer());}await addCoverMedia(zip);await addDesignArt(zip,[t]);
 if(coverProof)zip.file('README.txt','Single-page cover proof. Save the cover in Issue Studio to retain the reusable settings. Compose the saved issue with the featured articles on interior pages to create live links.\n');
 else zip.file('README.txt','Extract this recipe and the template toolkit into separate folders. Run npm install in the toolkit root using Node.js 24. From this recipe folder, run:\n\nnode /path/to/kit/tools/designcraft/compile.mjs --library templates.json --issue issue.json --template '+recipeShellArgument(t.id)+' --page-number '+n+(ids.length?' --articles '+recipeShellArgument(ids.join(',')):'')+' --output output\n\nThe shared JavaScript compiler uses the bundled WebAssembly engine and supports source text, house styles and structured fields. Import this ZIP in the planner to resume editing. Full source copy is retained; overset blocks final output. Generate the saved whole issue for continuation stories or complete source-page coverage. Legacy Python/native CLI preservation needs a matching native base and supported recipes; see the toolkit guide. Adobe InDesign and press proof approval remain separate.\n');return zip.generateAsync({type:'uint8array',compression:'DEFLATE'});}
async function exportRecipe(){try{save('ote-page-'+$('page-number').value+'-recipe.zip',await buildPageZip(),'application/zip');$('planner-status').textContent='Recipe saved with full articles and media.';}catch(e){$('planner-status').textContent=e.message;}}
function suggest(){const count=Math.min(3,Math.max(1,issue.articles.length)),photos=issue.articles.slice(0,count).filter(a=>a.photos.length).length;let ts=library.templates.filter(t=>t.kind==='story'&&!t.source&&t.storyCount===count&&t.photoCount===photos);if(!ts.length)ts=library.templates.filter(t=>t.kind==='story'&&!t.source&&t.storyCount===count);const area=t=>resolved(t).slots.filter(s=>s.role==='body').reduce((n,s)=>n+(s.rect[2]-s.rect[0])*(s.rect[3]-s.rect[1]),0);ts.sort((a,b)=>area(b)-area(a));if(ts.length)choose(ts[0].id);$('planner-status').textContent='Suggested by story count, photos and body area. Font shaping and text fit still require native verification.';}
async function start(){try{[library,documents]=await Promise.all([fetch('templates.json').then(r=>r.json()),fetch('documents.json').then(r=>r.json())]);const hero=documents.documents.find(d=>d.id.startsWith('issue-1-sept'));if(hero)$('hero-cover').src=hero.thumbnail;$('pdf-count').textContent=documents.documents.filter(d=>d.category!=='reconstructed').length;for(const t of library.templates){const o=document.createElement('option');o.value=t.id;o.textContent=t.name;$('selected-template').append(o);}for(const [id,d] of Object.entries(library.designs||{})){const o=document.createElement('option');o.value=id;o.textContent=d.name+' (original)';$('design-filter').append(o);}choose('story-2-two-top-columns');renderPDFs();for(const k of ['pdf-search','pdf-category'])$(k).addEventListener('input',renderPDFs);for(const k of ['story-filter','design-filter','template-search'])$(k).addEventListener('input',()=>{limit=16;renderTemplates();});$('show-more').onclick=()=>{limit+=24;renderTemplates();};$('selected-template').onchange=()=>choose($('selected-template').value);for(const k of controls)$(k).addEventListener('input',renderPage);$('cover-fit-titles').addEventListener('input',renderPage);$('close-pdf').onclick=()=>{$('pdf-dialog').close();$('pdf-frame').src='about:blank';};$('pdf-dialog').addEventListener('close',()=>{$('pdf-frame').src='about:blank';});$('import-issue').onchange=()=>importIssue($('import-issue').files[0]);$('add-piece').onclick=addBlock;$('export-recipe').onclick=exportRecipe;$('auto-select').onclick=()=>{try{suggest();}catch(e){$('planner-status').textContent=e.message;}};$('cover-photo').onchange=uploadCoverPhoto;$('import-pieces').onchange=async()=>{try{const f=$('import-pieces').files[0];if(!f)return;const v=JSON.parse(await f.text()),incoming=Array.isArray(v)?v:v.blocks;if(!Array.isArray(incoming))throw Error('Custom block JSON needs a blocks array.');const previous=copy(blocks);try{for(const item of incoming){const b={...item,id:item.id||'block-'+crypto.randomUUID(),fieldKey:item.fieldKey||item.id||'custom-'+blocks.length};validateBlock(b);blocks.push(b);}}catch(e){blocks=previous;throw e;}sharedFields={...sharedFields,...(v.sharedFields||{})};renderBlocks();renderPage();}catch(e){$('planner-status').textContent=e.message;}};}catch(e){$('planner-status').textContent='Could not load the library: '+e.message;$('pdf-grid').textContent='Serve this folder over HTTP to load the archive.';}}
// The first cached JSON request can finish before the following planner scripts
// have loaded. Start only after those scripts have installed their shared helpers.
const plannerReady=(document.readyState==='loading'?new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true})):Promise.resolve()).then(start);
