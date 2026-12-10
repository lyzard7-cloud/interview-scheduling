/* v13: conservative, local-only PDF text candidate extraction. No automatic approval. */
(function(root,factory){const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;root.GangilPdfParser13=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const datePattern='(?:20\\d{2}[.\\/-]\\s?\\d{1,2}[.\\/-]\\s?\\d{1,2}\\.?)';
const dateRe=new RegExp(datePattern);
const timeRe=/(?:^|[^\d])(\d{1,2}:\d{2})\s*(?:~|～|–|—|\-|부터|∼)\s*(\d{1,2}:\d{2})(?!\d)/;
const periodMap={'7':['15:40','16:30'],'8':['16:40','17:30'],'9':['17:40','18:30']};
function iso(s){const m=String(s).match(/(20\d{2})[.\/-]\s?(\d{1,2})[.\/-]\s?(\d{1,2})/);if(!m)return'';const y=+m[1],mm=+m[2],d=+m[3],dt=new Date(y,mm-1,d);return dt.getFullYear()===y&&dt.getMonth()===mm-1&&dt.getDate()===d?`${m[1]}-${String(mm).padStart(2,'0')}-${String(d).padStart(2,'0')}`:''}
function times(s){const m=String(s).match(timeRe);if(m)return[m[1].padStart(5,'0'),m[2].padStart(5,'0')];return['','']}
const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
function extract(type,text){let accepted=[],unparsed=[];const lines=String(text||'').split(/\r?\n/);for(let ix=0;ix<lines.length;ix++){const line=clean(lines[ix]);if(!line||/^\[\d+쪽\]$/.test(line))continue;
 const day=iso(line);if(!day){if(/(조퇴|결석|면접|지도|출장|출석|근무|지각|외출|휴가|연가|병가)/.test(line)&&!/^.+(안내|기준|설명)$/.test(line))unparsed.push({line:ix+1,reason:'날짜 미검출',source:line});continue;}
 const tm=times(line);let obj=null,reason='';
 if(type==='teachers'){
  const statusMatch=line.match(/(정상근무|정상 근무|근무|연가|병가|공가|휴가|출장|조퇴|지각|외출|결근|부재)/);
  const whoMatch=line.match(/(?:교사명|교사|성명|이름)\s*[:：]\s*([가-힣]{2,5}[A-Za-z]?)/);
  const afterDate=line.slice((line.match(dateRe)||[''])[0].length+line.indexOf((line.match(dateRe)||[''])[0])).trim();
  const bareWho=(afterDate.match(/^([가-힣]{2,5}[A-Za-z]?)(?:\s|$)/)||[])[1];
  const who=whoMatch?.[1]||bareWho||'';const status= statusMatch?.[1]?.replace(/\s/g,'')||'';
  if(!who||!status)reason='교사명 또는 근무상황을 식별하지 못함';
  else {const partial=/(조퇴|지각|외출|출장)/.test(status);const full=/(결근|연가|병가|공가|휴가|부재)/.test(status)&&/(종일|전일|하루|전체)/.test(line);
   if(partial&&!(tm[0]&&tm[1]))reason='부분 부재 시작·종료 시간 확인 필요';
   else if(/(결근|연가|병가|공가|휴가|부재)/.test(status)&&!full&&!tm[0])reason='전일 부재인지 시간 부재인지 불분명';
   else obj={who,day,start:tm[0],end:tm[1],status,fullDay:full||false};}
 }else if(type==='students'){
  const who=(line.match(/(?:학번|학생번호)\s*[:：]\s*([A-Za-z0-9-]{4,12})/)||[])[1]||(line.match(/(?:^|\s)(\d{5,9}|TEST\d{3})(?:\s|$)/i)||[])[1]||'';
  const status=(line.match(/(미인정결석|질병결석|인정결석|결석|조퇴|지각|결과|출석|외출)/)||[])[1]||'';
  if(!who||!status)reason='학번 또는 출결상태를 식별하지 못함';
  else if(/조퇴|지각|결과|외출/.test(status)&&!(tm[0]&&tm[1]))reason='부분 출결 시작·종료 시간 확인 필요';
  else obj={who,day,start:tm[0],end:tm[1],status};
 }else if(type==='logs'){
  const studentId=(line.match(/(?:학번|학생번호)\s*[:：]\s*([A-Za-z0-9-]{4,12})/)||[])[1]||(line.match(/(?:^|\s)(\d{5,9}|TEST\d{3})(?:\s|$)/i)||[])[1]||'';
  const studentName=(line.match(/(?:학생명|학생|대상)\s*[:：]\s*([가-힣]{2,5}[A-Za-z]?)/)||[])[1]||'';
  const t1=(line.match(/(?:교사1|담당교사1|지도교사1)\s*[:：]\s*([가-힣]{2,5}[A-Za-z]?)/)||[])[1]||'';
  const t2=(line.match(/(?:교사2|담당교사2|지도교사2)\s*[:：]\s*([가-힣]{2,5}[A-Za-z]?)/)||[])[1]||'';
  let [start,end]=tm;const period=(line.match(/([789])\s*교시/)||[])[1];if(!start&&period){[start,end]=periodMap[period];}
  if(!studentId||!t1||!t2||!start||!end)reason='학번, 담당교사 2명 또는 실시 시간 불충분';
  else obj={id:`PDF-ROW-${ix+1}`,day,start,end,studentId,studentName,t1,t2};
 }
 if(obj)accepted.push({line:ix+1,source:line,value:obj,checked:false});else unparsed.push({line:ix+1,source:line,reason:reason||'지원하지 않는 형식'});
 }
 return {candidates:accepted,unparsed};}
return{extract,iso,times};
});
