const find = s => document.querySelector(s)
const mode = find('#role'), root = find('#frame'), main = find('main'), dialog=find('dialog')
const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+window.lmsReviewIcons[key]+'</svg>'
const action = (key,label,ic,cl='') => '<button type="button" class="'+cl+'" data-view="'+key+'">'+(ic?icon(ic):'')+label+'</button>'
const primary = (key,label,ic) => action(key,label,ic,'primary')
const tools = (list) => '<div class="actions">'+list.map(i=>action(...i)).join('')+'</div>'
const row=(title,detail,button='')=>'<div class="row line"><div><strong>'+title+'</strong><p class="sub">'+detail+'</p></div>'+button+'</div>'
const block=(title,body)=>'<section><h2>'+title+'</h2>'+body+'</section>'
const shortcuts=list=>'<div class="shortcuts">'+list.map(i=>action(...i,'menuButton')).join('')+'</div>'
const title=(t,b='')=>'<div class="line"><h1>'+t+'</h1>'+b+'</div>'
const prompt=(t,body)=>{find('#panel').innerHTML='<h2 id="dialogTitle">'+t+'</h2>'+body;if(!dialog.open)dialog.showModal();dialog.scrollTop=0}
const group=(left,right)=>'<div class="group">'+left+right+'</div>'
const feature=(t,d,b)=>'<div class="feature"><div><h2>'+t+'</h2>'+d+'</div><div>'+b+'</div></div>'
const schools=[['영지국제학교',120,12,25],['GTCC대학교',85,8,32],['한영총회신학학술연구원',20,6,15]]
let school='전체 학교', done=false, font=0
const student=()=>title('내 학습',action('normal','일반 모드','LayoutList'))+feature('세계교회사 1',done?'<p>제3강 학습 완료</p><progress max="12" value="3"></progress><strong>12강 중 3강 완료</strong>':'<p>제3강 초대 교회의 성장</p><progress max="12" value="2"></progress><strong>12강 중 2강 완료</strong>',primary(done?'next':'lesson',done?'4강 시작':'강의 이어보기','CirclePlay')+'<p class="sub">'+(done?'다음 강의가 준비됐습니다':'저장한 12분 30초부터 재생')+'</p>')+
 shortcuts([['classes','내 강의','BookOpen'],['tasks','과제 2건','ClipboardList'],['exams','시험 보기','PencilLine'],['grades','성적 확인','ChartColumn'],['qr','등교 QR 보여주기','QrCode'],['contact','교수님께 문의','MessageCircle']])+
 group(block('다가오는 일정',row('세계교회사 1 과제','오늘 오후 6시 마감',action('tasks','과제 열기'))+row('조직신학 중간고사','12월 20일 오전 10시',action('exams','시험 확인'))),block('학교 공지',row('기말고사 일정 안내','학사 담당자',action('notices','읽기'))+row('증명서 발급 안내','교무실',action('docs','발급 신청'))))
const admin=()=>title('학교 관리',primary('classes','수업 개설','Plus'))+
block('처리할 일',row('수강 신청 3건','학생별 수업과 정원을 확인하세요',action('review','신청 검토'))+row('증명서 발급 2건','성적표와 성적증명서',action('docs','문서 검토')))+
block('학교별 현황','<table><thead><tr><th>학교</th><th>학생</th><th>교수</th><th>수업</th><th>바로가기</th></tr></thead><tbody>'+schools.filter(s=>school===s[0]||school==='전체 학교').map(([name,n,t,c])=>'<tr><td><strong>'+name+'</strong></td><td data-name="학생">'+n+'</td><td data-name="교수">'+t+'</td><td data-name="수업">'+c+'</td><td>'+tools([['profile','학생 관리'],['batch','수강 등록'],['scope'+schools.findIndex(s=>s[0]===name),'학교 선택']])+'</td></tr>').join('')+'</tbody></table>')
const attendance=()=>title('오늘의 등교 출석',action('schedule','일정 설정','CalendarDays'))+feature('미확인 4명','<p>출석 24명, 지각 2명</p>',primary('camera','학생 QR 찍기','ScanLine')+action('manual','이름으로 출석','Search'))+group(block('최근 출석',row('김학생','오전 8시 31분','<strong class="good">출석</strong>')+row('이학생','오전 8시 32분','<strong class="good">출석</strong>')),block('처리할 일',row('수강 신청 3건','승인 대기',action('review','신청 검토'))+row('학생 등록','기존 학생과 새 학생',action('batch','일괄 등록'))))
const profile=()=>title('김학생',action('search','학생 찾기','Search'))+'<p>신학과 / 학번 2026001</p>'+block('학생 정보',tools([['classes','수강'],['manual','출석'],['grades','성적'],['tasks','과제'],['docs','문서'],['contact','메시지']]))+block('수강 중인 수업',row('세계교회사 1','12강 중 2강 완료',action('lesson','진도 보기'))+row('조직신학','12강 중 8강 완료',action('lesson','진도 보기')))
const teacher=()=>title('내 수업',action('tools','수업 도구','Settings2'))+
 feature('세계교회사 1','<p>1차 과제 미채점 7건</p>',primary('grade','채점 시작','PencilLine'))+
 shortcuts([['upload','영상 여러 개 등록','Upload'],['copy','이전 학기 복사','Copy'],['remind','미제출자 알림','Bell'],['feedback','자주 쓰는 피드백','MessageCircle'],['sheet','성적표 가져오기','FileSpreadsheet'],['grades','성적 확인','ChartColumn']])+block('담당 수업',row('세계교회사 1','수강생 18명',tools([['manual','출석'],['grade','과제'],['exams','시험']]))+row('조직신학','수강생 15명',tools([['manual','출석'],['grade','과제'],['exams','시험']])))
const parent=()=>title('우리 아이 학교생활')+block('김학생','<p class="good">오전 8시 32분 등교 완료</p>'+row('미제출 과제 2건','세계교회사 1 외 1건',action('tasks','과제 확인'))+row('다음 시험','12월 20일 오전 10시',action('exams','시험 확인'))+tools([['profile','상세 보기'],['contact','교사 문의']]))+block('이학생','<p class="problem">등교 미확인</p>'+row('미제출 과제 없음','등교 결과가 아직 입력되지 않았습니다',action('contact','교사 문의'))+action('profile','상세 보기'))
const login=()=>group(block('학교 공지',row('영지국제학교','기말고사 일정 안내',action('notices','읽기'))),block('로그인','<div class="grid"><label>로그인 아이디<input readonly value="연습 계정"></label><label>비밀번호<input readonly value="••••••••"></label>'+primary('home','로그인 예시')+action('reset','비밀번호 찾기')+'</div>'))
function show(){
 const role=mode.value
 const name=role==='admin'?action('school',school,'ChevronDown'):'<img src="../../public/brand/gtcc-logo.png" alt="">GTCC대학교'
 find('header').innerHTML='<div class="school">'+name+'</div><div class="nav">'+(role==='login'?'':action('search','검색','Search')+action('schedule','일정','CalendarDays'))+action('prefs','화면 설정','Settings2')+'</div>'
 main.innerHTML=({student,admin,staff:profile,school:attendance,teacher,parent,login})[role]()
 location.hash=role
}
function run(key){
 if(key.startsWith('scope')){school=schools[+key.slice(5)]?.[0]||'전체 학교';dialog.close();show();return}
 if(key==='home'){mode.value='student';show();return}
 if(key==='fontsize'){font=(font+1)%3;document.documentElement.style.fontSize=[16,18,20][font]+'px';dialog.close();return}
 if(key==='finish'){done=true;show();prompt('제3강 시청 완료','<p>12강 중 3강을 완료했습니다</p>'+primary('next','제4강 시작'));return}
 const menu={
 school:['작업할 학교 선택',action('scope9','전체 학교')+schools.map((s,i)=>action('scope'+i,s[0])).join('')],
 reset:['비밀번호 찾기','<p>학교에서 본인 확인을 마치고 받은 일회용 코드를 입력하세요. 15분간 유효합니다.</p><label>로그인 아이디<input disabled></label><label>일회용 코드<input disabled></label>'],
 normal:['일반 모드',tools([['classes','내 수업'],['tasks','모든 할 일'],['docs','증명서'],['home','간편 모드']])],
 prefs:['화면 설정',action('fontsize','글자 크기 바꾸기','Type')+'<p>보통 / 크게 / 아주 크게</p>'+tools([['lang','한국어 / English'],['install','홈 화면에 추가'],['star','즐겨찾기']])],
 search:['통합 검색','<label>메뉴, 수업, 이름<input type="search" value="세계교회사" id="query"></label><div id="res">'+row('세계교회사 1','내 수업',action('classes','열기'))+'</div>'+action('star','즐겨찾기와 최근 방문')],
 star:['즐겨찾기와 최근 방문',row('내 강의','즐겨찾기',action('undo','삭제'))+row('세계교회사 1','최근 방문',action('lesson','열기'))],
 undo:['즐겨찾기에서 삭제했습니다',action('star','실행 취소')],
 qr:['교직원에게 보여주세요','<img src="example.svg" alt="수강 정보가 없는 예시 QR"><p>교직원이 카메라로 확인하면 완료됩니다</p>'+action('arrived','출석 완료 예시')],
 arrived:['등교 완료','<p class="good">오전 8시 32분 출석이 기록됐습니다</p>'],
 camera:['카메라 권한이 꺼져 있습니다','<p>주소창의 사이트 설정에서 카메라를 허용하세요</p>'+primary('manual','이름으로 출석')+action('retry','카메라 다시 시도')],
 retry:['학생 QR 찍기','<p>학생이 보여주는 QR을 화면 가운데 맞추세요</p>'+action('arrived','인식 성공 예시')],
 manual:['이름으로 출석','<input aria-label="학생 이름" value="김학생">'+row('김학생','학번 2026001',primary('arrived','출석 확인'))],
 batch:['학생 일괄 등록','<p>상담심리학 A반</p><label>엑셀에서 이름과 로그인 아이디 붙여넣기<textarea rows="3">김학생\tstudent01\n이학생\tstudent02</textarea></label>'+primary('preview','등록 전 확인')+action('group','학년과 반으로 선택')],
 preview:['등록 전 확인',row('김학생','등록 가능')+row('이학생','이미 등록됨')+primary('saved','1명 등록')],
 group:['학년과 반으로 선택',row('1학년 A반','학생 2명',action('preview','선택'))],
 grade:['김학생 과제 채점','<p>미채점 7건</p><label>점수 <input type="number" value="90"></label><textarea aria-label="피드백">수고했습니다</textarea>'+primary('grade2','저장 후 다음 학생')],
 grade2:['이학생 과제 채점','<p class="good">김학생 점수를 저장했습니다</p><p>미채점 6건</p>'+action('feedback','자주 쓰는 피드백')],
 tools:['수업 도구',tools([['copy','이전 수업 복사'],['sheet','성적 가져오기'],['remind','알림 보내기']])],
 lesson:['세계교회사 1','<p>제3강 초대 교회의 성장</p><p>저장한 12분 30초부터 이어봅니다</p>'+primary('finish','학습 완료 예시')],
 next:['제4강 시작','<p>다음 강의를 시작합니다</p>'],
 profile:['학생 정보',row('수강 현황','12강 중 2강 완료',action('classes','수업'))+tools([['grades','성적'],['tasks','과제'],['docs','문서']])],
 schedule:['12월 일정',row('15일 과제 마감','세계교회사 1',action('tasks','확인'))+row('20일 중간고사','조직신학',action('exams','확인'))],
 classes:['수업',row('세계교회사 1','제3강 초대 교회의 성장',action('lesson','강의 열기'))],
 tasks:['과제',row('세계교회사 1','오늘 오후 6시 마감')+row('조직신학','내일 오전 11시 마감')],
 exams:['조직신학 중간고사','12월 20일 오전 10시 시작'],
 grades:['성적 확인','세계교회사 1 성적 공개 전입니다'],
 docs:['성적표와 증명서','학교가 승인한 문서만 내려받을 수 있습니다'],
 notices:['기말고사 일정 안내','시험 시간은 내 일정에서 확인하세요'],
 contact:['문의하기','<label>문의 내용<textarea rows="3"></textarea></label>'+primary('saved','보내기 예시')],
 review:['수강 신청',row('김학생','세계교회사 1',action('profile','상세 확인'))],
 copy:['수업 복사','강의와 시험은 초안으로 저장됩니다. 과제는 마감일을 확인한 후 별도로 공개합니다.'],
 sheet:['성적 가져오기','엑셀의 성적표를 붙여넣어 저장 전에 확인합니다. 공개된 점수는 덮어쓰지 않습니다.'],
 upload:['영상 여러 개 등록','파일 이름을 강의 제목으로 사용합니다. 등록 전에 순서를 바꿀 수 있습니다.'],
 remind:['미제출자 알림','학생 2명에게 알림을 보냅니다.'+primary('saved','알림 보내기 예시')],
 feedback:['자주 쓰는 피드백','<textarea aria-label="피드백">구체적인 예를 하나 더 작성해 주세요.</textarea>'+primary('saved','저장')],
 install:['홈 화면에 추가','브라우저 메뉴에서 홈 화면에 추가를 선택하세요'],
 lang:['언어 선택','한국어 / English'],
 saved:['완료 예시','검토용 화면으로 실제 정보는 저장되지 않습니다']
 }
 if(menu[key])prompt(...menu[key])
}
document.addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(b)run(b.dataset.view)})
document.addEventListener('input',e=>{if(e.target.id==='query')find('#res').innerHTML='세계교회사 1'.includes(e.target.value)?row('세계교회사 1','내 수업',action('classes','열기')):'검색 결과가 없습니다. 다른 이름을 입력하세요.'})
mode.onchange=show
find('#mobile').onclick=e=>{const on=root.classList.toggle('phone');e.target.textContent=on?'전체 폭 보기':'모바일 보기';e.target.setAttribute('aria-pressed',on)}
if([...mode.options].some(o=>o.value===location.hash.slice(1)))mode.value=location.hash.slice(1)
show()
