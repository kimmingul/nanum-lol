# Windows 릴리즈와 GitHub Pages

[README](../README.md) · [개발 가이드](development.md) · [백엔드](backend.md)

[개발자·연락처·개발일](../README.md#개발자-정보)

## 버전과 패키징

1. `package.json`과 `package-lock.json`의 버전을 함께 갱신합니다. 패키지 버전은 `0.1.1`, 태그는 `v0.1.1`처럼 표기합니다.
2. Windows x64에서 `npm ci` → `npm test` → `npm run package:win`을 실행합니다. 생성 경로는 `dist/NanumLoL-win32-x64/`입니다.
3. `app.asar`를 만들고 내장 무결성 검사·ASAR 전용 로딩을 켭니다. Koffi 네이티브 파일은 앱이 로드 전 SHA-256을 검사하며, 화면 인식 스크립트는 ASAR 내부에서 읽습니다. `.env` 계열, SSH 키, `backend.json`, `backend-token`, 서버 DB가 포함되지 않았는지 확인합니다.

아이콘을 변경할 때는 `docs/assets/nanum-lol.svg`와 Windows용 다중 해상도 `src/nanum-lol.ico`를 함께 갱신하고, 트레이와 설치 프로그램에서 확인합니다.

## 회사 인증서로 코드 서명

Windows SDK의 SignTool, NSIS `makensis.exe`, 회사 코드 서명 인증서가 필요합니다. PIN은 Windows 하드웨어 토큰 창에만 입력합니다.

```powershell
.\scripts\sign-installer.ps1 -SignTool $SignTool -MakeNsis $MakeNsis -CertificateThumbprint $CertificateThumbprint
```

스크립트는 **앱 서명·검증 → 설치 프로그램 생성 → 설치 프로그램 서명·검증 → SHA-256 생성** 순으로 진행합니다. 설치 프로그램은 시스템의 Program Files 아래에 설치하고 시작 메뉴 및 Windows 설치된 앱 목록에 등록합니다. 제거 시 프로그램 파일을 삭제하고, 사용자 설정과 경기 기록은 보존합니다.

## 릴리즈 검증

- 서명 후 앱이나 설치 프로그램을 수정하지 않습니다. 설치 프로그램과 앱 실행 파일 각각의 Authenticode 신뢰 체인과 타임스탬프를 확인합니다.
- 설치와 시작 메뉴 실행, 제거, 비밀 파일 미포함을 확인합니다. 버전·설치 프로그램·`.sha256`을 GitHub 릴리즈 초안에 올리고, 원격 자산 해시와 비교한 뒤 공개합니다.
- 릴리즈 노트에는 Windows x64와 백엔드가 필요한 기능을 표시합니다. 과거 포터블 ZIP은 기록용 이전 버전입니다.

## GitHub Pages

`main`의 `/docs`를 Pages 소스로 사용합니다. `docs/index.html`과 `docs/` 아래 스타일·스크린샷을 수정하면 Pages에 반영됩니다. 공개한 버전에 맞춰 다운로드 링크와 소개 문구를 함께 갱신합니다. 데스크톱·모바일 화면에서 이미지 클리핑, 다운로드 링크, 서명/백엔드 안내를 확인합니다. 게임 캡처에는 Riot ID·채팅·PC 정보가 들어가지 않도록 확인합니다.
