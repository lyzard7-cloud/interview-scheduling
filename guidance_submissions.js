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
