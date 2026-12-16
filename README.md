# Outlook Draft Assistant

Windows용 클래식 Outlook의 새 메일 창에서 선택한 문장을 다듬는 C# COM Add-in 초기 버전입니다. IMAP 비밀번호나 메일 서버 접속 정보는 사용하지 않습니다. 새 Outlook은 지원하지 않습니다.

## PC별 설치

Windows PowerShell 5.1, .NET Framework 4.8, 클래식 Outlook이 필요합니다. 사내 정책에서 사용자별 COM 추가 기능 설치를 허용하는 PC에서 사용하세요. Outlook을 완전히 종료한 뒤 저장소 폴더에서 실행합니다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\setup.ps1
```

현재 사용자 계정의 LocalAppData에 DLL을 빌드하고 HKCU의 COM 및 Outlook Addins에 등록합니다. 설치 시 관리자 권한이나 Visual Studio를 요구하지 않습니다. 서명 정책으로 차단되는 경우 회사의 승인 절차를 따르세요.

AI 사용 시 각 PC에 Ollama를 설치하고 로컬 모델을 준비합니다.

```powershell
ollama pull qwen2.5:7b
```

다른 로컬 모델은 사용자 환경 변수 DRAFT_MODEL에 지정한 후 Outlook을 다시 시작합니다. 회사 메일에는 승인된 로컬 모델만 사용하세요. 추가 기능은 로컬 주소 127.0.0.1의 11434 포트에만 요청합니다. 클라우드 연동 모델을 지정하면 모델 서버가 내용을 외부로 보낼 수 있습니다.

## 사용과 점검

1. 새 메일 별도 창에 테스트용 두 문장을 입력하고 한 문장만 선택합니다.
2. 메시지 탭의 메일 도우미 그룹에서 **AI 다듬기**를 누릅니다.
3. 수정본에 직접 입력하거나 추가 요청을 적고 **로컬 AI 다듬기**를 누릅니다. 재생성 시 원문과 추가 요청을 사용합니다.
4. 취소하면 원문이 유지됩니다. **본문 적용**은 선택한 부분만 수정합니다. 발송은 직접 합니다.
5. 적용 후 선택 밖 문장과 서명을 확인합니다. 변경 직후 Ctrl+Z로 실행 취소를 확인합니다.

이미지, 표, 서명, 이전 회신은 선택에서 제외하세요. 서명과 회신을 자동 식별하지 않습니다. 일반 텍스트 최대 8,000자까지 지원하며 각 문단 안의 부분 서식은 달라질 수 있습니다. 문단 수가 달라지면 적용을 차단합니다. 제목 추천과 고정 사이드 패널은 미구현입니다. Windows Outlook 통합 시험 전 단계입니다.

## 다른 PC와 업데이트

최초 한 번 GitHub CLI 로그인 후 아래 OWNER를 GitHub 사용자명으로 바꿉니다.

```powershell
gh repo clone OWNER/outlook-draft-assistant
cd outlook-draft-assistant
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\setup.ps1
```

업데이트 시 Outlook을 종료하고 저장소에서 실행합니다.

```powershell
git pull --ff-only
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\setup.ps1
```

제거할 때는 Outlook 종료 후 아래 명령을 실행합니다.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\setup.ps1 -Remove
```

## 개발 검증

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\tests\check.ps1
```
