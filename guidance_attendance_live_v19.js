// 20차 실시간 출결: 클라이언트는 Sheets API를 직접 호출하지 않습니다.
// Firebase Auth와 callable Cloud Function을 통해 승인된 교사 권한을 서버에서 확인합니다.
const firebaseConfig = {
  apiKey: 'AIzaSyCwPImVGm4Ev1zZbTUXji3LIgDV6Y8f6es',
  authDomain: 'gangil-interview-test.firebaseapp.com',
  projectId: 'gangil-interview-test',
  storageBucket: 'gangil-interview-test.firebasestorage.app',
  messagingSenderId: '589667642701',
  appId: '1:589667642701:web:c59dd5c3141e91697b5b04'
};
const [{initializeApp,getApps,getApp}, {getAuth}, {getFunctions,httpsCallable}] = await Promise.all([
  import('https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js'),
  import('https://www.gstatic.com/firebasejs/10.8.0/firebase-functions.js')
]);
const app = getApps().length ? (getApps().find(x=>x.options.projectId==='gangil-interview-test') || initializeApp(firebaseConfig,'gangil-v19')) : initializeApp(firebaseConfig);
const auth = getAuth(app);
const functions = getFunctions(app, 'asia-northeast3');
window.loadGangilAttendanceV19 = async function () {
  // Wait until Firebase Auth has restored the saved teacher session.
  if (typeof auth.authStateReady === 'function') await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error('로그인이 필요합니다. 먼저 교사용 개발 화면에서 gw1.kr 계정으로 로그인하세요.');
  const idToken = await user.getIdTokenResult();
  if (idToken.claims?.firebase?.sign_in_provider !== 'google.com' ||
      idToken.claims?.email_verified !== true ||
      !String(user.email||'').toLowerCase().endsWith('@gw1.kr'))
    throw new Error('인증된 교육청 Google 계정만 사용할 수 있습니다.');
  const call = httpsCallable(functions, 'readGrade3Attendance', {timeout:90000});
  const response = await call({});
  return response.data;
};
