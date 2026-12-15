// Server errors never include submitted student details.
const errors: Record<string, string> = {
  "Choose a class you currently teach.": "현재 담당하는 수업을 선택하세요.",
  "Sign in with your teaching account.": "교수 계정으로 로그인하세요.",
  "A current teaching assignment is required.": "현재 담당 수업인지 확인하세요.",
  "Class details changed. Review again before continuing.": "수업 정보가 바뀌었습니다. 내용을 다시 검토하세요.",
  "Choose another class you teach at the same school and campus.": "같은 학교와 캠퍼스에서 담당하는 다른 수업을 선택하세요.",
  "Some selections changed. Select the source items and destination again.": "선택 항목이 바뀌었습니다. 복사할 내용과 대상 수업을 다시 선택하세요.",
  "Enter a valid date and time at the destination school.": "학교 현지 시간으로 날짜와 시간을 확인하세요.",
  "Enter a future deadline or leave it empty.": "마감일은 지금보다 늦게 지정하거나 비워 두세요.",
  "A file is missing or cannot be copied to this class. Check the source attachments.": "가져올 수 없는 파일이 있습니다. 원본 수업의 첨부파일을 확인하세요.",
  "A selected lesson has no source file. Check it before copying.": "복사할 강의의 원본 파일을 확인하세요.",
  "Could not verify the file copy. Try again.": "파일 복사에 실패했습니다. 다시 시도하세요.",
  "Select a published lesson that is currently available.": "현재 학습할 수 있는 공개 강의를 선택하세요.",
  "Select an assignment that is still accepting submissions.": "현재 제출할 수 있는 과제를 선택하세요.",
  "No students need a reminder. Students already notified today are skipped.": "알림을 보낼 학생이 없습니다. 오늘 이미 알린 학생은 제외됩니다.",
  "Resolve duplicate grades in this class before continuing.": "중복된 성적 기록이 있습니다. 담당 관리자에게 문의하세요.",
  "There are no students in the gradebook yet.": "성적을 등록할 학생이 없습니다.",
  "Set up a grading scale before importing grades.": "성적을 가져오기 전에 학교의 평가 기준을 설정하세요.",
  "Grades changed. Review the spreadsheet again.": "성적이 변경되었습니다. 명단을 다시 검토하세요.",
  "Keep the column order from the exported class spreadsheet.": "다운로드한 양식의 열 순서를 유지하세요.",
  "No changed scores. Empty cells keep the current grades.": "변경된 점수가 없습니다. 빈칸은 기존 점수를 유지합니다.",
  "check the quotation marks.": "따옴표를 확인하세요.",
  "use a matching enrollment and student from this class.": "이 수업의 수강 코드와 학생 이름을 확인하세요.",
  "duplicate enrollment.": "중복된 학생입니다.",
  "use a score from 0 to 100 with at most two decimal places.": "0~100 사이 점수를 소수점 둘째 자리까지 입력하세요.",
  "only draft grades can be changed.": "초안 성적만 수정할 수 있습니다.",
}

export function toolMessage(message: string, ko: boolean) {
  if (!ko) return message
  const row = /^Row (\d+): (.+)$/.exec(message)
  if (row) return row[1] + "행 / " + (errors[row[2]] ?? "입력 내용을 확인하세요.")
  if (message.startsWith("Check the grading scale")) return "점수에 맞는 평가 등급이 없습니다. 학교의 평가 기준을 확인하세요."
  return errors[message] ?? "처리하지 못했습니다. 수업과 권한을 확인한 뒤 다시 시도하세요."
}
