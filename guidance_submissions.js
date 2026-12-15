// 교사용 파일 제출 · 관리자 제출 현황 (Cloud Functions 호출만 허용)
import {getApp} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
const project='interview-system-b3b6e';
async function services(){
 let app;
 try{app=getApp('gangilGuidanceCloud');}catch{throw Error('지도 일지 교사 인증 모듈이 준비되지 않았습니다. 페이지를 새로고침해 주세요.');}
 if(app.options.projectId!==project)throw Error('서버 프로젝트 설정이 일치하지 않습니다.');
 const auth=getAuth(app);
 if(typeof auth.authStateReady==='function')await auth.authStateReady();
 if(!auth.currentUser)throw Error('교사 Google 로그인이 필요합니다. 화면 오른쪽 위에서 교사 로그인을 진행하세요.');
 // 제출 요청과 지도 일지 기록은 반드시 동일한 Firebase Auth 인스턴스를 이용합니다.
 await auth.currentUser.getIdToken();
 return getFunctions(app,'asia-northeast3');
}
async function call(name,payload){
 try{return (await httpsCallable(await services(),name,{timeout:90000})(payload)).data;}
 catch(e){
  const code=String(e?.code||'');
  if(/not-found/.test(code))throw Error('파일 제출 서버 기능이 배포되지 않았거나 지역 설정이 다릅니다. 관리자에게 서버 배포 확인을 요청하세요.');
  if(/unauthenticated/.test(code))throw Error('서버에서 교사 인증을 확인하지 못했습니다. 다시 로그인한 뒤 제출하세요.');
  if(/permission-denied/.test(code))throw Error('서버에서 자료 제출 권한을 거부했습니다. 교사 승인 정보와 서버 접근 권한을 확인하세요.');
  if(/internal/.test(code))throw Error('서버 내부 오류입니다 (functions/internal). 로그인은 통과했을 수 있습니다. Firebase Functions 로그에서 uploadGuidanceDocument 오류를 확인해야 합니다.');
  if(/unavailable/.test(code))throw Error('파일 제출 서버에 연결할 수 없습니다. 서버 배포 및 네트워크 상태를 확인하세요. ('+code+')');
  throw e;
 }
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title={work:'교사 근무상황표',other:'다른 지도 일지'};
const label=x=>x?.status==='submitted'?(x.count!=null?'제출 '+x.count+'건':'제출 완료'):x?.status==='none'?'해당 없음':'미제출';
let busy=false;
function mark(type,state,message){
 const node=document.getElementById('gsstate-'+type),zone=document.querySelector('.gs-dropzone[data-drop="'+type+'"]'),feedback=document.getElementById('gsfeedback-'+type);
 if(node){node.dataset.state=state;node.textContent=({empty:'○ 미제출',pending:'◷ 업로드 대기',uploading:'↻ 서버 전송 중',success:'✓ 업로드 완료',none:'✓ 해당 없음',error:'! 업로드 실패'})[state]||state;}
 if(zone){zone.classList.toggle('gs-success',state==='success'||state==='none');zone.classList.toggle('gs-pending',state==='pending'||state==='uploading');zone.classList.toggle('gs-error',state==='error');}
 if(feedback){feedback.textContent=message||'';feedback.dataset.state=state;feedback.setAttribute('role',state==='error'?'alert':'status');}
}
function applyServer(type,entry){
 if(type==='other'&&document.getElementById('gsNoOtherCheck')?.checked){mark(type,'pending','');return;}
 const state=entry?.status==='submitted'?'success':entry?.status==='none'?'none':'empty';
 const selected=!!document.getElementById('gsfile-'+type)?.files?.length;
 if(!selected){
   const fileName=state==='success'?String(entry?.fileName||''):'';
   window.gangilDocumentPreview?.(type,fileName?[fileName]:[]);
   const node=document.getElementById('gsselected-'+type);
   if(node)node.textContent=state==='success'?(fileName||'서버에 제출된 파일')+(entry?.count>1?' 외 '+(entry.count-1)+'개':''):state==='none'?'다른 지도 일지 없음':'선택된 파일 없음';
 }
 if(selected && state!=='success')return;
 const suffix=entry?.count!=null?' · '+entry.count+'건 서버 기록 확인':'';
 if(selected && state==='success'){mark(type,'pending','새 파일 제출 대기');return;}
 mark(type,state,state==='success'?(entry?.count!=null?entry.count+'건 제출 확인':'서버 제출 확인'):'');
}
async function sendSelected(type,files,statusEl){
 let count=0;
 for(const file of files){
  if(statusEl)statusEl.textContent=`${title[type]} · ${files.length}개 중 ${count+1}번째 전송 중…`;
  const bytes=new Uint8Array(await file.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  await call('uploadGuidanceDocument',{type,name:file.name,base64:btoa(binary)});
  count++;
 }
 return count;
}
window.gangilSubmissions={
 async submitAll(){
  if(busy)return;
  const statusEl=document.getElementById('gs-sub-status');
  const button=document.getElementById('gsSubmitAllButton');
  const picked={work:[...(document.getElementById('gsfile-work')?.files||[])],other:[...(document.getElementById('gsfile-other')?.files||[])]};
  const types=Object.keys(picked).filter(type=>picked[type].length);
  const noneBox=document.getElementById('gsNoOtherCheck');
  const declareNone=!!noneBox?.checked;
  if(declareNone&&picked.other.length){mark('other','error','다른 지도 일지 파일과 해당 없음을 함께 제출할 수 없습니다.');return;}
  if(!types.length&&!declareNone){if(statusEl)statusEl.textContent='제출할 파일을 먼저 선택하세요. 기타 지도 활동이 없다면 해당 없음을 선택할 수 있습니다.';return;}
  const formats={work:/\.(xlsx|xls|csv)$/i,other:/\.(hwp|hwpx|pdf)$/i};
  for(const type of types){
   if(type==='work'&&picked[type].length!==1){mark(type,'error','근무상황표는 하나만 선택할 수 있습니다.');return;}
   for(const file of picked[type]){
    if(!file.size||file.size>5*1024*1024||!formats[type].test(file.name)){
     mark(type,'error','지원하지 않는 파일 또는 5MB 초과 파일입니다: '+file.name);return;
    }
   }
  }
  const summary=types.map(t=>title[t]+' '+picked[t].length+'개');
  if(declareNone)summary.push('다른 지도 일지 해당 없음 (기존 기타 제출 목록이 있다면 해당 없음으로 대체됨)');
  if(!confirm(summary.join(' · ')+'을 서버에 제출하시겠습니까?'))return;
  busy=true;if(button)button.disabled=true;if(noneBox)noneBox.disabled=true;
  const controls=[...document.querySelectorAll('.gw-submission input[type=file],.gs-file-actions button')];controls.forEach(c=>c.disabled=true);
  const completed=[];
  try{
   for(const type of types){
    mark(type,'uploading','서버에 제출하고 있습니다. 완료 전에는 화면을 닫지 마세요.');
    try{
      const count=await sendSelected(type,picked[type],statusEl);
      completed.push(type);
      const input=document.getElementById('gsfile-'+type);if(input)input.value='';
      const selected=document.getElementById('gsselected-'+type);if(selected)selected.textContent=picked[type].map(f=>f.name).join(', ');
      window.gangilDocumentPreview?.(type,picked[type].map(f=>f.name));
      mark(type,'success',count+'개 파일의 서버 저장 응답을 받았습니다. 제출 상태를 확인합니다.');
    }catch(e){
      mark(type,'error','제출 실패: '+(e.message||e)+'. 일부 파일이 저장되었을 수 있습니다.');
      throw e;
    }
   }
   if(declareNone){
    mark('other','uploading','해당 없음 등록 중…');
    try{await call('declareNoOtherGuidance',{confirm:true});if(noneBox)noneBox.checked=false;mark('other','none','서버 등록 확인');}
    catch(e){mark('other','error','해당 없음 등록 실패: '+(e.message||e));throw e;}
   }
   if(statusEl)statusEl.textContent='서버 저장 요청이 끝났습니다. 제출 상태를 확인합니다.';
   await this.refresh(false);
  }catch(e){
   if(statusEl)statusEl.textContent='서버 제출에 실패했습니다: '+(e.message||e)+'. 앞서 성공한 항목은 서버에 남아 있을 수 있습니다. 제출 현황을 확인하세요.';
  }finally{busy=false;if(button)button.disabled=false;if(noneBox)noneBox.disabled=false;controls.forEach(c=>c.disabled=false);}
 },
 async noOther(){if(!confirm('해당 운영 기간에 겹칠 수 있는 다른 방과후 지도 일지가 없음을 확인하셨습니까?'))return;try{await call('declareNoOtherGuidance',{confirm:true});mark('other','none','기타 지도 활동 해당 없음이 서버에 등록되었습니다.');await this.refresh(false);}catch(e){mark('other','error','해당 없음 등록 실패: '+(e.message||e));}},
 async refresh(all){
  if(!all)void mountOvertime();
  try{const data=await call('getGuidanceSubmissionStatus',{all:!!all});const rows=data.rows||[];
   const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(!el)return;
   if(all){el.innerHTML=`<p class="opg-muted">승인 교사 ${rows.length}명 · 제출 현황만 표시 (일정 충돌 검사 아님)</p><div class="opg-tablewrap"><table><thead><tr><th>교사</th><th>근무상황표</th><th>기타 일지</th><th>제출</th></tr></thead><tbody>${rows.map(r=>{const complete=[r.work?.status==='submitted',r.other?.status==='submitted'||r.other?.status==='none'].every(Boolean);return `<tr><td>${esc(r.name)}</td><td>${esc(label(r.work))}</td><td>${esc(label(r.other))}</td><td>${complete?'필수 자료 확인':'미완료'}</td></tr>`;}).join('')}</tbody></table></div><p class="opg-info">필수 자료 확인은 파일 접수 상태만 뜻합니다. 면접 지도 기록은 프로그램에서 작성하므로 별도 파일 제출은 선택 사항입니다. 각 파일의 파싱 성공, 실제 지도 사실, 교사 2명·학생의 출결 및 일정 충돌은 아직 검증되지 않았습니다. 공식 인쇄 승인으로 사용하지 마세요.</p>`;}
   else{const r=rows[0]||{};el.innerHTML=`근무상황표: ${esc(label(r.work))} · 기타 일지: ${esc(label(r.other))}`;['work','other'].forEach(t=>applyServer(t,r[t]));}
  }catch(e){const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(el)el.textContent='조회 실패: '+(e.message||e);}
 }
};

// Step 2: administrator dashboard / teacher self status. No cached private file contents.
const gsdDone=r=>r.work?.status==='submitted'&&['submitted','none'].includes(r.other?.status)&&r.overtime?.submitted===true;
const gsdStarted=r=>[r.work?.status,r.other?.status,r.overtime?.submitted?'submitted':''].some(x=>['submitted','none','needs-check'].includes(x));
const gsdStatus=r=>gsdDone(r)?'done':gsdStarted(r)?'partial':'missing';
const gsdDate=v=>{const d=new Date(v||'');return Number.isNaN(d.getTime())?'일시 확인 필요':new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(d);};
const gsdSize=n=>n>=1048576?(n/1048576).toFixed(2)+' MB':Math.max(1,Math.round(n/1024))+' KB';
function gsdCell(r,type){const x=r[type]||{};if(x.status==='none')return '<span class="gsd-none">해당 없음</span>';if(x.status==='needs-check')return '<span class="gsd-amber">확인 필요</span>';if(x.status!=='submitted')return '<span class="gsd-dash" aria-label="미제출">–</span>';return `<span class="gsd-status gsd-green">✓ ${Number(x.count)||0}건</span>`;}
function gsdRowState(r){return gsdDone(r)?'<span class="gsd-status gsd-green">✓ 완료</span>':gsdStarted(r)?'<span class="gsd-status gsd-amber">일부 제출</span>':'<span class="gsd-dash" aria-label="미제출">–</span>';}
window.gangilSubmissions.mountDashboard=function(panel,participants=[]){
 if(!panel?.isConnected||panel.dataset.mounted)return;
 panel.dataset.mounted='1';const all=panel.dataset.scope==='all',content=panel.querySelector('#gsd-content'),refresh=panel.querySelector('[data-gsd-refresh]');
 let rows=[],filter='all',generation=0,detail=null;
 let auth;try{auth=getAuth(getApp('gangilGuidanceCloud'));}catch{content.textContent='교사 인증 모듈을 불러오지 못했습니다. 페이지를 새로고침해 주세요.';return;}const owner=auth.currentUser?.uid;if(!owner){content.textContent='교사 로그인이 필요합니다. 다시 로그인해 주세요.';return;}
 const alive=()=>panel.isConnected&&!!owner&&auth.currentUser?.uid===owner;
 const filters=()=>[['all','전체',rows.length],['done','완료',rows.filter(gsdDone).length],['partial','일부 제출',rows.filter(r=>gsdStatus(r)==='partial').length],['missing','미제출',rows.filter(r=>gsdStatus(r)==='missing').length]];
 function draw(){if(!alive())return;
  if(!all){const r=rows[0];if(!r){content.innerHTML='<p class="gsd-error">본인 제출 정보를 확인할 수 없습니다.</p>';return;}
   content.innerHTML=`<div class="gsd-self">${['work','other'].map(t=>`<div class="gsd-self-card"><h3>${title[t]}</h3>${gsdCell(r,t)}<p class="gsd-note">${r[t]?.status==='submitted'?'제출 일시: '+esc(gsdDate(r[t].updatedAt)):r[t]?.status==='none'?'다른 지도 활동 없음으로 등록됨':'자료 제출 상태를 확인하세요.'}</p></div>`).join('')}</div><div id="gsd-details"></div><div class="gsd-wait"><i class="fa-solid ${gsdDone(r)?'fa-clock':'fa-file-arrow-up'}" aria-hidden="true"></i><h3>${gsdDone(r)?'관리자 검토 대기 중':'자료 제출이 필요합니다'}</h3><p class="gsd-note">${gsdDone(r)?'필수 자료가 접수되었습니다. 일정 검토 결과 기능은 아직 연결 전입니다.':'1단계에서 남은 자료를 제출해 주세요.'}</p>${gsdDone(r)?'':'<button type="button" class="gsd-action" data-gsd-go>자료 제출로 이동</button>'}</div>`;
  }else{
   const n=rows.length,done=rows.filter(gsdDone).length,part=rows.filter(r=>gsdStatus(r)==='partial').length,missing=n-done-part,pct=n?Math.round(done/n*100):0;
   const actual=[...new Set(participants.map(x=>String(x).trim()).filter(x=>x&&!/^(미배정|미정|-)$/.test(x)))];
   const counts=new Map();for(const r of rows)counts.set(r.name,(counts.get(r.name)||0)+1);
   const duplicates=[...counts].filter(([,v])=>v>1).map(([k])=>k||'이름 없음'),unregistered=actual.filter(x=>!counts.has(x)),unassigned=actual.length?rows.filter(x=>!actual.includes(x.name)).map(x=>x.name):[];
   const warnings=[duplicates.length?'동일 이름 계정 확인: '+duplicates.join(', '):'',unregistered.length?'예약 명단 중 승인 계정 미확인: '+unregistered.join(', '):'',unassigned.length?'예약 명단에서 이름 미확인: '+[...new Set(unassigned)].join(', '):''].filter(Boolean);
   const metrics=[['전체 교사 계정',n,'fa-users',''],['제출 완료',done,'fa-file-circle-check','gsd-green'],['일부 제출',part,'fa-file-circle-exclamation','gsd-amber'],['미제출',missing,'fa-file-circle-xmark','gsd-pink']];
   const visible=rows.filter(r=>filter==='all'||gsdStatus(r)===filter);
   content.innerHTML=`<div class="gsd-metrics">${metrics.map(([l,v,ic,c])=>`<div class="gsd-metric"><div class="gsd-metric-label">${l}<i class="fa-solid ${ic} ${c}" aria-hidden="true"></i></div><strong class="${c}">${v}<small>명</small></strong></div>`).join('')}</div><div class="gsd-progress"><div class="gsd-progress-head">전체 자료 제출률<strong>${pct}%</strong></div><div class="gsd-bar" role="progressbar" aria-label="자료 제출률" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div><p class="gsd-note">승인 계정 ${n}개 중 ${done}개 필수 자료 접수 완료${actual.length?' · 예약 담당 교사 이름 '+actual.length+'명':''}</p></div>${warnings.length?`<div class="gsd-alert">${warnings.map(esc).join('<br>')}<br>동명이인·복수 계정은 자동 병합하지 않습니다. 실제 참여 교사 명단과 대조해 주세요.</div>`:''}<div class="gsd-filters" aria-label="제출 상태 필터">${filters().map(([k,l,v])=>`<button type="button" data-gsd-filter="${k}" aria-pressed="${filter===k}">${l} ${v}</button>`).join('')}</div><table class="gsd-table"><thead><tr><th scope="col">교사명</th><th scope="col">근무상황표</th><th scope="col">다른 지도 일지</th><th scope="col">시간외근무</th><th scope="col">상태</th></tr></thead><tbody>${visible.length?visible.map(r=>`<tr><td class="gsd-name">${esc(r.name)}${counts.get(r.name)>1?' <small class="gsd-amber">(중복 이름)</small>':''}</td><td>${gsdCell(r,'work')}</td><td>${gsdCell(r,'other')}</td><td>${r.overtime?.submitted?'제출 완료':'–'}</td><td>${gsdRowState(r)}</td></tr>`).join(''):'<tr><td colspan="5" class="gsd-empty">해당하는 교사가 없습니다.</td></tr>'}</tbody></table><div id="gsd-details"></div><div class="gsd-footer"><p class="gsd-note">– 미제출 · 원본 열람 및 다운로드 불가 · 접수 상태는 일정 검증 결과가 아닙니다.</p><button class="gsd-verify" type="button" disabled><i class="fa-solid fa-lock" aria-hidden="true"></i> 전체 자료 검증 시작</button><p class="gsd-note">3단계 검증 엔진 연결 후 활성화</p></div>`;
  }

 }
 async function load(){const g=++generation;detail=null;refresh.disabled=true;content.innerHTML='<p class="gsd-note">서버에서 제출 현황을 확인하는 중입니다…</p>';try{const [d,ot]=await Promise.all([call('getGuidanceSubmissionDashboard',{all}),call('getGuidanceOvertimeStatus',{all})]);for(const r of d.rows||[])r.overtime=ot.rows.find(x=>x.uid===r.uid)||{};if(!alive()||g!==generation)return;rows=(d.rows||[]).sort((a,b)=>String(a.name).localeCompare(String(b.name),'ko')||String(a.uid).localeCompare(String(b.uid)));draw();}catch(e){if(alive()&&g===generation)content.innerHTML=`<p class="gsd-error">조회 실패: ${esc(e.message||e)}<br>새 서버 함수 배포 여부를 확인하고 다시 조회해 주세요.</p>`;}finally{if(alive()&&g===generation)refresh.disabled=false;}}
 panel.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||!alive())return;if(b.hasAttribute('data-gsd-refresh')){void load();return;}if(b.dataset.gsdFilter){filter=b.dataset.gsdFilter;detail=null;draw();return;}if(b.hasAttribute('data-gsd-go'))window.setGuidanceStep?.(1);});
 void load();
};

// Role mutation uses a dedicated authenticated callable, never a client-side role write.
window.gangilSubmissions.promoteAdmin=(uid,email)=>call('promoteGuidanceAdmin',{uid,email});
window.gangilSubmissions.mountReview=function(panel){
 if(!panel?.isConnected||panel.dataset.reviewMounted)return;
 panel.dataset.reviewMounted='1';
 const out=panel.querySelector('[data-results]'),btn=panel.querySelector('[data-review]');
 if(!out||!btn)return;
 let rows=[],daily=[],filter='all',selected=null,generation=0;
 const auth=getAuth(getApp('gangilGuidanceCloud')),uid=auth.currentUser?.uid;
 const alive=()=>panel.isConnected&&!!uid&&auth.currentUser?.uid===uid;
 const labels={ok:'충돌 없음',bad:'일정 충돌',wait:'확인 필요'};
 const kinds=['A','B','attendance','other','limit'];
 const names=['교사 A 근무·시간외','교사 B 근무·시간외','학생 출결','기타 지도 일지','일일 한도'];
 const list=(r,k)=>Array.isArray(r[k])?r[k].filter(x=>typeof x==='string'):[];
 function state(r,kind){
  const issues=list(r,'issues'),pending=list(r,'pending');
  const match=s=>kind==='A'?/교사 A (근무|시간외근무)/.test(s):kind==='B'?/교사 B (근무|시간외근무)/.test(s):kind==='attendance'?/학생.*출결|미래 출결/.test(s):kind==='limit'?/일일 지도 한도/.test(s):/기타 지도/.test(s);
  const bad=issues.filter(match),wait=pending.filter(match);
  if(kind==='A'||kind==='B'){
   wait.push(...pending.filter(s=>/근무상황표 조회 기간/.test(s)));
   if(!(r.teachers||[])[kind==='A'?0:1])wait.push('담당 교사 확인 필요');
  }
  if((kind==='other'||kind==='limit')&&!wait.length&&!bad.length&&!(r.teachers||[]).every(n=>daily.some(d=>d.name===n&&d.date===r.date&&d.complete)))wait.push('전체 기타 지도 자료 확인 필요');
  // Server currently supports the full time comparison only for periods 6–8.
  if(!r.date||![6,7,8,9,10].includes(Number(r.period)))wait.push('예약 일시 확인 필요');
  if(!Array.isArray(r.issues)||!Array.isArray(r.pending))wait.push('서버 검토 결과 확인 필요');
  return {status:bad.length?'bad':wait.length?'wait':'ok',reasons:[...new Set([...bad,...wait])]};
 }
 const isBad=r=>list(r,'issues').length>0;
 const short=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')?d.slice(5).replace('-','/'):d||'확인 필요';
 const overall=r=>({status:isBad(r)?'bad':'wait',reasons:[...new Set([...list(r,'issues'),...list(r,'pending'),'실제 지도 실시 확인 필요'])]});
 const icon=k=>`<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">${k==='ok'?'<circle cx="10" cy="10" r="9" fill="currentColor"/><path d="m5.7 10 2.8 2.8 5.7-6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>':`<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/>${k==='bad'?'<path d="m7 7 6 6m0-6-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>':'<path d="M10 5.5v5.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="13.6" r=".95" fill="currentColor"/>'}`}</svg>`;
 const css=`<style>
 #gs-review .gr-metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-bottom:12px}
 #gs-review .gr-metric{padding:12px 15px;text-align:left;background:#fff;border:1px solid #e7e7e7;border-radius:10px;color:#4b4b4b;min-width:0;font-size:14px}
 #gs-review .gr-metric strong{display:block;font-size:25px;font-weight:750;line-height:1.3;margin-top:4px;font-variant-numeric:tabular-nums;color:#252525}
 #gs-review .gr-metric[data-gr-filter=limit] strong,#gs-review .gr-metric[data-gr-filter=conflict] strong{color:#d64245}#gs-review .gr-metric[data-gr-filter=pending] strong{color:#b27c21}#gs-review .gr-metric[data-gr-filter=done] strong{color:#19804d}
 #gs-review .gr-metric[aria-pressed=true]{background:#fafafa;border-color:#d7d7d7}#gs-review .gr-metric:hover{background:#fafafa}
 #gs-review .gr-table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:14px;color:#2b2b2b}
 #gs-review .gr-table th,#gs-review .gr-table td{padding:8px 4px;text-align:center;border-bottom:1px solid #ededed;vertical-align:middle;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 #gs-review .gr-table th{background:white;font-size:13px;font-weight:650;color:#343434}#gs-review .gr-table tbody tr{height:46px}#gs-review .gr-table tbody tr:hover{background:#fcfafb}
 #gs-review .gr-mark{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:0;border-radius:50%;padding:0;vertical-align:middle;background:transparent;cursor:pointer}#gs-review .gr-mark:hover{background:#f4f4f4}
 #gs-review .gr-ok{color:#107744}#gs-review .gr-bad{color:#d44343}#gs-review .gr-wait{color:#a26023}
 #gs-review .gr-result{border:0;background:none;font-size:13px;font-weight:650;white-space:nowrap;padding:4px;cursor:pointer}#gs-review .gr-result:hover{text-decoration:underline}
 #gs-review .gr-legend{display:flex;justify-content:center;align-items:center;gap:18px;flex-wrap:wrap;font-size:13px;margin:18px 0 12px;color:#535353}#gs-review .gr-legend span{display:inline-flex;align-items:center;gap:5px}
 #gs-review .gr-detail{border:1px solid #e3e3e3;border-radius:10px;padding:16px 18px;margin-top:12px;scroll-margin:14px;background:white}#gs-review .gr-detail[hidden]{display:none!important}#gs-review .gr-detail-head{display:flex;align-items:center;justify-content:space-between;gap:10px}#gs-review .gr-detail h3{font-size:17px;font-weight:700;margin:0}#gs-review .gr-detail ul{padding-left:18px;margin:9px 0;list-style:disc;overflow-wrap:anywhere}#gs-review .gr-close{border:0;background:none;font-size:21px;color:#777;padding:0 5px;cursor:pointer}#gs-review .gr-wrap{overflow-x:auto}#gs-review .gr-table{min-width:620px}#gs-review .gr-empty{padding:20px}
 @media(max-width:650px){#gs-review .gr-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#gs-review .gr-metric{padding:10px}}
 #gs-my-review dialog.je-edit{position:fixed;inset:0;margin:auto;width:min(820px,94vw);max-height:90vh;overflow:auto;background:white;color:#29282a;box-shadow:0 16px 60px #0003;z-index:9999}#gs-my-review dialog::backdrop{background:#20202b66}#gs-my-review .je-datefix{background:#fff0f2;color:#a32a35;border:0;border-radius:5px;padding:6px;cursor:pointer}#gs-my-review .je-schedule{margin:16px 0}#gs-my-review .je-slot{width:100%;padding:7px;border:0;border-radius:5px;cursor:pointer;font-size:18px}#gs-my-review .je-slot.bad{background:#fcebed;color:#b42e3a}#gs-my-review .je-slot.good{background:#e8f5ed;color:#17734e}#gs-my-review .je-slot.pending{background:#fff5dd;color:#9b611d}#gs-my-review .je-check{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #eee;font-size:13px}#gs-my-review .je-check .pending{color:#9b611d}#gs-my-review .je-check .good{color:#17734e}
 </style>`;
 function draw(){
  if(!alive())return;
  const n=rows.filter(isBad).length;const over=r=>list(r,'issues').some(s=>s.includes('일일 지도 한도 초과'));const exceeded=rows.filter(over).length;
  const visible=rows.map((r,i)=>({r,i})).filter(({r})=>filter==='all'||filter==='conflict'&&isBad(r)||filter==='pending'&&!isBad(r)||filter==='limit'&&over(r));
  out.innerHTML=css+`<div class="gr-metrics">${[['all','전체',rows.length],['conflict','일정 충돌',n],['pending','확인 필요',rows.length-n],['limit','한도 초과',exceeded],['done','검증 완료',0]].map(([k,l,v])=>`<button type="button" class="gr-metric" data-gr-filter="${k}" aria-pressed="${filter===k}">${l}<strong>${v}</strong></button>`).join('')}</div><p class="gsd-note">예약 기준 사전 검토 · 학생 출결 연동 · 기타 일지 HWPX 분석 · 실제 실시 확인은 별도 필요</p><div class="gr-wrap"><table class="gr-table"><colgroup>${[8,6,18,15,15,9,10,9,10].map(w=>`<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${['날짜','교시','학생','교사 A','교사 B','출결','기타 일지','일일 한도','결과'].map(x=>`<th scope="col">${x}</th>`).join('')}</tr></thead><tbody>${visible.length?visible.map(({r,i})=>`<tr><td title="${esc(r.date)}">${esc(short(r.date))}</td><td>${esc(r.period)}</td><td title="${esc(r.num+' '+r.student)}">${esc(r.num)} ${esc(r.student)}</td>${kinds.map((k,j)=>{const s=state(r,k),name=j<2?(r.teachers||[])[j]||'미배정':'';return `<td>${name?`<span title="${esc(name)}">${esc(name)}</span> `:''}<button type="button" class="gr-mark gr-${s.status}" data-gr-row="${i}" data-gr-kind="${j}" aria-label="${names[j]}: ${labels[s.status]}" title="${labels[s.status]}">${icon(s.status)}</button></td>`;}).join('')}<td><button type="button" class="gr-result gr-${isBad(r)?'bad':'wait'}" data-gr-row="${i}" data-gr-kind="5" title="전체 확인 사항 (예약 중복 포함)">${over(r)?'한도 초과':isBad(r)?'충돌':'확인 필요'}</button></td></tr>`).join(''):'<tr><td colspan="9" class="gr-empty">해당 일정이 없습니다.</td></tr>'}</tbody></table></div><div class="gr-legend">${Object.keys(labels).map(k=>`<span><span class="gr-${k}">${icon(k)}</span>${labels[k]}</span>`).join('')}</div><section class="gr-detail" data-gr-detail hidden tabindex="-1" aria-live="polite"></section><section class="gr-detail"><h3>교사별 일일 한도 및 기타 일정 확인</h3><p class="gsd-note">모의면접 예약 기준 · 기타 일지에만 있는 날짜 포함 · 미분석 자료는 확인 필요</p><div class="gr-wrap"><table class="gr-table"><thead><tr>${['날짜','교사','모의면접','기타 확인','합계','검토'].map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${daily.filter(d=>d.status==='bad'||d.overlap).map(d=>`<tr><td>${esc(short(d.date))}</td><td>${esc(d.name)}</td><td>${esc(d.interview)}</td><td>${esc(d.other)}</td><td>${esc(d.total)}${d.complete?'':' 이상'}</td><td class="gr-bad">${d.status==='bad'?'한도 초과':''}${d.overlap?' 시간 중복':''}</td></tr>`).join('')||'<tr><td colspan="6">보고된 초과·중복 없음 (미분석 자료 제외)</td></tr>'}</tbody></table></div></section>`;
 }
 out.onclick=e=>{
  const b=e.target.closest('button');if(!b||!alive())return;
  if(b.dataset.grFilter){filter=b.dataset.grFilter;selected=null;draw();return;}
  const d=out.querySelector('[data-gr-detail]');
  if(b.hasAttribute('data-gr-close')){d.hidden=true;selected?.focus();selected=null;return;}
  if(b.dataset.grRow===undefined)return;
  const r=rows[Number(b.dataset.grRow)],j=Number(b.dataset.grKind);if(!r||!d||j<0||j>5)return;
  const s=j===5?overall(r):state(r,kinds[j]);selected=b;
  const title=j===5?'전체 확인 사항':names[j];
  d.innerHTML=`<div class="gr-detail-head"><h3>${esc(r.student)} · ${esc(title)}</h3><button type="button" class="gr-close" data-gr-close aria-label="상세 닫기">×</button></div><p class="gsd-note">${esc(r.date)} · ${esc(r.period)}교시</p><p class="gr-${s.status}" style="font-weight:650;margin-top:6px">${labels[s.status]}</p><ul>${(s.reasons.length?s.reasons:['서버 결과에서 해당 항목의 충돌 또는 확인 요청이 보고되지 않았습니다.']).map(x=>`<li>${esc(x)}</li>`).join('')}</ul><p class="gsd-note">원본 자료 및 개인 사유는 공개하지 않습니다. 실제 실시 여부는 별도 확인이 필요합니다.</p>`;
  d.hidden=false;d.focus({preventScroll:true});d.scrollIntoView({block:'nearest',behavior:'smooth'});
 };
 const publishBtn=document.createElement('button');publishBtn.type='button';publishBtn.className='gsd-refresh';publishBtn.textContent='검토 결과 전달';publishBtn.style.marginLeft='8px';publishBtn.disabled=true;btn.after(publishBtn);
 publishBtn.onclick=async()=>{if(!alive()||!confirm('최신 자료로 다시 검토하여 승인된 교사에게 본인 확인 사항을 전달합니다. 계속할까요?'))return;btn.disabled=publishBtn.disabled=true;try{const d=await call('reviewGuidanceSchedule',{publish:true});if(!alive())return;rows=d.rows||[];daily=d.daily||[];draw();alert('전달 완료: '+d.delivery.recipientCount+'개 계정 / 담당 계정 확인 필요 '+d.delivery.skipped+'건');}catch(e){if(alive())alert('전달 결과 확인 필요: '+e.message);}finally{if(alive())btn.disabled=publishBtn.disabled=false;}};
 btn.onclick=async()=>{publishBtn.disabled=true;const g=++generation;btn.disabled=true;out.textContent='서버에서 일정 검토 중…';try{const d=await call('reviewGuidanceSchedule',{});if(!alive()||g!==generation)return;rows=Array.isArray(d.rows)?d.rows:[];daily=Array.isArray(d.daily)?d.daily:[];selected=null;draw();publishBtn.disabled=false;}catch(e){if(alive()&&g===generation)out.textContent='검토 실패: '+e.message;}finally{if(alive()&&g===generation)btn.disabled=false;}};
};

window.gangilSubmissions.mountMyReview=async function(panel,getBookings){
 if(!panel?.isConnected)return;
 const auth=getAuth(getApp('gangilGuidanceCloud')),uid=auth.currentUser?.uid;
 const alive=()=>panel.isConnected&&!!uid&&auth.currentUser?.uid===uid;
 let d=null,active=-1,filter='all',busy=false; const edits=new Map(); const undo=[];
 const periodTimes={6:['15:40','16:30'],7:['16:40','17:30'],8:['17:40','18:30'],9:['18:40','19:30'],10:['19:40','20:30']};
 const basicDefault=r=>{if(r.proposal?.basic!=null)return r.proposal.basic; if(r.proposal?.status==='not-held')return '';const direct=[r.univ||r.university,r.dept||r.department];if(direct.every(Boolean))return direct.join(' ')+' 모의면접 지도';const norm=x=>String(x??'').trim();const matches=(getBookings?.()||[]).filter(b=>norm(b.date)===norm(r.date)&&norm(b.period)===norm(r.period)&&norm(b.num)===norm(r.num)&&norm(b.name)===norm(r.student)&&[b.teacher1,b.teacher2].map(norm).includes(norm(d.name))&&[b.teacher1,b.teacher2].map(norm).includes(norm(r.partner)));return matches.length===1&&matches[0].univ&&matches[0].dept?[matches[0].univ,matches[0].dept,'모의면접 지도'].join(' '):'';};
 const baseline=r=>({date:r.proposal?.date??r.date,start:r.proposal?.start??periodTimes[r.period]?.[0]??'',end:r.proposal?.end??periodTimes[r.period]?.[1]??'',basic:basicDefault(r)});
 const changed=(r,draft,k)=>!!draft&&(k===1?['date']:k===2?['start','end']:['basic']).some(key=>Object.hasOwn(draft,key)&&draft[key]!==baseline(r)[key]);
 const reviewReasons=r=>{
  const generic=/^(?:실제 (?:지도 )?실시(?: 여부)? 확인(?: 필요)?|본인 근무상황 확인|공동 담당 일정 확인|일정 충돌)$/;
  const clean=x=>String(x).trim();
  const reasons=[...(Array.isArray(r.issues)?r.issues:[]),...(Array.isArray(r.checks)?r.checks:[])].filter(x=>typeof x==='string').map(clean).filter(x=>x&&!generic.test(x));
  const conflict=r.flags?.other||['self','partner','both'].includes(r.workConflict);
  if(conflict&&!reasons.some(x=>/조퇴|출장|연가|병가|결석|지각|중복|겹침|충돌|공가|휴가/.test(x))){
   const who=r.workConflict==='self'?d.name:r.workConflict==='partner'?r.partner:r.workConflict==='both'?[d.name,r.partner].filter(Boolean).join(' · '):'';
   reasons.unshift(who?who+' 선생님 근무 일정 충돌 (세부 사유 미제공)':'일정 충돌 (세부 사유 미제공)');
  }
  const st=status(r);return [...new Set([...(st&&st!=='일정 충돌'?[st]:[]),...reasons,...(Array.isArray(r.overtimeChecks)?r.overtimeChecks:[])].filter(Boolean))];
 };
 const reviewText=r=>reviewReasons(r).join('\n');
 const status=r=>r.linkWarning||r.stale?'연결 확인':r.decision==='confirmed'?'공동 확인 완료':r.decision==='disputed'?'재확인 요청':r.decision==='waiting'?(r.proposalBy==='self'?'상대 응답 대기':'내 승인 필요'):!r.flags?'검토 재전달 필요':r.workConflict==='partner'?'공동교사 정정 대기':r.flags.other?'일정 충돌':r.flags.limit?'한도 초과':'';
 const color=r=>r.linkWarning||r.stale||r.decision==='disputed'?'bad':r.decision==='confirmed'?'ok':'wait';
 const short=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?x.slice(5).replace('-','/'):x||'—';
 const range=(p,r)=>p?.status==='not-held'?'미실시':p?.start&&p?.end?p.start+'~'+p.end:(periodTimes[r.period]||[]).join('~')||'확인 필요';
 const css=`<style>
 #gs-my-review{color:#29282a;--ink:#a32a35;--pink:#ed326a;--line:#dedbdd;--muted:#777;}
 #gs-my-review .je-top{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:16px}#gs-my-review h2{margin:0;font-size:22px;font-weight:700}#gs-my-review .je-sub{font-size:13px;color:var(--muted);margin:5px 0}
 #gs-my-review .je-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:20px}#gs-my-review .je-metric{border:1px solid var(--line);border-radius:8px;background:#fff;text-align:left;padding:12px 16px;color:#555;cursor:pointer;font-size:13px}#gs-my-review .je-metric strong{display:block;font-size:26px;line-height:1.3;margin-top:5px;color:#252525}#gs-my-review .je-metric[aria-pressed=true]{border-color:var(--pink);background:#fff9fb}#gs-my-review .je-metric[data-filter=todo] strong{color:var(--ink)}#gs-my-review .je-metric[data-filter=waiting] strong{color:#9d6b23}#gs-my-review .je-metric[data-filter=done] strong{color:#18714d}
 #gs-my-review .je-paper{background:#fff;border:1px solid #c8c4c4;box-shadow:0 2px 8px #00000008;border-radius:3px;padding:23px 20px;margin-bottom:18px}#gs-my-review .je-paper h3{text-align:center;font-size:23px;letter-spacing:.05em;margin:5px 0 20px;color:#282426}#gs-my-review .je-meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px;margin-bottom:10px}#gs-my-review .je-wrap{overflow-x:auto}#gs-my-review table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:14px}#gs-my-review .je-log{min-width:760px}#gs-my-review th,#gs-my-review td{border:1px solid #d4d0d0;padding:9px 7px;vertical-align:middle;text-align:center;overflow-wrap:anywhere}#gs-my-review th{background:#f5f3f3;font-weight:650;color:#383438}#gs-my-review .je-log td:nth-child(6){text-align:left}#gs-my-review .je-log td:nth-child(7),#gs-my-review .je-log td:nth-child(7) button{white-space:pre-line}#gs-my-review .je-log tr{min-height:46px}#gs-my-review .je-log tr.je-selected td{background:#fff1f5}#gs-my-review .je-log tr:hover td{background:#fff7fa}#gs-my-review .je-link{font:inherit;border:0;background:transparent;cursor:pointer;line-height:1.3;text-decoration:underline;text-underline-offset:3px;font-size:13px}#gs-my-review .bad{color:#b42e3a}#gs-my-review .wait{color:#9b611d}#gs-my-review .ok{color:#17734e}#gs-my-review .je-muted{color:#777;font-size:12px}
 #gs-my-review .je-edit{border:1px solid #d4b5bd;border-radius:8px;padding:18px;margin-bottom:18px;scroll-margin:15px}#gs-my-review .je-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px}#gs-my-review .je-heading h3{font-size:18px;margin:0;color:var(--ink)}#gs-my-review .je-note{background:#faf5f4;border-left:3px solid #b64b53;padding:10px 12px;margin-bottom:14px;line-height:1.7;font-size:13px}#gs-my-review .je-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}#gs-my-review label.je-field{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:600;color:#444}#gs-my-review .je-span{grid-column:1/-1}#gs-my-review input:not([type=checkbox]),#gs-my-review select,#gs-my-review textarea{box-sizing:border-box;min-width:0;width:100%;border:1px solid #cfcace;background:white;border-radius:5px;padding:9px 10px;font:inherit;font-weight:400;color:#252525}#gs-my-review textarea{resize:vertical;min-height:64px}#gs-my-review .je-consent{display:flex;align-items:flex-start;gap:7px;font-size:13px;margin:12px 0}#gs-my-review .je-consent input{margin-top:3px}#gs-my-review .je-btns{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:12px}#gs-my-review .je-btn{border:1px solid #d1c9cc;border-radius:6px;padding:9px 14px;background:white;color:#444;font-size:14px;cursor:pointer}#gs-my-review .je-btn.primary{background:var(--pink);color:white;border-color:var(--pink)}#gs-my-review .je-btn:disabled{opacity:.5;cursor:not-allowed}#gs-my-review .je-partners{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}#gs-my-review .je-partners>div{padding:10px;background:#f7f5f5;border-radius:6px;font-size:13px}#gs-my-review .je-error{color:#ad2839;font-size:13px;white-space:pre-wrap}#gs-my-review .je-section-title{font-size:17px;margin:18px 0 9px}#gs-my-review .je-edit[hidden]{display:none}#gs-my-review .je-pill{font-size:12px;padding:2px 6px;border-radius:3px;background:#f8f1e8;color:#8a5518;display:inline-block}#gs-my-review .je-personal{padding-top:14px;margin-top:18px;border-top:1px solid #ddd}#gs-my-review .je-actions-message{font-size:13px;margin:8px 0;color:#555}#gs-my-review .je-daily{min-width:440px}
 @media(max-width:800px){#gs-my-review .je-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}#gs-my-review .je-fields{grid-template-columns:repeat(2,minmax(0,1fr))}#gs-my-review .je-paper{padding:12px}#gs-my-review .je-edit{padding:12px}}@media(max-width:460px){#gs-my-review .je-fields{grid-template-columns:1fr}#gs-my-review .je-partners{grid-template-columns:1fr}}
 #gs-my-review dialog.je-edit{position:fixed;inset:0;margin:auto;width:min(820px,94vw);max-height:90vh;overflow:auto;background:white;color:#29282a;box-shadow:0 16px 60px #0003;z-index:9999}#gs-my-review dialog::backdrop{background:#20202b66}#gs-my-review .je-datefix{background:#fff0f2;color:#a32a35;border:0;border-radius:5px;padding:6px;cursor:pointer}#gs-my-review .je-schedule{margin:16px 0}#gs-my-review .je-slot{width:100%;padding:7px;border:0;border-radius:5px;cursor:pointer;font-size:18px}#gs-my-review .je-slot.bad{background:#fcebed;color:#b42e3a}#gs-my-review .je-slot.good{background:#e8f5ed;color:#17734e}#gs-my-review .je-slot.pending{background:#fff5dd;color:#9b611d}#gs-my-review .je-check{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid #eee;font-size:13px}#gs-my-review .je-check .pending{color:#9b611d}#gs-my-review .je-check .good{color:#17734e}
 #gs-my-review .je-dirty{background:#fff2bd!important}#gs-my-review .je-inline{display:flex;flex-direction:column;gap:3px}#gs-my-review .je-inline input,#gs-my-review .je-inline textarea{padding:4px;border:2px solid #418b65;border-radius:2px;font-size:13px} #gs-my-review .je-cell{display:block;width:100%;min-height:28px;border:0;background:transparent;color:inherit;font:inherit;text-align:inherit;cursor:pointer;padding:4px}#gs-my-review .je-log td.je-conflict{background:#fce9eb;color:#a32a35}#gs-my-review .je-log td.je-limit{background:#fff3d4;color:#946319}#gs-my-review .je-log tr:hover td:not(.je-conflict):not(.je-limit),#gs-my-review .je-log tr.je-selected td:not(.je-conflict):not(.je-limit){background:white}#gs-my-review .je-log td{padding:6px}
 </style>`;
 function render(){if(!alive())return;if(!d?.published){panel.innerHTML=css+'<h2>나의 지도 일지 통합 관리</h2><p class="je-sub">아직 전달된 검토 결과가 없습니다. 관리자에게 03단계 검토 결과 전달을 요청하세요.</p>';return;}
 const rs=d.rows||[],waiting=r=>r.decision==='waiting'&&r.proposalBy==='self',done=r=>r.decision==='confirmed'&&!r.stale&&!r.linkWarning;const todo=r=>!waiting(r)&&!done(r);
 const visible=rs.map((r,i)=>({r,i})).filter(({r})=>filter==='all'||filter==='todo'&&todo(r)||filter==='waiting'&&waiting(r)||filter==='done'&&done(r));
 panel.innerHTML=css+`<div class="je-top"><div><h2>나의 지도 일지 통합 관리</h2><p class="je-sub">${esc(d.name)} 선생님 · 예약 기준 사전 검토 · 공동 확인 후에도 최종 검증 필요</p></div><button type="button" class="je-btn" data-je="reload">새로고침</button></div>${d.identityWarning||rs.some(r=>r.linkWarning)?'<p class="je-note">연결되지 않은 일정이 있습니다. 관리자가 03단계 검토 결과를 다시 전달하거나 담당 교사 계정을 확인해야 합니다.</p>':''}<div class="je-metrics">${[['all','전체 일정',rs.length],['todo','내 확인 필요',rs.filter(todo).length],['waiting','공동교사 응답 대기',rs.filter(waiting).length],['done','공동 확인 완료',rs.filter(done).length]].map(([k,l,n])=>`<button type="button" class="je-metric" data-filter="${k}" aria-pressed="${filter===k}">${l}<strong>${n}</strong></button>`).join('')}</div><div class="je-paper"><h3>모의면접 지도 일지</h3><div class="je-meta"><span>지도교사: ${esc(d.name)}</span><span>예약 일정 ${rs.length}건 · 확정 시수 아님</span></div><div class="je-wrap"><table class="je-log"><colgroup>${[5,10,15,14,12,26,18].map(w=>`<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${['차시','실시일','시간','대상','공동교사','지도 내용','검토'].map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${visible.map(({r,i})=>{const draft=edits.get(i);const p=draft?{...r.proposal,...draft}:r.proposal;return `<tr class="${active===i?'je-selected':''}">${[String(i+1),esc(p?.status==='not-held'?'—':short(p?.date||r.date)),esc(range(p,r)),esc(r.num)+'<br>'+esc(r.student),esc(r.partner||'확인 필요'),esc((p?.basic??basicDefault(r))||'미작성')+(r.personal?.content?'<br><span class="je-muted">개별: '+esc(r.personal.content)+'</span>':''),esc(reviewText(r))].map((v,k)=>`<td class="${(k===1||k===2)&&r.flags?.other?'je-conflict':(k===1||k===2)&&r.flags?.limit?'je-limit':''}">${[1,2,5].includes(k)&&!r.linkWarning&&!r.stale&&!d.identityWarning&&r.flags&&r.workConflict!=='partner'?`<button type="button" class="je-cell ${changed(r,draft,k)&&!((k===1||k===2)&&r.flags?.other)?'je-dirty':''}" data-row="${i}" data-col="${k}" aria-label="${i+1}차시 셀 편집">${v||'&nbsp;'}</button>`:k===6?`<button type="button" class="je-cell" data-row="${i}">${v||'확인·정정'}</button>`:v}</td>`).join('')}</tr>`}).join('')||'<tr><td colspan="7">해당 일정이 없습니다.</td></tr>'}</tbody></table></div><p class="je-sub">실시일·시간·지도 내용을 클릭해 임시 수정하세요. 노란색은 미제출 수정입니다. 검토 칸에서 실제 실시 확인 및 공동교사 확인 요청을 완료하세요. 새로고침하면 미제출 수정은 사라집니다.</p></div><dialog class="je-edit" data-je-edit></dialog>`;
 if(active>=0&&rs[active])open(active,false);
 }
 function inline(b){const i=+b.dataset.row,k=+b.dataset.col,r=d.rows[i],p={...r.proposal,...edits.get(i)},tt=periodTimes[r.period]||['',''];const td=b.closest('td');const keys=k===1?['date']:k===2?['start','end']:['basic'];const defaults=baseline(r);const wrap=document.createElement('div');wrap.className='je-inline';const inputs=keys.map(key=>{const x=document.createElement(key==='basic'?'textarea':'input');if(key!=='basic')x.type=key==='date'?'date':'time';else{x.maxLength=500;x.rows=3;}x.value=p[key]??defaults[key]??'';x.setAttribute('aria-label',key);wrap.append(x);return x;});b.replaceWith(wrap);let ended=false;function finish(save,move=0){if(ended)return;if(save&&inputs.some(x=>!x.checkValidity()||x.type!=='textarea'&&!x.value))return;if(save&&k===2&&inputs[0].value>=inputs[1].value){inputs[1].setCustomValidity('종료 시간은 시작 시간 이후여야 합니다.');inputs[1].reportValidity();inputs[1].setCustomValidity('');return;}ended=true;if(save&&keys.some((key,j)=>inputs[j].value!==String(p[key]??defaults[key]??''))){undo.push([i,edits.get(i)]);const next={...edits.get(i)};keys.forEach((key,j)=>{if(inputs[j].value===String(defaults[key]??''))delete next[key];else next[key]=inputs[j].value;});if(Object.keys(next).length)edits.set(i,next);else edits.delete(i);}render();if(move){const bs=[...panel.querySelectorAll('[data-col]')],at=bs.findIndex(x=>+x.dataset.row===i&&+x.dataset.col===k);const next=move===2?bs.find(x=>+x.dataset.row>i&&+x.dataset.col===k):bs[at+move];if(next)inline(next);}}wrap.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();finish(false);}else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish(true,2);}else if(e.key==='Tab'&&(e.shiftKey?e.target===inputs[0]:e.target===inputs.at(-1))){e.preventDefault();finish(true,e.shiftKey?-1:1);}});wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))finish(true);});inputs[0].focus();}
 panel.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.target.matches('input,textarea')&&undo.length){e.preventDefault();const [i,old]=undo.pop();if(old)edits.set(i,old);else edits.delete(i);render();}});
 function open(i,scroll=true){const r=d.rows[i],el=panel.querySelector('[data-je-edit]');if(!r||!el)return;active=i;panel.querySelectorAll('[data-row]').forEach(b=>b.closest('tr').classList.toggle('je-selected',+b.dataset.row===i));const p=edits.has(i)?{...r.proposal,...edits.get(i)}:r.proposal,blocked=r.linkWarning||r.stale||d.identityWarning;const incoming=r.decision==='waiting'&&r.proposalBy==='partner';const tt=periodTimes[r.period]||['',''];
 el.innerHTML=`<div class="je-heading"><h3>${i+1}차시 · 지도 일지 편집</h3><button type="button" class="je-btn" data-je="close">닫기</button></div><div class="je-note">${esc(r.num)} ${esc(r.student)} · 공동교사 ${esc(r.partner||'확인 필요')}<br>기존 예약: ${esc(r.date)} · ${esc(r.period)}교시 (${esc(tt.join('~'))})<br>${esc(reviewReasons(r).join(' · '))}${r.stale?'<br>예약 식별 정보가 변경되어 기존 정정안을 사용할 수 없습니다. 관리자 확인 필요.':''}</div>${blocked?'<p class="je-error">공동교사 연결 확인 전에는 편집할 수 없습니다.</p>':`<div class="je-partners"><div>나의 확인<br><strong>${r.decision==='confirmed'||r.proposalBy==='self'&&r.decision==='waiting'?'확인 완료':incoming?'확인 필요':'작성 가능'}</strong></div><div>${esc(r.partner)} 선생님<br><strong>${r.decision==='confirmed'||incoming?'확인 완료':r.decision==='waiting'?'응답 대기':r.decision==='disputed'?'재확인 요청':'확인 전'}</strong></div></div>${r.reply?`<p class="je-note">재확인 의견: ${esc(r.reply)}</p>`:''}<div class="je-fields"><label class="je-field">실제 실시 여부<select data-f="status"><option value="">선택하세요</option><option value="held" ${p?.status==='held'?'selected':''}>실시</option><option value="not-held" ${p?.status==='not-held'?'selected':''}>미실시</option></select></label><label class="je-field">실제 실시일<input type="date" data-f="date" value="${esc(p?.date||r.date||'')}"/></label><label class="je-field">실제 시작 시간<input type="time" data-f="start" value="${esc(p?.start||tt[0])}"/></label><label class="je-field">실제 종료 시간<input type="time" data-f="end" value="${esc(p?.end||tt[1])}"/></label><label class="je-field je-span">실제 지도 장소<input data-f="place" maxlength="120" value="${esc(p?.place||'')}" placeholder="실제 지도 장소"/></label><label class="je-field je-span">공통 지도 내용<textarea data-f="basic" maxlength="500" placeholder="실제로 지도한 공통 내용을 작성하세요.">${esc(p?.basic??basicDefault(r))}</textarea></label><label class="je-field je-span">실시 확인 및 정정 근거<textarea data-f="reason" maxlength="600" placeholder="실제 실시 기록과 대조한 근거를 작성하세요. 개인적인 사유는 입력하지 마세요.">${esc(p?.reason||'')}</textarea></label></div><label class="je-consent"><input type="checkbox" data-f="attested"/> 실제 실시 여부와 일시를 확인했습니다. 한도 충족을 위해 실시하지 않은 날짜로 바꾸지 않습니다.</label>${incoming?'<p class="je-sub">상대 교사의 정정안을 변경하지 않고 동의하거나 재확인 의견을 보낼 수 있습니다. 변경된 안은 새 요청으로 전달하세요.</p>':''}<div class="je-btns">${incoming?'<button class="je-btn" type="button" data-je="disagree">다시 확인 요청</button><button class="je-btn primary" type="button" data-je="confirm">현재 정정안 동의</button>':''}<button class="je-btn ${incoming?'':'primary'}" type="button" data-je="propose">${p?'새 정정안 확인 요청':'공동교사에게 확인 요청'}</button></div><div class="je-personal"><label class="je-field">나의 개별 지도 내용 (선택)<textarea data-f="content" maxlength="2000" placeholder="본인의 실제 지도 내용만 작성하세요.">${esc(r.personal?.content||'')}</textarea></label><div class="je-btns"><button type="button" class="je-btn" data-je="draft">개별 내용 임시 저장</button></div></div>`}<div class="je-actions-message" role="status" data-je-message></div><p class="je-sub">공동 확인은 인쇄 승인이 아닙니다. 실제 실시 정보 확정 후 서버 재검증이 필요합니다.</p>`;
 if(r.workConflict==='partner'||!r.flags){const btn=el.querySelector('[data-je=propose]');if(btn){btn.disabled=true;btn.hidden=true;}const note=document.createElement('p');note.className='je-note';note.textContent=r.flags?'근무 충돌이 발생한 공동교사의 정정안을 기다려 주세요.':'관리자가 최신 검토 결과를 다시 전달해야 합니다.';el.querySelector('.je-heading').after(note);}if(!el.open)el.showModal();
 el.oncancel=()=>{active=-1;};
 if(!blocked){const fields=el.querySelector('.je-fields'),area=document.createElement('details');area.className='je-schedule';area.innerHTML='<summary>주변 일정 비교 및 상세 검토</summary><p class="je-sub">실제 실시일을 확인하는 참고 자료입니다. 예약 및 제출 자료 기준이며, 인정 차시를 자동 변경하지 않습니다.</p><div data-matrix>검토 중…</div><div data-detail></div>';fields.after(area);
 const f=k=>el.querySelector(`[data-f="${k}"]`);let seq=0, timer;const dates=()=>{const x=new Date(f('date').value+'T00:00:00Z');if(isNaN(x))return [];return Array.from({length:5},(_,i)=>new Date(x.getTime()+(i-2)*86400000).toISOString().slice(0,10)).filter(x=>x.startsWith('2026-'));};
 async function check(){const token=++seq,ds=dates(),m=area.querySelector('[data-matrix]'),detail=area.querySelector('[data-detail]');m.textContent='서버 일정 검토 중…';detail.textContent='';if(!ds.length)return;try{const res=await call('checkGuidanceSchedule',{id:r.jointId,runId:d.runId,date:f('date').value,dates:ds});if(token!==seq||!el.open||!area.isConnected)return;const cells=res.cells||[];const selected=cells.find(c=>c.date===f('date').value&&periodTimes[c.period]?.[0]===f('start').value&&periodTimes[c.period]?.[1]===f('end').value);m.innerHTML='<table><thead><tr><th>교시</th>'+ds.map(x=>'<th>'+esc(x.slice(5))+'</th>').join('')+'</tr></thead><tbody>'+[6,7,8,9,10].map(k=>'<tr><th>'+k+'교시</th>'+ds.map(x=>{const c=cells.find(v=>v.date===x&&v.period===k),st=c?.status||'pending';return `<td><button type="button" class="je-slot ${st}" data-date="${x}" data-period="${k}" aria-label="${x} ${k}교시 ${st==='bad'?'충돌':st==='good'?'충돌 없음':'확인 필요'}">${st==='bad'?'×':st==='good'?'✓':'!'}</button></td>`}).join('')+'</tr>').join('')+'</tbody></table>';detail.innerHTML='<h4>선택 일시 상세 검토</h4>'+ (selected?selected.checks.map(c=>`<div class="je-check"><span>${esc(c.label)}</span><span class="${c.status}">${c.status==='bad'?'× 충돌':c.status==='good'?'✓ 충돌 없음':'! 확인 필요'}</span></div>`).join(''):'표준 교시와 다른 시간은 추가 확인이 필요합니다.');m.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{f('date').value=b.dataset.date;const t=periodTimes[b.dataset.period];f('start').value=t[0];f('end').value=t[1];check();});}catch(e){if(token===seq)m.textContent='검토 실패: '+e.message;}}
 for(const k of ['date','start','end'])f(k).addEventListener('change',()=>{seq++;clearTimeout(timer);timer=setTimeout(check,250)});check();}

 }
 async function load(){if(!alive())return;if(!panel.querySelector('[data-je-edit]'))panel.textContent='지도 일지 불러오는 중…';try{d=await call('getMyGuidanceEditor',{});if(!alive())return;render();}catch(e){if(alive())panel.textContent='지도 일지 조회 실패: '+e.message;}}
 panel.onclick=async e=>{const b=e.target.closest('button');if(!b||!alive()||busy)return;if(b.dataset.filter){filter=b.dataset.filter;active=-1;render();return;}if(b.dataset.row!==undefined){if(b.dataset.col!==undefined)inline(b);else open(+b.dataset.row);return;}const action=b.dataset.je;if(action==='reload'){if(edits.size&&!confirm('미제출 셀 수정이 사라집니다. 새로고침할까요?'))return;edits.clear();undo.length=0;await load();return;}if(action==='close'){active=-1;panel.querySelector('[data-je-edit]').close();return;}if(!['draft','propose','confirm','disagree'].includes(action))return;const r=d.rows[active],el=panel.querySelector('[data-je-edit]');if(!r||!el)return;const val=k=>el.querySelector(`[data-f="${k}"]`)?.value||'',attested=!!el.querySelector('[data-f="attested"]')?.checked,msg=el.querySelector('[data-je-message]');let payload={id:r.jointId,runId:d.runId,revision:r.revision,action};if(action==='draft')Object.assign(payload,{content:val('content'),personalRevision:r.personal.revision});else {if(!attested){msg.textContent='실제 실시 기록 확인에 체크해 주세요.';return;}payload.attested=true;if(action==='propose'){for(const k of ['status','date','start','end','place','basic','reason'])payload[k]=val(k);if(!confirm('실제 실시 기록에 근거한 새 확인 요청을 보내시겠습니까? 기존 공동 확인은 해제됩니다.'))return;}if(action==='confirm'){const p=r.proposal;if(!p)return;const fields=p.status==='not-held'?['status','reason']:['status','date','start','end','place','basic','reason'];if(fields.some(k=>val(k).trim()!==String(p[k]??''))){msg.textContent='정정안을 수정했습니다. 동의 대신 새 정정안 확인 요청을 눌러 주세요.';return;}if(!confirm('상대 교사의 정정안에 동의하시겠습니까?'))return;}if(action==='disagree'){const reply=prompt('실제 기록과 다른 부분을 입력하세요. 개인적인 사유는 입력하지 마세요.');if(!reply?.trim())return;payload.reply=reply;}}
 busy=true;const buttons=[...panel.querySelectorAll('button')];buttons.forEach(x=>x.disabled=true);msg.textContent='서버 저장 중…';try{await call('mutateGuidanceEditor',payload);if(alive()){if(action!=='draft'){edits.delete(active);undo.length=0;}active=-1;await load();}}catch(e){if(alive())msg.textContent='저장 실패: '+e.message;}finally{busy=false;if(alive())buttons.forEach(x=>x.disabled=false);}};
 await load();
};

async function mountOvertime(){
 const el=document.getElementById('gs-overtime');if(!el)return;let uid;try{uid=getAuth(getApp('gangilGuidanceCloud')).currentUser?.uid}catch{return}if(!uid)return;
 if(el.dataset.owner===uid&&el.dataset.ready==='1')return;el.dataset.owner=uid;el.dataset.ready='1';const alive=()=>el.isConnected&&getAuth(getApp('gangilGuidanceCloud')).currentUser?.uid===uid;el.textContent='시간외근무 조회 중…';
 try{const v=await call('getMyGuidanceOvertime',{});if(!alive())return;let dates=v.dates||[],draft=[],submitted=v.submitted,through=v.through,busy=false;const today=new Date(Date.now()+32400000).toISOString().slice(0,10),maxMonth=today.slice(0,4)==='2026'?Number(today.slice(5,7)):12;let first=Math.max(1,maxMonth-3);
 el.innerHTML=`<span class="ot-icon" aria-hidden="true"><i class="fa-solid fa-calendar-check"></i></span><span class="gs-dropzone-label" data-ot-count></span><span class="gs-dropzone-hint">달력에서 날짜 선택</span><button type="button" class="ot-btn" data-ot-open>등록 내역 확인·수정</button><span data-ot-status role="status"></span><dialog class="ot-calendar" aria-label="시간외근무 날짜 등록"><header><h2>시간외근무 날짜 등록</h2><button type="button" data-ot-close aria-label="닫기">×</button></header><p>나이스 내역을 확인하고 날짜를 클릭하세요. 다시 클릭하면 해제됩니다.</p><div class="ot-nav"><button type="button" data-prev>이전</button><strong data-range></strong><button type="button" data-next>다음</button></div><div class="ot-layout"><div class="ot-months"></div><aside><strong data-total></strong><div data-selected></div></aside></div><label class="ot-confirm"><input type="checkbox" data-ot-confirm> 오늘까지 전체 내역 확인 (선택 날짜가 없으면 해당 없음)</label><p data-error role="status"></p><footer><button type="button" data-ot-cancel>취소</button><button type="button" class="ot-btn" data-ot-save>시간외근무 내역 제출</button></footer></dialog>`;
 const q=x=>el.querySelector(x),dlg=q('dialog'),check=q('[data-ot-confirm]'),save=q('[data-ot-save]'),err=q('[data-error]');
 const card=()=>{el.dataset.saved=String(!!submitted);q('[data-ot-count]').textContent=submitted?'시간외근무 '+dates.length+'일 등록':'시간외근무 날짜 등록';q('[data-ot-status]').textContent=submitted?'✓ 제출 완료 · '+through+'까지 확인':'미제출';};
 const draw=()=>{const last=Math.min(first+3,maxMonth);q('[data-range]').textContent=`2026년 ${first}~${last}월`;q('[data-prev]').disabled=first===1;q('[data-next]').disabled=last===maxMonth;q('.ot-months').innerHTML=Array.from({length:last-first+1},(_,i)=>{const m=first+i,offset=new Date(2026,m-1,1).getDay(),n=new Date(2026,m,0).getDate();return `<section><h3>${m}월</h3><div class="ot-days">${['일','월','화','수','목','금','토'].map(w=>`<span>${w}</span>`).join('')}${'<span></span>'.repeat(offset)}${Array.from({length:n},(_,j)=>{const d=`2026-${String(m).padStart(2,'0')}-${String(j+1).padStart(2,'0')}`;return `<button type="button" data-day="${d}" aria-label="${d}" aria-pressed="${draft.includes(d)}" ${d>today?'disabled':''}>${j+1}</button>`}).join('')}</div></section>`}).join('');q('[data-total]').textContent=`선택한 날짜 ${draft.length}일`;q('[data-selected]').innerHTML=draft.map(d=>`<button type="button" data-day="${esc(d)}">${esc(d)} ×</button>`).join('')||'<p>선택 날짜 없음</p>';};
 card();q('[data-ot-open]').onclick=()=>{draft=[...dates];check.checked=false;err.textContent='';draw();dlg.showModal()};const close=()=>{if(!busy)dlg.close()};q('[data-ot-close]').onclick=close;q('[data-ot-cancel]').onclick=close;dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault()});q('[data-prev]').onclick=()=>{first=Math.max(1,first-4);draw()};q('[data-next]').onclick=()=>{first=Math.min(Math.max(1,maxMonth-3),first+4);draw()};dlg.addEventListener('click',e=>{const b=e.target.closest('[data-day]');if(!b||busy||b.disabled)return;const d=b.dataset.day;draft=draft.includes(d)?draft.filter(x=>x!==d):[...draft,d].sort();check.checked=false;draw()});save.onclick=async()=>{if(busy)return;if(!check.checked){err.textContent='전체 내역 확인란을 체크하세요.';return}busy=true;save.disabled=true;try{await call('saveGuidanceOvertime',{dates:[...draft],attested:true});if(!alive())return;dates=[...draft];submitted=true;through=today;card();dlg.close();}catch(e){if(alive())err.textContent=e.message}finally{busy=false;save.disabled=false}};
 }catch(e){if(alive()){el.textContent='시간외근무 조회 실패: '+e.message;el.dataset.ready='0'}}
}
