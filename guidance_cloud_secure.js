// 지도 일지 전용 보안 데이터베이스 연결. 운영 예약 DB는 수정하지 않습니다.
// 보안 DB 및 규칙 설치가 완료되기 전에는 cloud save UI가 비활성화됩니다.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';
import {getFirestore,doc,getDoc,collection,addDoc,getDocs,query,orderBy,serverTimestamp} from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';

const config={apiKey:'AIzaSyD7xuekPxP9C_JIo586h-XvsbWMM7Lzle0',authDomain:'interview-system-b3b6e.firebaseapp.com',projectId:'interview-system-b3b6e',storageBucket:'interview-system-b3b6e.firebasestorage.app',messagingSenderId:'1017259873467',appId:'1:1017259873467:web:27440e2d6d496938c6c59e'};
const DATABASE_ID='guidance-secure';
let identity=null,auth,db;
const notify=message=>window.opCloudViewChanged?.({identity,ready:!!identity,message});
function isEmail(email){return /^[^@\s]+@gw1\.kr$/i.test(email||'');}
function normalizedBooking(r){return [r.id||r.registrationId||'',r.date||'',r.period||'',r.num||'',r.name||'',r.teacher1||'',r.teacher2||''].map(x=>String(x).trim()).join('|');}
async function hashBooking(r){const bytes=new TextEncoder().encode('gangil-guidance-booking-v1|'+normalizedBooking(r));const digest=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');}
async function approved(user){
  if(!user||!isEmail(user.email))return null;
  const record=await getDoc(doc(db,'teacher_access',user.uid));
  if(!record.exists())return null;
  const data=record.data();
  if(data.approved!==true||data.email!==user.email||typeof data.name!=='string'||!data.name.trim()||!['admin','teacher'].includes(data.role))return null;
  return {uid:user.uid,email:user.email,name:data.name.trim(),role:data.role};
}
const sameUser=()=>auth.currentUser&&identity&&auth.currentUser.uid===identity.uid;
window.guidanceCloud={
  async login(){try{const p=new GoogleAuthProvider();p.setCustomParameters({hd:'gw1.kr',prompt:'select_account'});await signInWithPopup(auth,p);}catch(e){notify('로그인 오류: '+(e.code||e.message));}},
  async logout(){await signOut(auth);},
  hashBooking,
  async save(v){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    if(!/^[a-f0-9]{64}$/.test(v.bookingHash)||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(v.actualDate)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v.startTime)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v.endTime)||v.startTime>=v.endTime||typeof v.content!=='string'||!v.content.trim()||v.content.length>1000)throw Error('저장 내용이 올바르지 않습니다.');
    const path=collection(db,'teacher_guidance_logs',identity.uid,'entries');
    await addDoc(path,{bookingHash:v.bookingHash,teacherName:identity.name,actualDate:v.actualDate,startTime:v.startTime,endTime:v.endTime,content:v.content,verificationStatus:'unverified',source:'teacher_confirmed_entry',createdAt:serverTimestamp()});
  },
  async loadHistory(){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    const snap=await getDocs(query(collection(db,'teacher_guidance_logs',identity.uid,'entries'),orderBy('createdAt','asc')));
    return snap.docs.map(d=>({id:d.id,...d.data()}));
  },
  async load(){
    if(!sameUser())throw Error('로그인 및 승인 확인이 필요합니다.');
    const snap=await getDocs(query(collection(db,'teacher_guidance_logs',identity.uid,'entries'),orderBy('createdAt','asc')));
    const latest=new Map();snap.forEach(doc=>{const d=doc.data();if(d.bookingHash)latest.set(d.bookingHash,d);});
    return [...latest.values()];
  }
};
try{
  const app=initializeApp(config,'gangilGuidanceCloud');
  auth=getAuth(app);db=getFirestore(app,DATABASE_ID);
  onAuthStateChanged(auth,async user=>{
    identity=null;
    if(!user){notify('로그아웃됨 · 서버 저장을 사용하려면 교사 인증이 필요합니다.');return;}
    if(!isEmail(user.email)){await signOut(auth);notify('gw1.kr 교육청 교사 계정만 허용됩니다.');return;}
    try{identity=await approved(user);notify(identity?'승인된 교사 계정: '+identity.name:'교사 승인 정보가 없거나 보안 DB가 준비되지 않았습니다.');}
    catch(e){notify('서버 권한 확인 실패: '+(e.code||e.message));}
  });
}catch(e){notify('서버 초기화 오류: '+e.message);}
