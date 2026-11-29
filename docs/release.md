# Windows 릴리즈와 GitHub Pages

[README](../README.md) · [개발 가이드](development.md) · [백엔드](backend.md)

## 버전과 패키징

1. `package.json`과 `package-lock.json`의 프로젝트 버전을 함께 갱신합니다. `0.1`의 패키지 버전과 GitHub 태그는 각각 `0.1.0`, `v0.1.0`입니다.
2. Windows x64에서 `npm ci` → `npm test` → `npm run package:win`을 실행합니다. 생성 경로는 `dist/NanumLoL-win32-x64/`입니다.
3. 패키지에 `.env`, SSH 키, `backend.json`, 서버 상태 DB, Git 저장소가 없는지 확인합니다. Riot API가 없어도 오버레이·초보 모드·로컬 복기가 실행되는지 살펴봅니다.

## 회사 인증서로 코드 서명

Windows SDK의 SignTool과 승인된 코드 서명 인증서/하드웨어 토큰이 필요합니다. 인증서 지문은 로컬 인증서 저장소에서 확인하며, PIN은 네이티브 토큰 창에서만 입력합니다. 아래 예시의 변수와 타임스탬프 URL은 사용하는 인증서 환경에 맞춥니다.

```powershell
$exe = 'dist/NanumLoL-win32-x64/NanumLoL.exe'
& $SignTool sign /sha1 $CertificateThumbprint /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /d 'Nanum LoL' $exe
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
& $SignTool verify /pa /tw /v $exe
if ($LASTEXITCODE -ne 0) { throw 'Verification failed' }
```

서명한 실행 파일의 버전과 서명자, 신뢰 체인 및 타임스탬프를 확인합니다. 검증 후 실행 파일을 다시 수정하지 않습니다.

## ZIP과 릴리즈

- Windows `Compress-Archive` 또는 실제 ZIP 생성기로 **서명된 폴더 전체**를 묶습니다. 파일 확장자만 `.zip`으로 바꾸지 않습니다.
- ZIP을 다시 열어 `NanumLoL.exe`의 SHA-256이 서명 검증한 실행 파일과 일치하는지 확인하고, ZIP 자체의 `.sha256`도 생성합니다.
- GitHub 릴리즈 초안에 ZIP과 체크섬을 올리고 원격 자산의 SHA-256과 비교한 뒤 공개합니다. 릴리즈 노트에는 Windows x64 및 별도 백엔드가 필요한 기능을 명시합니다.

## GitHub Pages

`main`의 `/docs`를 Pages 소스로 사용합니다. `docs/index.html`과 `docs/` 아래 스타일·스크린샷을 수정하면 Pages에 반영됩니다. 공개한 버전에 맞춰 다운로드 링크와 소개 문구를 함께 갱신합니다. 데스크톱·모바일 화면에서 이미지 클리핑, 다운로드 링크, 서명/백엔드 안내를 확인합니다. 게임 캡처에는 Riot ID·채팅·PC 정보가 들어가지 않도록 확인합니다.
