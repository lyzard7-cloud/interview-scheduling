// 교사용 파일 제출 · 관리자 제출 현황 (Cloud Functions 호출만 허용)
import {getApps} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js';
import {getAuth} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
const project='interview-system-b3b6e';
function services(){const app=getApps().find(a=>a.options.projectId===project);if(!app)throw Error('교사 인증 모듈이 준비되지 않았습니다. 로그인 후 다시 시도하세요.');const auth=getAuth(app);if(!auth.currentUser)throw Error('교사 Google 로그인이 필요합니다.');return getFunctions(app,'asia-northeast3');}
async function call(name,payload){return (await httpsCallable(services(),name,{timeout:90000})(payload)).data;}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const title={work:'교사 근무상황표',other:'기타 방과후 일지',log:'수정된 지도 일지'};
const label=x=>x?.status==='submitted'?(x.count!=null?'제출 '+x.count+'건':'제출 완료'):x?.status==='none'?'해당 없음':'미제출';
let busy=false;
window.gangilSubmissions={
 async submit(type){
  if(busy)return;
  const statusEl=document.querySelector('#gs-sub-status');
  try{
   const files=[...(document.querySelector(`#gsfile-${type}`)?.files||[])];if(!files.length)throw Error('파일을 선택해 주세요.');
   if(type!=='other'&&files.length!==1)throw Error('이 항목은 파일 하나만 선택할 수 있습니다.');
   const valid={work:/\.(xlsx|xls|csv)$/i,other:/\.(hwp|hwpx|pdf)$/i,log:/\.(hwp|hwpx|pdf)$/i};
   for(const file of files){if(!file.size||file.size>5*1024*1024)throw Error('각 파일은 5MB 이하이어야 합니다.');if(!valid[type]?.test(file.name))throw Error('지원하지 않는 파일 확장자가 있습니다: '+file.name);}
   if(!confirm(`${title[type]}: ${files.length}개 파일을 학교 전용 보안 서버에 제출하시겠습니까?`))return;
   busy=true;
   let count=0;
   for(const file of files){
    if(statusEl)statusEl.textContent=`${files.length}개 중 ${count+1}번째 제출 중…`;
    const array=new Uint8Array(await file.arrayBuffer());let value='';for(let i=0;i<array.length;i+=16384)value+=String.fromCharCode(...array.subarray(i,i+16384));
    await call('uploadGuidanceDocument',{type,name:file.name,base64:btoa(value)});count++;
   }
   alert(`${files.length}개 파일의 제출이 완료되었습니다.`);await this.refresh(false);
  }catch(e){alert('제출 실패: '+(e.message||e));if(statusEl)statusEl.textContent='제출에 실패했습니다. 일부 파일이 먼저 저장되었을 수 있으니 제출 상태를 확인하세요.';}finally{busy=false;}
 },
 async noOther(){if(!confirm('해당 운영 기간에 겹칠 수 있는 다른 방과후 지도 일지가 없음을 확인하셨습니까?'))return;try{await call('declareNoOtherGuidance',{confirm:true});await this.refresh(false);}catch(e){alert('확인 실패: '+(e.message||e));}},
 async refresh(all){
  try{const data=await call('getGuidanceSubmissionStatus',{all:!!all});const rows=data.rows||[];
   const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(!el)return;
   if(all){el.innerHTML=`<p class="opg-muted">승인 교사 ${rows.length}명 · 제출 현황만 표시 (일정 충돌 검사 아님)</p><div class="opg-tablewrap"><table><thead><tr><th>교사</th><th>근무상황표</th><th>기타 일지</th><th>지도 일지</th><th>제출</th></tr></thead><tbody>${rows.map(r=>{const complete=[r.work?.status==='submitted',r.other?.status==='submitted'||r.other?.status==='none'].every(Boolean);return `<tr><td>${esc(r.name)}</td><td>${esc(label(r.work))}</td><td>${esc(label(r.other))}</td><td>${esc(label(r.log))}</td><td>${complete?'필수 자료 확인':'미완료'}</td></tr>`;}).join('')}</tbody></table></div><p class="opg-info">필수 자료 확인은 파일 접수 상태만 뜻합니다. 면접 지도 기록은 프로그램에서 작성하므로 별도 파일 제출은 선택 사항입니다. 각 파일의 파싱 성공, 실제 지도 사실, 교사 2명·학생의 출결 및 일정 충돌은 아직 검증되지 않았습니다. 공식 인쇄 승인으로 사용하지 마세요.</p>`;}
   else{const r=rows[0]||{};el.innerHTML=`근무상황표: ${esc(label(r.work))} · 기타 일지: ${esc(label(r.other))} · 수정 지도 일지: ${esc(label(r.log))}`;}
  }catch(e){const el=document.querySelector(all?'#gs-admin-results':'#gs-sub-status');if(el)el.textContent='조회 실패: '+(e.message||e);}
 }
};
