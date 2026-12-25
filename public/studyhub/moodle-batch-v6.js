/* Study Hub local PDF helper. Only reads user-selected, same-origin Moodle resources. */
(() => {
  'use strict';
  const HOST = 'i-learning.kku.ac.th';
  if (location.protocol !== 'https:' || location.hostname !== HOST) {
    alert('เปิดหน้า i-learning.kku.ac.th ที่ล็อกอินแล้วก่อนใช้ Study Hub');
    return;
  }
  if (document.getElementById('studyhub-batch-root')) {
    document.getElementById('studyhub-batch-root').scrollIntoView();
    return;
  }
  const ORIGIN = location.origin;
  const MAX_FILE = 120 * 1024 * 1024;
  const MAX_SELECTED = 40;
  const PDF_JS = 'https://gnxpdev.github.io/studyhub/pdf-runtime-v3.js';
  const PDF_SRI = 'sha384-svzBkZLGpMPbGSvaWsoknlG4HqC98wRDkI3gyHc6YEYlID/GA0BTGEk9sc5V6KKa';
  const safeURL = (value, base = location.href) => {
    try { const u = new URL(value, base); u.hash = ''; return u.origin === ORIGIN && u.protocol === 'https:' ? u.href : ''; }
    catch { return ''; }
  };
  const directPDF = href => /\.pdf(?:$|[?&#])/i.test(href) || /\/pluginfile\.php\/[^?#]*\/mod_(?:resource|folder)\//i.test(href);
  const isResource = href => /\/mod\/(?:resource|folder)\/view\.php\?/i.test(href) || /\.pdf(?:$|[?&#])/i.test(href) || /\/pluginfile\.php\/[^?#]*\/mod_(?:resource|folder)\//i.test(href);
  const tidy = s => String(s || '').replace(/\s+/g, ' ').trim();
  const basename = s => String(s || 'Lecture').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\.pdf$/i, '').trim().slice(0, 150) || 'Lecture';
  const fileLabel = (href, fallback) => {
    try { const leaf = decodeURIComponent(new URL(href).pathname.split('/').pop()); if (/\.pdf$/i.test(leaf)) return leaf; } catch {}
    return basename(fallback) + '.pdf';
  };
  function resourceKey(href){const u=new URL(href);if(/\/mod\/(?:resource|folder)\/view\.php$/i.test(u.pathname)&&u.searchParams.has('id'))return u.pathname+'?id='+u.searchParams.get('id');return u.pathname}
  const normalized=s=>tidy(s).replace(/[‐‑‒–—−]/g,'-');
  function lectureInfo(value){
    const m=normalized(value).match(/(?:^|[^\p{L}\p{N}])(?:lecture|lec\.?|l)\s*[:#.]?\s*(\d{1,3})(?:\s*-\s*(?:(?:lecture|lec\.?|l)\s*)?(\d{1,3}))?(?![\d])/iu);
    if(!m)return null;const a=Number(m[1]),b=Number(m[2]||m[1]),start=Math.min(a,b),end=Math.max(a,b);return {start,end,label:'L'+start+(start!==end?'-'+end:'')};
  }
  const sectionSelector='[data-for="section"],.course-section,li.section,.section-item,[data-region="section"],[id^="section-"]';
  const headingSelector='.sectionname,.section-title,[data-for="section_title"],h1,h2,h3,h4,h5,h6,[role="heading"]';
  function sectionContext(a){
    let section=a.closest(sectionSelector),fallback='';
    // Moodle versions wrap section titles and summary blocks differently.
    while(section){
      const headings=[...section.querySelectorAll(headingSelector+',.summary p,.summary strong,[data-for="sectioninfo"] p,[data-for="sectioninfo"] strong')]
        .filter(h=>!h.closest('.activity,[data-for="cmitem"]')&&(h.compareDocumentPosition(a)&4))
        .map(h=>tidy(h.textContent)).filter(t=>t&&t.length<=350);
      if(headings.length){
        const numbered=headings.map(t=>({t,lecture:lectureInfo(t)})).filter(x=>x.lecture);
        const main=numbered[0],topic=main?numbered.filter(x=>x.lecture.label===main.lecture.label).sort((a,b)=>b.t.length-a.t.length)[0]?.t:headings[0];
        if(main)return {lecture:main.lecture,sectionTitle:topic||headings[0]};
        if(!fallback)fallback=headings[0];
      }
      section=section.parentElement?.closest(sectionSelector);
    }
    return {lecture:null,sectionTitle:fallback};
  }
  function matchesSearch(entry,query){
    const q=normalized(query).toLowerCase();if(!q)return true;
    if(/^(?:lecture|lec\.?|l)\s*[:#.]?\s*\d{1,3}(?:\s*-\s*(?:(?:lecture|lec\.?|l)\s*)?\d{1,3})?$/i.test(q)){
      const wanted=lectureInfo(q);return [entry.lecture,lectureInfo(entry.title)].some(l=>l&&wanted&&l.start<=wanted.end&&l.end>=wanted.start);
    }
    return normalized([entry.title,entry.sectionTitle,entry.lecture?.label,entry.href].filter(Boolean).join(' ')).toLowerCase().includes(q);
  }
  function lectureOrder(a,b){return (a.lecture?.start??Infinity)-(b.lecture?.start??Infinity)||(a.lecture?.end??Infinity)-(b.lecture?.end??Infinity)||(!a.lecture&&!b.lecture?(a.sectionTitle||'').localeCompare(b.sectionTitle||'','th'):0)}
  function splitName(name){const m=String(name).match(/^(.*?)(\.[a-z0-9]{1,10})$/i);return m&&m[1]?[m[1],m[2]]:[String(name),'']}
  function lectureName(name,entry){
    const l=entry.lecture;if(!l)return name;
    if(new RegExp('^'+l.label+'(?=$|[^0-9A-Za-z])','i').test(normalized(name))&&lectureInfo(name)?.label===l.label)return name;
    return l.label+' - '+name;
  }
  function cleanExportName(base,ext,fallback){
    let value=String(base??'').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g,'_').trim().replace(/^\.+|[. ]+$/g,'');
    if(ext&&value.toLowerCase().endsWith(ext.toLowerCase()))value=value.slice(0,-ext.length).trim();
    return (value.slice(0,180).trim().replace(/[. ]+$/g,'')||fallback||'Lecture')+ext;
  }
  function collectEntries(doc,base){
    const map=new Map();for(const a of doc.querySelectorAll('a[href]')){
      const href=safeURL(a.getAttribute('href'),base);if(!href||!isResource(href))continue;const key=resourceKey(href);
      const title=tidy(a.querySelector('.instancename')?.textContent||a.textContent||a.getAttribute('aria-label')||a.title||fileLabel(href,'Lecture'));
      const context=sectionContext(a);
      const item={key,href,title:title.replace(/\s+(File|Folder|ไฟล์|โฟลเดอร์)\s*$/i,'')||fileLabel(href,'Lecture'),sectionTitle:context.sectionTitle,lecture:context.lecture||lectureInfo(title)};
      const prior=map.get(key);if(!prior||(!prior.sectionTitle&&item.sectionTitle)||(!prior.lecture&&item.lecture))map.set(key,item);
    }return [...map.values()];
  }
  const entries=collectEntries(document,location.href);
  if (!entries.length) {
    alert('ไม่พบลิงก์ไฟล์บนหน้านี้ กรุณาเปิดหน้าคอร์สหลังล็อกอิน แล้วขยายหัวข้อ Lecture ที่ต้องการก่อนกดอีกครั้ง');
    return;
  }
  // Keep only per-course file metadata on this browser, never credentials or document bytes.
  const courseUrl=new URL(location.href),courseId=(/\/course\/view\.php$/i.test(courseUrl.pathname)?courseUrl.searchParams.get('id'):null)||String(document.body.className||'').match(/\bcourse-(\d+)\b/)?.[1]||courseUrl.pathname+'?id='+(courseUrl.searchParams.get('id')||'');
  const historyKey='studyhub-batch-history-v1:'+courseId;let storageOK=true,history={initialized:false,items:{}};
  try{const saved=JSON.parse(localStorage.getItem(historyKey)||'null');if(saved&&saved.initialized&&saved.items&&typeof saved.items==='object'&&!Array.isArray(saved.items))history=saved}catch{}
  const firstScan=!history.initialized;
  function persistHistory(){try{localStorage.setItem(historyKey,JSON.stringify(history))}catch{storageOK=false}}
  function recordEntries(items,baseline=false){for(const item of items){const old=history.items[item.key];if(!old||typeof old!=='object'){history.items[item.key]={title:item.title,firstSeen:Date.now(),isNew:!baseline,downloads:{}}}else{if(old.title!==item.title){if(!baseline)old.isNew=true;old.title=item.title}const current=old.downloads;if(!current||typeof current!=='object')old.downloads={}}}history.initialized=true;history.lastScan=Date.now();persistHistory()}
  recordEntries(entries,firstScan);
  const getRecord=entry=>history.items[entry.key]||{downloads:{}};
  const already=(entry,mode)=>Boolean(getRecord(entry).downloads?.[mode]);
  const entryOrder=(a,b)=>Number(Boolean(getRecord(b).isNew))-Number(Boolean(getRecord(a).isNew))||lectureOrder(a,b)||entries.indexOf(a)-entries.indexOf(b);

  const host = document.createElement('div');
  host.id = 'studyhub-batch-root';
  const sh = host.attachShadow({mode:'open'});
  sh.innerHTML = `<style>
    :host{all:initial}*{box-sizing:border-box}button,input,select{font:inherit;color:inherit}button{border:0;cursor:pointer;touch-action:manipulation}.overlay{position:fixed;inset:0;background:#143b3c85;z-index:2147483647;display:grid;place-items:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,'Noto Sans Thai',Arial,sans-serif;color:#183d44}.pane{background:#f5f4f0;border-radius:21px;width:min(680px,100%);max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 22px 90px #153a3e45;padding:22px}.head{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:10px}.head h2{font-size:23px;margin:0;letter-spacing:-.4px}.head p,.note{font-size:12px;color:#687c7e;line-height:1.5;margin:6px 0}.close{background:white;color:#183d44;border-radius:10px;font-size:23px;width:38px;height:38px}.stats{font-size:13px;color:#155e52;font-weight:700;display:flex;justify-content:space-between;gap:12px;align-items:center;margin:12px 0}.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.btn{background:#155e52;color:white;padding:11px 15px;border-radius:10px;font-size:13px;font-weight:650;min-height:42px;white-space:nowrap}.btn.secondary{background:white;color:#183d44;border:1px solid #dce4dd}.btn.soft{background:#ddede6;color:#155e52}.btn:disabled{opacity:.45;cursor:default}.search{flex:1;min-width:100px;padding:10px 12px;border:1px solid #dce4dd;background:white;border-radius:10px;font-size:14px}.list{margin:12px 0;max-height:250px;overflow:auto;border:1px solid #dce4dd;border-radius:12px;background:white}.item{display:flex;gap:10px;align-items:start;padding:11px 13px;border-bottom:1px solid #eef0eb;font-size:13px}.item:last-child{border:0}.item input{width:18px;height:18px;flex:none;accent-color:#155e52;margin-top:2px}.item label{flex:1;overflow-wrap:anywhere;cursor:pointer}.item small{display:block;color:#687c7e;font-size:11px;margin-top:3px}.settings{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}.field{display:grid;gap:5px;font-size:12px;font-weight:650}.field select{min-height:42px;padding:8px;border:1px solid #dce4dd;border-radius:9px;background:white}.progress{height:7px;background:#dce4dd;border-radius:9px;overflow:hidden;margin:12px 0}.progress div{height:100%;background:#155e52;transition:width .2s;width:0}.status{font-size:13px;color:#183d44;line-height:1.5;overflow-wrap:anywhere}.results{display:grid;gap:8px;margin-top:12px}.result{border:1px solid #dce4dd;border-radius:10px;background:#fff;padding:11px;display:flex;gap:8px;align-items:center}.result .name{flex:1;min-width:0;font-size:12px;overflow-wrap:anywhere}.result .name small{display:block;color:#687c7e}.result .btn{padding:7px 10px;min-height:36px;font-size:11px}.error{color:#a44539;font-size:12px;overflow-wrap:anywhere;line-height:1.5}.hidden{display:none!important}.footer{font-size:11px;color:#687c7e;margin:11px 0 0;line-height:1.5}.full{width:100%}@media(max-width:500px){.pane{padding:15px}.head h2{font-size:19px}.list{max-height:220px}.settings{grid-template-columns:1fr 1fr}.btn{font-size:12px;padding:9px 12px}.result{flex-wrap:wrap}.result .name{flex-basis:100%}}
  </style><div class="overlay" role="dialog" aria-modal="true" aria-label="โหลด Lecture หลายไฟล์"><div class="pane"><div class="head"><div><h2>Study Hub · โหลดหลายไฟล์</h2><p>ดาวน์โหลดจากเซสชัน i-learning ของคุณ แล้วจัดเป็น PDF 9 ช่องในเครื่อง</p></div><button id="close" class="close" aria-label="ปิด">×</button></div><div id="setup"><div class="bar"><input id="search" class="search" placeholder="ค้นหาเลข Lecture หรือชื่อไฟล์"><button id="all" class="btn secondary">เลือกทั้งหมด</button><button id="none" class="btn secondary">ยกเลิกทั้งหมด</button></div><div class="stats"><span id="selected">0 ไฟล์ที่เลือก</span><span id="found"></span></div><div id="list" class="list"></div><div class="settings"><label class="field">กระดาษ<select id="orientation"><option value="landscape">A4 แนวนอน · 3 × 3</option><option value="portrait">A4 แนวตั้ง · 3 × 3</option></select></label><label class="field">ระยะขอบ<select id="margin"><option value="12">มาตรฐาน</option><option value="22">กว้างสำหรับจด</option><option value="6">พื้นที่สไลด์สูงสุด</option></select></label><label class="field" style="grid-column:1/-1">ไฟล์ที่ได้<select id="mode"><option value="separate">แยกไฟล์ตาม Lecture</option><option value="combined">รวมทุก Lecture เป็น PDF เดียว (แชร์ง่าย)</option></select></label></div><button id="start" class="btn full" disabled>ดาวน์โหลดและจัด 9 ช่อง</button><p class="footer">แนะนำเลือกครั้งละ 5–15 ไฟล์หากไฟล์ใหญ่ · รองรับ PDF ที่บัญชีของคุณมีสิทธิ์เปิดตามปกติ · ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์ใด ๆ</p></div><div id="work" class="hidden"><div class="progress"><div id="progress"></div></div><div id="status" class="status"></div><button id="cancel" class="btn secondary" style="margin-top:12px">ยกเลิก</button><div id="finished" class="hidden"><div class="bar" style="margin-top:12px"><button id="shareAll" class="btn">แชร์ / เข้า Goodnotes</button><button id="again" class="btn secondary">เลือกไฟล์ใหม่</button></div><div id="results" class="results"></div><div id="errors" class="error" style="margin-top:10px"></div><p class="footer">ถ้าไม่เห็น Goodnotes ในเมนูแชร์ ให้เลือกบันทึกไปยัง Files แล้วนำเข้าจาก Goodnotes หรือเลือกโหมดรวม PDF เดียวเพื่อแชร์ครั้งเดียว</p></div></div></div></div>`;
  document.body.append(host);
  const $ = id => sh.getElementById(id);
  const extraStyle=document.createElement('style');extraStyle.textContent='.group{padding:9px 13px;background:#eaf0ec;font-size:12px;font-weight:750;color:#155e52;line-height:1.4;overflow-wrap:anywhere}.group.fresh{background:#fff0d8;color:#81501b}.result .rename{display:block;width:100%;margin:5px 0;padding:9px;border:1px solid #dce4dd;border-radius:8px;background:#f8faf8;font-size:14px;min-height:40px}.result .name .rename-label{display:block;font-size:11px;font-weight:650;color:#155e52}';sh.append(extraStyle);
  sh.querySelector('.head p').title='Study Hub batch helper v6';
  $('search').placeholder='ค้นหา L2-4, L3, หัวข้อ หรือชื่อไฟล์';
  sh.querySelector('.head p').textContent='ดาวน์โหลดจากเซสชัน i-learning ของคุณ เลือกเก็บไฟล์ต้นฉบับหรือจัด PDF 9 ช่องในเครื่อง';
  sh.querySelector('#setup .footer').textContent='แนะนำเลือกครั้งละ 5–15 ไฟล์หากไฟล์ใหญ่ · โหมดต้นฉบับไม่แก้ไขเนื้อหา · ไฟล์ไม่ถูกส่งขึ้นเซิร์ฟเวอร์ใด ๆ';
  const tight=document.createElement('option');tight.value='0';tight.textContent='ไร้ขอบกระดาษ · ชิดช่อง';$('margin').append(tight);
  const borderField=document.createElement('label');borderField.className='field';borderField.style.gridColumn='1/-1';
  borderField.innerHTML='<span>เส้นขอบสไลด์</span><select id="borderStyle"><option value="none" selected>ไร้เส้นขอบ · สบายตา</option><option value="thin">เส้นขอบบาง</option></select>';
  sh.querySelector('.settings').insertBefore(borderField,$('mode').parentElement);
  const nineUpFields=[...sh.querySelectorAll('.settings .field')];
  const formatField=document.createElement('label');formatField.className='field';formatField.style.gridColumn='1/-1';
  formatField.innerHTML='<span>รูปแบบการดาวน์โหลด</span><select id="format"><option value="original">ไฟล์ต้นฉบับ · ไม่จัดหน้า</option><option value="nineup" selected>จัด PDF 9 ช่อง · 3 × 3</option></select>';
  sh.querySelector('.settings').prepend(formatField);
  const selected = new Set();
  let busy=false, controller=null, outputs=[], failures=[], exportableKeys=new Set(),exportMode='nineup',scanBusy=false,scanMessage='';
  const historyPanel=document.createElement('div');historyPanel.innerHTML=`<div id="historyNotice" class="note" style="padding:11px 13px;background:#ddede6;color:#155e52;border-radius:12px;margin:12px 0;font-weight:650"></div><div class="bar" style="margin:8px 0"><select id="historyFilter" class="search" aria-label="ตัวกรองประวัติการดาวน์โหลด"><option value="pending" selected>ยังไม่โหลด (ตามรูปแบบที่เลือก)</option><option value="new">ไฟล์ใหม่</option><option value="all">ทุกไฟล์</option><option value="done">โหลดแล้ว</option></select><button class="btn secondary" id="selectPending">เลือกที่ยังไม่โหลด</button><button class="btn secondary" id="checkNew">ตรวจไฟล์ใหม่</button></div><div class="bar" style="margin:8px 0"><button class="btn soft" id="markDone" disabled>ทำเครื่องหมายว่าโหลดแล้ว</button><button class="btn secondary" id="unmarkDone" disabled>ยกเลิกเครื่องหมาย</button></div>`;
  $('setup').querySelector('.stats').before(historyPanel);
  function updateHistoryNotice(){const mode=$('format').value,newCount=entries.filter(x=>getRecord(x).isNew).length,done=entries.filter(x=>already(x,mode)).length;const banner=$('historyNotice');banner.style.background=newCount?'#fff1db':'#ddede6';banner.style.color=newCount?'#795021':'#155e52';banner.textContent=`${newCount?`✨ พบ ${newCount} ไฟล์ใหม่หรือเปลี่ยนชื่อจากครั้งก่อน`:`${firstScan?'เริ่มติดตามไฟล์':'ไม่พบไฟล์ใหม่'} · ${entries.length} รายการ`} · โหลดแล้ว ${done} รายการ${scanBusy?' · กำลังตรวจล่าสุด…':scanMessage?' · '+scanMessage:''}${storageOK?'':' · ไม่สามารถบันทึกประวัติข้ามครั้งได้'}`}
  const choose = () => { const original=$('format').value==='original';nineUpFields.forEach(f=>f.classList.toggle('hidden',original));$('selected').textContent = `${selected.size} รายการที่เลือก`; $('start').disabled = !selected.size || selected.size > MAX_SELECTED; $('start').textContent = selected.size > MAX_SELECTED ? `เลือกไม่เกิน ${MAX_SELECTED} รายการต่อครั้ง` : `${original?'ดาวน์โหลดไฟล์ต้นฉบับ':'ดาวน์โหลดและจัด 9 ช่อง'}${selected.size ? ` (${selected.size})` : ''}`;$('markDone').disabled=!selected.size;$('unmarkDone').disabled=!selected.size;updateHistoryNotice(); };
  $('format').onchange=()=>{selected.clear();render()};
  const visibleEntries = () => { const q=$('search').value.trim(),filter=$('historyFilter').value,mode=$('format').value;return entries.filter(x=>matchesSearch(x,q)&&(filter==='all'||(filter==='pending'&&(!already(x,mode)||getRecord(x).isNew))||(filter==='done'&&already(x,mode))||(filter==='new'&&getRecord(x).isNew))).sort(entryOrder); };
  const render = () => {
    const visible=visibleEntries(); $('found').textContent=`แสดง ${visible.length} / ${entries.length} รายการ`; $('list').replaceChildren();
    let lastGroup=null;
    for (const x of visible) {
      const fresh=Boolean(getRecord(x).isNew),group=x.lecture?.label||x.sectionTitle||'เอกสารอื่น ๆ',groupKey=Number(fresh)+'|'+group;
      if(groupKey!==lastGroup){const heading=document.createElement('div');heading.className='group'+(fresh?' fresh':'');heading.textContent=(fresh?'✨ ใหม่ · ':'')+group+(x.lecture&&x.sectionTitle&&normalized(x.sectionTitle).toLowerCase()!==group.toLowerCase()&&!/^lecture\s+\d+(?:\s*-\s*\d+)?$/i.test(normalized(x.sectionTitle))?' · '+x.sectionTitle:'');$('list').append(heading);lastGroup=groupKey}
      const row=document.createElement('div'); row.className='item';
      const check=document.createElement('input'); check.type='checkbox'; check.checked=selected.has(x.href); check.id='shb-'+entries.indexOf(x);
      const label=document.createElement('label'); label.htmlFor=check.id; label.textContent=x.title;
      const kind=document.createElement('small'),r=getRecord(x),mode=$('format').value;const tags=[/\/mod\/folder\//i.test(x.href)?'โฟลเดอร์':(/\.pdf(?:$|[?&#])/i.test(x.href)?'PDF':'ไฟล์จาก Moodle')];if(r.isNew)tags.push('✨ ใหม่');if(r.downloads?.original)tags.push('✓ ต้นฉบับโหลดแล้ว');if(r.downloads?.nineup)tags.push('✓ 9 ช่องโหลดแล้ว');kind.textContent=tags.join(' · ');if(r.isNew)kind.style.color='#a56b1f';else if(already(x,mode))kind.style.color='#155e52';label.append(kind);
      check.onchange=()=>{ if(check.checked)selected.add(x.href);else selected.delete(x.href); choose(); };
      row.append(check,label); $('list').append(row);
    }
    if(!visible.length){const empty=document.createElement('div');empty.className='item';empty.textContent='ไม่พบไฟล์ตามตัวกรองที่เลือก';$('list').append(empty)}choose();
  };
  let searchSwitched=false;
  $('search').oninput=()=>{if($('search').value.trim()&&$('historyFilter').value==='pending'){$('historyFilter').value='all';searchSwitched=true}else if(!$('search').value.trim()&&searchSwitched){$('historyFilter').value='pending';searchSwitched=false}render()}; $('all').onclick=()=>{selected.clear();for(const x of visibleEntries().slice(0,MAX_SELECTED))selected.add(x.href);render()}; $('none').onclick=()=>{selected.clear();render()};
  $('historyFilter').onchange=()=>{searchSwitched=false;selected.clear();render()};$('selectPending').onclick=()=>{searchSwitched=false;$('historyFilter').value='pending';selected.clear();for(const x of visibleEntries().slice(0,MAX_SELECTED))selected.add(x.href);render()};
  function changeMarked(remove=false){const mode=$('format').value;for(const e of entries.filter(x=>selected.has(x.href))){const r=getRecord(e);if(remove)delete r.downloads[mode];else{r.downloads[mode]=Date.now();r.isNew=false}}persistHistory();selected.clear();render()}
  $('markDone').onclick=()=>changeMarked(false);$('unmarkDone').onclick=()=>changeMarked(true);
  async function scanLatest(initial=false){if(scanBusy)return;scanBusy=true;scanMessage='';$('checkNew').disabled=true;updateHistoryNotice();const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);try{const target=safeURL(location.href);const response=await fetch(target,{mode:'same-origin',credentials:'same-origin',cache:'no-store',signal:ctrl.signal});if(!response.ok||!safeURL(response.url)||/\/login\//i.test(response.url))throw Error('ตรวจหน้าคอร์สไม่ได้');const doc=new DOMParser().parseFromString(await response.text(),'text/html'),found=collectEntries(doc,response.url);if(!found.length)throw Error('ไม่พบรายการในหน้าที่ตรวจ');recordEntries(found,initial&&firstScan);const current=new Map(entries.map(e=>[e.key,e]));for(const item of found){if(current.has(item.key)){const previous=current.get(item.key);if(selected.delete(previous.href))selected.add(item.href);Object.assign(previous,{...item,lecture:item.lecture||previous.lecture,sectionTitle:item.sectionTitle||previous.sectionTitle})}else{entries.push(item);current.set(item.key,item)}}scanMessage='ตรวจล่าสุดแล้ว'}catch{scanMessage='ใช้รายการหน้าคอร์สปัจจุบัน'}finally{clearTimeout(timer);scanBusy=false;$('checkNew').disabled=false;render()}}
  $('checkNew').onclick=()=>scanLatest(false);
  $('close').onclick=()=>{if(busy){if(confirm('กำลังประมวลผลอยู่ ต้องการยกเลิกหรือไม่?')){controller?.abort();host.remove()}}else host.remove()};
  $('cancel').onclick=()=>controller?.abort();
  $('again').onclick=()=>{outputs=[];failures=[];selected.clear();$('setup').classList.remove('hidden');$('work').classList.add('hidden');$('finished').classList.add('hidden');$('cancel').classList.remove('hidden');render()};
  function loadPDFLib(){
    if(window.StudyHubPDFLibV3?.PDFDocument)return Promise.resolve(window.StudyHubPDFLibV3);
    return new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=PDF_JS;s.integrity=PDF_SRI;s.crossOrigin='anonymous';const timer=setTimeout(()=>{s.remove();reject(Error('โหลดตัวแปลง PDF นานเกินไป กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'))},20000);s.onload=()=>{clearTimeout(timer);window.StudyHubPDFLibV3?.PDFDocument?resolve(window.StudyHubPDFLibV3):reject(Error('ตัวแปลง PDF เริ่มทำงานไม่ได้ กรุณาอัปเดตตัวช่วย'))};s.onerror=()=>{clearTimeout(timer);reject(Error('โหลดตัวแปลง PDF จาก Study Hub ไม่ได้ กรุณาลองใหม่'))};document.head.append(s)});
  }
  function dispositionName(value){
    if(!value)return '';const encoded=value.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);if(encoded){try{return decodeURIComponent(encoded[1].trim().replace(/^"|"$/g,''))}catch{}}
    return value.match(/filename\s*=\s*"([^"]+)"/i)?.[1]||value.match(/filename\s*=\s*([^;]+)/i)?.[1]?.trim()||'';
  }
  function originalName(response,entry,mime){
    let name=dispositionName(response.headers.get('content-disposition'));
    if(!name){try{const leaf=decodeURIComponent(new URL(response.url).pathname.split('/').pop());if(/\.[a-z0-9]{1,8}$/i.test(leaf)&&!/\.php$/i.test(leaf))name=leaf}catch{}}
    name=String(name||entry.title||'Lecture').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim()||'Lecture';
    const exts={'application/pdf':'.pdf','application/vnd.openxmlformats-officedocument.presentationml.presentation':'.pptx','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'.docx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'.xlsx','application/vnd.ms-powerpoint':'.ppt','application/msword':'.doc','application/vnd.ms-excel':'.xls','application/zip':'.zip','image/jpeg':'.jpg','image/png':'.png'};
    if(!/\.[a-z0-9]{1,8}$/i.test(name)&&exts[mime])name+=exts[mime];
    return name;
  }
  function candidatesInHTML(html,base){
    const doc=new DOMParser().parseFromString(html,'text/html');const found=new Set();
    for(const n of doc.querySelectorAll('a[href],iframe[src],embed[src],object[data]')){
      const raw=n.getAttribute('href')||n.getAttribute('src')||n.getAttribute('data'),href=safeURL(raw,base);
      if(href&&directPDF(href) && !/\/login\//i.test(href))found.add(href);
    }
    return [...found];
  }
  async function resolveResource(entry,signal,visited,depth=0,original=false,entryErrors=[]){
    if(signal.aborted)throw Error('ยกเลิกแล้ว');
    const href=safeURL(entry.href);if(!href||visited.has(href))return [];visited.add(href);
    const response=await fetch(href,{credentials:'same-origin',mode:'same-origin',redirect:'follow',signal});
    if(!response.ok)throw Error(`HTTP ${response.status}`);
    if(!safeURL(response.url)||/\/login\//i.test(response.url))throw Error('เซสชันหมดอายุ กรุณาล็อกอิน SSO ใหม่');
    const type=(response.headers.get('content-type')||'').toLowerCase(),length=Number(response.headers.get('content-length')||0);
    if(length>MAX_FILE)throw Error('ไฟล์ใหญ่กว่า 120 MB กรุณาดาวน์โหลดแยก');
    if(type.includes('text/html')||type.includes('application/xhtml+xml')){
      if(depth>=2)throw Error('ไม่พบไฟล์โดยตรง');
      const html=await response.text();
      const links=candidatesInHTML(html,response.url);
      if(!links.length)throw Error('ไม่พบไฟล์ในหน้านี้ (อาจเป็นลิงก์ภายนอกหรือยังไม่ล็อกอิน)');
      if(links.length>MAX_SELECTED)entryErrors.push(`${entry.title}: โฟลเดอร์มีมากกว่า ${MAX_SELECTED} ไฟล์ ตรวจสอบไฟล์ที่เหลือด้วย`);
      const files=[];
      for(const link of links.slice(0,MAX_SELECTED)){
        try{files.push(...await resolveResource({href:link,title:entry.title},signal,visited,depth+1,original,entryErrors))}catch(err){if(signal.aborted)throw err;entryErrors.push(`${fileLabel(link,entry.title)}: ${err.message||'อ่านไม่ได้'}`)}
      }
      return files;
    }
    const buffer=await response.arrayBuffer();
    if(buffer.byteLength>MAX_FILE)throw Error('ไฟล์ใหญ่กว่า 120 MB กรุณาดาวน์โหลดแยก');
    const header=new TextDecoder().decode(new Uint8Array(buffer.slice(0,1024)));
    if(original){if(/<\s*(?:!doctype\s+html|html\b)/i.test(header))throw Error('เซิร์ฟเวอร์ส่งหน้าเว็บแทนไฟล์');const mime=header.includes('%PDF-')?'application/pdf':(type.split(';')[0]||'application/octet-stream');return [{name:originalName(response,entry,mime),buffer,mime}]}
    if(!header.includes('%PDF-'))throw Error('ไม่ใช่ไฟล์ PDF');
    const filename=basename(dispositionName(response.headers.get('content-disposition'))||fileLabel(response.url,entry.title))+'.pdf';
    return [{name:filename,buffer}];
  }
  async function appendNineUp(lib,doc,input,options,signal){
    const src=await lib.PDFDocument.load(input);const {rgb}=lib;
    const W=options.portrait?595.28:841.89,H=options.portrait?841.89:595.28,m=options.margin,g=m/2,cw=(W-2*m-2*g)/3,ch=(H-2*m-2*g)/3;
    let i=0,page;
    for(const source of src.getPages()){
      if(signal.aborted)throw Error('ยกเลิกแล้ว');
      if(i%9===0)page=doc.addPage([W,H]);
      const pos=i%9,x=m+pos%3*(cw+g),y=H-m-(Math.floor(pos/3)+1)*ch-Math.floor(pos/3)*g;
      const pad=options.border?2:0,e=await doc.embedPage(source),scale=Math.min((cw-2*pad)/e.width,(ch-2*pad)/e.height),w=e.width*scale,h=e.height*scale;
      if(options.border)page.drawRectangle({x,y,width:cw,height:ch,borderWidth:.3,borderColor:rgb(.75,.78,.75)});
      page.drawPage(e,{x:x+(cw-w)/2,y:y+(ch-h)/2,width:w,height:h});
      i++;if(i%9===0)await new Promise(r=>setTimeout(r,0));
    }
    if(!i)throw Error('PDF ไม่มีหน้า');
    return i;
  }
  function status(value,progress){$('status').textContent=value;$('progress').style.width=`${Math.min(100,Math.max(0,progress))}%`}
  function outputFile(bytes,name){return new File([bytes],name,{type:'application/pdf'})}
  function fileForExport(item){
    const [base,ext]=splitName(item.file.name),name=cleanExportName(item.renameBase??base,ext,base);
    return name===item.file.name?item.file:new File([item.file],name,{type:item.file.type,lastModified:item.file.lastModified});
  }
  function saveFile(file){const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),120000)}
  async function shareFiles(files){
    if(!files.length)return false;
    if(navigator.share&&navigator.canShare?.({files})){
      try{await navigator.share({files,title:'Study Hub · Lecture files'});return true}catch(e){if(e.name==='AbortError')return false}
    }
    if(files.length===1){saveFile(files[0]);return true}
    alert('การแชร์หลายไฟล์พร้อมกันไม่รองรับบนเครื่องนี้ กรุณาแชร์หรือบันทึกทีละไฟล์');return false;
  }
  function markExported(items){for(const item of items)item.exported=true;for(const key of exportableKeys){const matching=outputs.filter(o=>o.keys?.includes(key));if(matching.length&&matching.every(o=>o.exported)&&history.items[key]){history.items[key].downloads[exportMode]=Date.now();history.items[key].isNew=false}}persistHistory();renderResults()}
  async function exportItems(items){if(await shareFiles(items.map(fileForExport)))markExported(items)}
  async function start(){
    if(busy||!selected.size||selected.size>MAX_SELECTED)return;
    busy=true;controller=new AbortController();const signal=controller.signal,items=entries.filter(e=>selected.has(e.href)).sort(entryOrder);
    const original=$('format').value==='original',options={portrait:$('orientation').value==='portrait',margin:Number($('margin').value),border:$('borderStyle').value==='thin'},combine=!original&&$('mode').value==='combined';
    outputs=[];failures=[];exportableKeys=new Set();exportMode=original?'original':'nineup';let sourcePages=0,done=0,processedFiles=0;const visited=new Set(),combinedLabels=new Set();const usedNames=new Set();
    const uniqueName=name=>{const [base,ext]=splitName(name);let n=1,candidate=cleanExportName(base,ext,'Lecture');while(usedNames.has(candidate.toLowerCase())){n++;candidate=cleanExportName(base.slice(0,165)+' ('+n+')',ext,'Lecture')}usedNames.add(candidate.toLowerCase());return candidate};
    $('setup').classList.add('hidden');$('work').classList.remove('hidden');$('finished').classList.add('hidden');$('cancel').classList.remove('hidden');status(original?'กำลังเตรียมดาวน์โหลดไฟล์ต้นฉบับ…':'กำลังเตรียมตัวแปลง PDF…',2);
    try{
      const lib=original?null:await loadPDFLib();const merged=combine?await lib.PDFDocument.create():null;
      // Fetch at most 3 resources concurrently; convert each before starting the next batch.
      for(let i=0;i<items.length;i+=3){
        if(signal.aborted)break;
        const chunk=items.slice(i,i+3);status(`กำลังดาวน์โหลด ${i+1}–${i+chunk.length} / ${items.length} รายการ…`,done/items.length*90);
        const jobErrors=chunk.map(()=>[]),fetched=await Promise.allSettled(chunk.map((x,j)=>resolveResource(x,signal,visited,0,original,jobErrors[j])));
        for(let j=0;j<chunk.length;j++){
          if(signal.aborted)break;
          const res=fetched[j],entry=chunk[j],before=processedFiles;let entryFailed=jobErrors[j].length>0;failures.push(...jobErrors[j]);
          if(res.status==='rejected'){entryFailed=true;failures.push(`${entry.title}: ${res.reason?.message||'ดาวน์โหลดไม่ได้'}`)}
          else for(const f of res.value){
            if(signal.aborted)break;
            if(original){const file=new File([f.buffer],uniqueName(lectureName(f.name,entry)),{type:f.mime||'application/octet-stream'});outputs.push({file,original:true,keys:[entry.key]});processedFiles++;f.buffer=null;continue}
            status(`กำลังจัด 9 ช่อง: ${f.name}`,done/items.length*90);
            try{
              // Convert independently first so a corrupt source cannot leave partial pages in the merged output.
              const doc=await lib.PDFDocument.create();const sourceCount=await appendNineUp(lib,doc,f.buffer,options,signal);const pageCount=doc.getPageCount();
              if(combine){const pages=await merged.copyPages(doc,doc.getPageIndices());for(const page of pages)merged.addPage(page);if(entry.lecture)combinedLabels.add(entry.lecture.label)}
              else{const base=basename(lectureName(f.name,entry));const file=outputFile(await doc.save(),uniqueName(base+'-9up.pdf'));outputs.push({file,sourceCount,pageCount,keys:[entry.key]})}
              sourcePages+=sourceCount;processedFiles++;
            }catch(err){entryFailed=true;if(!signal.aborted)failures.push(`${f.name}: ${err.message||'จัดหน้าไม่ได้'}`)}
            f.buffer=null;
          }
          if(!entryFailed&&!signal.aborted&&processedFiles>before)exportableKeys.add(entry.key);
          done++;status(`เสร็จ ${done} / ${items.length} รายการ`,done/items.length*90);
        }
      }
      if(combine&&merged.getPageCount()){const labels=[...combinedLabels].sort((a,b)=>lectureOrder({lecture:lectureInfo(a)},{lecture:lectureInfo(b)}));let prefix='';for(const label of labels){if((prefix+' '+label).length>130){prefix+=' etc';break}prefix+=(prefix?' ':'')+label}const file=outputFile(await merged.save(),(prefix?prefix+' - ':'')+'Lectures-9up.pdf');outputs=[{file,sourceCount:sourcePages,pageCount:merged.getPageCount(),keys:[...exportableKeys]}]}
      status(`${signal.aborted?'ยกเลิกแล้ว · ':''}${original?`ดาวน์โหลดไฟล์ต้นฉบับ ${processedFiles} ไฟล์ พร้อมส่งออก`:`จัดหน้าได้ ${processedFiles} ไฟล์ (${sourcePages} สไลด์) · ${outputs.length} PDF พร้อมส่งออก`}${failures.length?' · '+failures.length+' รายการอ่านไม่ได้':''}`,100);
    }catch(err){status(`ทำงานไม่สำเร็จ: ${err.message||'เกิดข้อผิดพลาด'}`,0)}
    finally{busy=false;$('cancel').classList.add('hidden');$('finished').classList.remove('hidden');renderResults()}
  }
  function renderResults(){
    $('results').replaceChildren();$('shareAll').disabled=!outputs.length;
    for(const item of outputs){
      const row=document.createElement('div');row.className='result';const name=document.createElement('div');name.className='name';
      const [base,ext]=splitName(item.file.name),label=document.createElement('label');label.className='rename-label';label.textContent='ชื่อไฟล์ก่อนส่งออก'+(ext?' ('+ext+')':'');
      const input=document.createElement('input');input.className='rename';input.type='text';input.maxLength=180;input.value=item.renameBase??base;input.placeholder=base;input.spellcheck=false;input.autocomplete='off';input.oninput=()=>{item.renameBase=input.value};input.onblur=()=>{const validName=cleanExportName(input.value,ext,base);item.renameBase=ext?validName.slice(0,-ext.length):validName;input.value=item.renameBase};label.append(input);
      const info=document.createElement('small');info.textContent=`${item.original?'ไฟล์ต้นฉบับ · ไม่ได้ปรับหน้า':`${item.sourceCount} สไลด์ → ${item.pageCount} หน้า`} · ${(item.file.size/1048576).toFixed(1)} MB${item.exported?' · ✓ ส่งออกแล้ว':''}`;name.append(label,info);
      const share=document.createElement('button');share.className='btn soft';share.textContent='แชร์';share.onclick=()=>exportItems([item]);const save=document.createElement('button');save.className='btn secondary';save.textContent='บันทึก';save.onclick=()=>{saveFile(fileForExport(item));markExported([item])};row.append(name,share,save);$('results').append(row)
    }
    $('errors').replaceChildren();for(const error of failures.slice(0,15)){const div=document.createElement('div');div.textContent='• '+error;$('errors').append(div)}if(failures.length>15){const div=document.createElement('div');div.textContent=`และอีก ${failures.length-15} รายการ`;$('errors').append(div)}
  }
  $('start').onclick=start;$('shareAll').onclick=()=>exportItems(outputs);
  render();scanLatest(true);
})();
