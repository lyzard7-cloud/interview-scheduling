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
  try{const data=await call('getGuidanceSubmissionStatus',{all:!!all});const rows=data.rows||[];
   const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(!el)return;
   if(all){el.innerHTML=`<p class="opg-muted">승인 교사 ${rows.length}명 · 제출 현황만 표시 (일정 충돌 검사 아님)</p><div class="opg-tablewrap"><table><thead><tr><th>교사</th><th>근무상황표</th><th>기타 일지</th><th>제출</th></tr></thead><tbody>${rows.map(r=>{const complete=[r.work?.status==='submitted',r.other?.status==='submitted'||r.other?.status==='none'].every(Boolean);return `<tr><td>${esc(r.name)}</td><td>${esc(label(r.work))}</td><td>${esc(label(r.other))}</td><td>${complete?'필수 자료 확인':'미완료'}</td></tr>`;}).join('')}</tbody></table></div><p class="opg-info">필수 자료 확인은 파일 접수 상태만 뜻합니다. 면접 지도 기록은 프로그램에서 작성하므로 별도 파일 제출은 선택 사항입니다. 각 파일의 파싱 성공, 실제 지도 사실, 교사 2명·학생의 출결 및 일정 충돌은 아직 검증되지 않았습니다. 공식 인쇄 승인으로 사용하지 마세요.</p>`;}
   else{const r=rows[0]||{};el.innerHTML=`근무상황표: ${esc(label(r.work))} · 기타 일지: ${esc(label(r.other))}`;['work','other'].forEach(t=>applyServer(t,r[t]));}
  }catch(e){const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(el)el.textContent='조회 실패: '+(e.message||e);}
 }
};

// Step 2: administrator dashboard / teacher self status. No cached private file contents.
const gsdDone=r=>r.work?.status==='submitted'&&['submitted','none'].includes(r.other?.status);
const gsdStarted=r=>[r.work?.status,r.other?.status].some(x=>['submitted','none','needs-check'].includes(x));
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
   content.innerHTML=`<div class="gsd-metrics">${metrics.map(([l,v,ic,c])=>`<div class="gsd-metric"><div class="gsd-metric-label">${l}<i class="fa-solid ${ic} ${c}" aria-hidden="true"></i></div><strong class="${c}">${v}<small>명</small></strong></div>`).join('')}</div><div class="gsd-progress"><div class="gsd-progress-head">전체 자료 제출률<strong>${pct}%</strong></div><div class="gsd-bar" role="progressbar" aria-label="자료 제출률" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div><p class="gsd-note">승인 계정 ${n}개 중 ${done}개 필수 자료 접수 완료${actual.length?' · 예약 담당 교사 이름 '+actual.length+'명':''}</p></div>${warnings.length?`<div class="gsd-alert">${warnings.map(esc).join('<br>')}<br>동명이인·복수 계정은 자동 병합하지 않습니다. 실제 참여 교사 명단과 대조해 주세요.</div>`:''}<div class="gsd-filters" aria-label="제출 상태 필터">${filters().map(([k,l,v])=>`<button type="button" data-gsd-filter="${k}" aria-pressed="${filter===k}">${l} ${v}</button>`).join('')}</div><table class="gsd-table"><thead><tr><th scope="col">교사명</th><th scope="col">근무상황표</th><th scope="col">다른 지도 일지</th><th scope="col">상태</th></tr></thead><tbody>${visible.length?visible.map(r=>`<tr><td class="gsd-name">${esc(r.name)}${counts.get(r.name)>1?' <small class="gsd-amber">(중복 이름)</small>':''}</td><td>${gsdCell(r,'work')}</td><td>${gsdCell(r,'other')}</td><td>${gsdRowState(r)}</td></tr>`).join(''):'<tr><td colspan="4" class="gsd-empty">해당하는 교사가 없습니다.</td></tr>'}</tbody></table><div id="gsd-details"></div><div class="gsd-footer"><p class="gsd-note">– 미제출 · 원본 열람 및 다운로드 불가 · 접수 상태는 일정 검증 결과가 아닙니다.</p><button class="gsd-verify" type="button" disabled><i class="fa-solid fa-lock" aria-hidden="true"></i> 전체 자료 검증 시작</button><p class="gsd-note">3단계 검증 엔진 연결 후 활성화</p></div>`;
  }

 }
 async function load(){const g=++generation;detail=null;refresh.disabled=true;content.innerHTML='<p class="gsd-note">서버에서 제출 현황을 확인하는 중입니다…</p>';try{const d=await call('getGuidanceSubmissionDashboard',{all});if(!alive()||g!==generation)return;rows=(d.rows||[]).sort((a,b)=>String(a.name).localeCompare(String(b.name),'ko')||String(a.uid).localeCompare(String(b.uid)));draw();}catch(e){if(alive()&&g===generation)content.innerHTML=`<p class="gsd-error">조회 실패: ${esc(e.message||e)}<br>새 서버 함수 배포 여부를 확인하고 다시 조회해 주세요.</p>`;}finally{if(alive()&&g===generation)refresh.disabled=false;}}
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
 const names=['교사 A 근무상황','교사 B 근무상황','학생 출결','기타 지도 일지','일일 한도'];
 const list=(r,k)=>Array.isArray(r[k])?r[k].filter(x=>typeof x==='string'):[];
 function state(r,kind){
  const issues=list(r,'issues'),pending=list(r,'pending');
  const match=s=>kind==='A'?/교사 A 근무/.test(s):kind==='B'?/교사 B 근무/.test(s):kind==='attendance'?/학생.*출결|미래 출결/.test(s):kind==='limit'?/일일 지도 한도/.test(s):/기타 지도/.test(s);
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

window.gangilSubmissions.mountMyReview=async function(panel){
 if(!panel?.isConnected)return;const auth=getAuth(getApp('gangilGuidanceCloud')),uid=auth.currentUser?.uid;
 const alive=()=>panel.isConnected&&!!uid&&auth.currentUser?.uid===uid;
 panel.textContent='전달된 검토 결과 확인 중…';
 try{const d=await call('getMyGuidanceReview',{});if(!alive())return;
 if(!d.published){panel.textContent='아직 관리자에게 전달받은 검토 결과가 없습니다.';return;}
 const table=(heads,records)=>`<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr>${heads.map(h=>`<th style="padding:10px;border-bottom:1px solid #ddd;text-align:left">${esc(h)}</th>`).join('')}</tr></thead><tbody>${records.map(r=>`<tr>${r.map(v=>`<td style="padding:10px;border-bottom:1px solid #eee;vertical-align:top">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 panel.innerHTML=`<h3 style="font-size:20px;font-weight:700">나의 지도 일지 검토 결과</h3><p class="gsd-note">전달 시각: ${esc(new Date(d.publishedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))} · 예약 기준 사전 검토</p>${d.identityWarning?'<p style="color:#a26023">동일 성명 계정 또는 성명 누락: 관리자 확인 필요</p>':''}<h4 style="margin-top:16px;font-weight:700">나의 면접 일정 (${d.rows.length}건)</h4>${table(['날짜','교시','대상','확인 사항'],d.rows.map(r=>[r.date,r.period,r.num+' '+r.student,r.checks.join(' · ')]))}<h4 style="margin-top:20px;font-weight:700">일일 지도 한도 (기타 지도 포함)</h4>${table(['날짜','모의면접','기타 지도','합계','상태'],d.daily.map(r=>[r.date,r.interview,r.other,r.total+(r.complete?'':' 이상'),[r.status==='bad'?'한도 초과':r.complete?'자료상 한도 이내':'확인 필요',r.overlap?'시간 중복':''].filter(Boolean).join(' · ')]))}<p class="gsd-note">이 결과는 전달 시점의 자료입니다. 실제 실시 확인 및 수정·인정 차시 선택은 별도 절차입니다.</p>`;
 }catch(e){if(alive())panel.textContent='검토 결과 조회 실패: '+e.message;}
};
