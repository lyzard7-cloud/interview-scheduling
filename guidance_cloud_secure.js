// 지도 일지 전용 보안 데이터베이스 연결. 운영 예약 DB는 수정하지 않습니다.
// 보안 DB 및 규칙 설치가 완료되기 전에는 cloud save UI가 비활성화됩니다.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged,getIdTokenResult} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import {getFirestore,doc,getDocFromServer,collection,addDoc,getDocs,getDocsFromServer,query,orderBy,serverTimestamp,runTransaction,onSnapshot} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const config={apiKey:'AIzaSyD7xuekPxP9C_JIo586h-XvsbWMM7Lzle0',authDomain:'interview-system-b3b6e.firebaseapp.com',projectId:'interview-system-b3b6e',storageBucket:'interview-system-b3b6e.firebasestorage.app',messagingSenderId:'1017259873467',appId:'1:1017259873467:web:27440e2d6d496938c6c59e'};
const DATABASE_ID='guidance-secure';
let identity=null,auth,db,epoch=0,approvalInfo=null,stopAccessWatch=null;
const notify=message=>window.opCloudViewChanged?.({identity,ready:!!identity,message,approvalInfo});
const approvalRef=uid=>doc(db,'teacher_approval_requests',uid);
const accessRef=uid=>doc(db,'teacher_access',uid);
async function verifiedGoogle(user){
  if(!user||!isEmail(user.email))return false;
  const t=await getIdTokenResult(user);
  return t.signInProvider==='google.com' && t.claims.email_verified===true;
}
async function refreshIdentity(user=auth.currentUser){
  const n=++epoch; if(stopAccessWatch){stopAccessWatch();stopAccessWatch=null;} identity=null;approvalInfo=null;
  if(!user){notify('로그아웃됨');return;}
  notify('교사 계정 확인 중입니다.');
  try{
    if(!await verifiedGoogle(user))throw Error('이메일이 확인된 Google 계정으로 로그인해 주세요.');
    const next=await approved(user);
    if(n!==epoch||auth.currentUser?.uid!==user.uid)return;
    if(next){
      identity=next;notify('승인된 교사 계정: '+next.name);
      // Watch the authoritative access record, including while a teacher is signed in.
      stopAccessWatch=onSnapshot(accessRef(user.uid),{includeMetadataChanges:true},snap=>{
        if(n!==epoch||auth.currentUser?.uid!==user.uid||snap.metadata.fromCache)return;
        const d=snap.data();
        if(!snap.exists()||d.approved!==true||d.email!==next.email||String(d.name||'').trim()!==next.name||d.role!==next.role){void refreshIdentity(user);}
      },error=>{
        if(n!==epoch||auth.currentUser?.uid!==user.uid)return;
        if(stopAccessWatch){stopAccessWatch();stopAccessWatch=null;}
        ++epoch;identity=null;approvalInfo=null;notify('서버 권한 확인 실패: '+(error.code||error.message));
      });
      return;
    }
    const existing=await getDocFromServer(accessRef(user.uid));
    const pending=await getDocFromServer(approvalRef(user.uid));
    if(n!==epoch||auth.currentUser?.uid!==user.uid)return;
    approvalInfo={email:user.email,name:pending.data()?.name||'',status:existing.exists()?(existing.data().approved===false?'revoked':'blocked'):(pending.data()?.status||'new')};
    notify(approvalInfo.status==='revoked'?'접속 권한이 해제되었습니다.':'관리자 승인이 필요합니다.');
  }catch(e){if(n===epoch){approvalInfo=null;notify('서버 권한 확인 실패: '+(e.code||e.message));}}
}
function isEmail(email){return /^[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(email||'');}
function normalizedBooking(r){return [r.id||r.registrationId||'',r.date||'',r.period||'',r.num||'',r.name||'',r.teacher1||'',r.teacher2||''].map(x=>String(x).trim()).join('|');}
async function hashBooking(r){const bytes=new TextEncoder().encode('gangil-guidance-booking-v1|'+normalizedBooking(r));const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
async function approved(user){
  if(!user||!isEmail(user.email))return null;
  const record=await getDocFromServer(accessRef(user.uid));
  if(!record.exists())return null;
  const data=record.data();
  if(data.approved!==true||data.email!==user.email||typeof data.name!=='string'||!data.name.trim()||!['admin','teacher'].includes(data.role))return null;
  return {uid:user.uid,email:user.email,name:data.name.trim(),role:data.role};
}
const sameUser=()=>auth.currentUser&&identity&&auth.currentUser.uid===identity.uid;
window.guidanceCloud={
  async login(){try{const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});const result=await signInWithPopup(auth,p);await refreshIdentity(result.user);}catch(e){notify('로그인 오류: '+(e.code||e.message));}},
  async logout(){await signOut(auth);},
  async refreshApproval(){await refreshIdentity();},
  async requestApproval(name){
    const user=auth.currentUser;name=String(name||'').trim();
    if(name.length<2||name.length>50)throw Error('실제 성명을 2~50자로 입력해 주세요.');
    if(!await verifiedGoogle(user))throw Error('Google 계정 인증이 필요합니다.');
    await runTransaction(db,async tx=>{
      const a=await tx.get(accessRef(user.uid));const q=await tx.get(approvalRef(user.uid));
      if(a.exists())throw Error('이미 등록된 계정입니다. 관리자에게 문의하세요.');
      if(q.exists()&&q.data().status!=='rejected')throw Error('이미 승인 요청이 접수되었습니다.');
      tx.set(approvalRef(user.uid),{name,email:user.email,status:'pending',requestedAt:serverTimestamp()});
    });
    await refreshIdentity(user);
  },
  async listApprovals(){
    if(!sameUser()||identity.role!=='admin')throw Error('관리자 계정만 사용할 수 있습니다.');
    const [a,b]=await Promise.all([getDocsFromServer(collection(db,'teacher_approval_requests')),getDocsFromServer(collection(db,'teacher_access'))]);
    return {requests:a.docs.map(d=>({uid:d.id,...d.data()})),accounts:b.docs.map(d=>({uid:d.id,...d.data()}))};
  },
  async reviewApproval(uid,decision,expected){
    if(!sameUser()||identity.role!=='admin'||!['approved','rejected'].includes(decision))throw Error('관리자 권한이 필요합니다.');
    const reviewer=identity.uid;
    await runTransaction(db,async tx=>{
      const req=await tx.get(approvalRef(uid));const access=await tx.get(accessRef(uid));
      if(!req.exists()||req.data().status!=='pending')throw Error('이미 처리된 요청입니다.');
      const v=req.data();
      if(v.name!==expected.name||v.email!==expected.email||v.requestedAt?.toMillis()!==expected.requestedAt?.toMillis())throw Error('요청 내용이 변경되었습니다. 새로고침하세요.');
      if(decision==='approved'){
        if(access.exists())throw Error('기존 승인 계정은 덮어쓸 수 없습니다.');
        tx.set(accessRef(uid),{approved:true,email:v.email,name:v.name,role:'teacher'});
      }
      tx.update(approvalRef(uid),{status:decision,reviewedAt:serverTimestamp(),reviewedBy:reviewer});
    });
  },
  async setTeacherAccess(uid,enabled,expected){
    if(!sameUser()||identity.role!=='admin'||typeof enabled!=='boolean'||typeof uid!=='string'||!uid||uid===identity.uid)throw Error('관리자 권한이 필요합니다.');
    const reviewer=identity.uid;
    await runTransaction(db,async tx=>{
      const ref=accessRef(uid), snap=await tx.get(ref), d=snap.data();
      if(!snap.exists()||d.role!=='teacher'||typeof d.approved!=='boolean')throw Error('일반 교사 계정만 변경할 수 있습니다.');
      if(d.name!==expected.name||d.email!==expected.email||d.approved!==expected.approved||d.approved===enabled)throw Error('계정 정보가 변경되었습니다. 새로고침 후 다시 확인해 주세요.');
      tx.update(ref,{approved:enabled,accessChangedAt:serverTimestamp(),accessChangedBy:reviewer});
    });
  },
  hashBooking,
  async save(v){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    if(!/^[a-f0-9]{64}$/.test(v.bookingHash)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v.actualDate)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v.startTime)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v.endTime)||v.startTime>=v.endTime||typeof v.content!=='string'||!v.content.trim()||v.content.length>1000)throw Error('저장 내용이 올바르지 않습니다.');
    const path=collection(db,'teacher_guidance_logs',identity.uid,'entries');
    await addDoc(path,{bookingHash:v.bookingHash,teacherName:identity.name,actualDate:v.actualDate,startTime:v.startTime,endTime:v.endTime,content:v.content,verificationStatus:'unverified',source:'teacher_confirmed_entry',createdAt:serverTimestamp()});
  },
  async loadHistory(){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    const snap=await getDocsFromServer(query(collection(db,'teacher_guidance_logs',identity.uid,'entries'),orderBy('createdAt','asc')));
    return snap.docs.map(d=>({id:d.id,...d.data()}));
  },
  async load(){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    const snap=await getDocsFromServer(query(collection(db,'teacher_guidance_logs',identity.uid,'entries'),orderBy('createdAt','asc')));
    const latest=new Map();snap.forEach(doc=>{const d=doc.data();if(d.bookingHash)latest.set(d.bookingHash,d);});
    return [...latest.values()];
  }
};
try{
  const app=initializeApp(config,'gangilGuidanceCloud');
  auth=getAuth(app);db=getFirestore(app,DATABASE_ID);
  onAuthStateChanged(auth,user=>{void refreshIdentity(user);});
}catch(e){notify('서버 초기화 오류: '+e.message);}
