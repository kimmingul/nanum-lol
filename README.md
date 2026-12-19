# <img src="docs/assets/nanum-lol.svg" width="32" height="32" alt=""> Nanum LoL

**경기 중엔 한눈에, 경기 후엔 한 줄로.** Nanum LoL은 나눔스페이스의 리그 오브 레전드 경기 도우미입니다. Windows에서 챔피언과 팀 현황을 게임 화면 위에 보여주고, 경기 후에는 연습 목표를 돌아볼 수 있게 돕습니다. 게임 설정이나 아이템을 자동으로 변경하지 않습니다.

**한국어** · [English](README.en.md)

[Windows x64 다운로드](https://github.com/kimmingul/nanum-lol/releases/latest) · [프로젝트 소개](https://kimmingul.github.io/nanum-lol/) · [문제 신고](https://github.com/kimmingul/nanum-lol/issues)

## 실제 화면

<img src="docs/assets/team-overlay.webp" alt="실제 연습 모드의 Nanum LoL 팀 현황 카드. Riot ID는 가렸습니다." width="620">

챔피언 카드와 팀 현황 캡처는 [소개 페이지의 실제 화면](https://kimmingul.github.io/nanum-lol/#screens)에서도 볼 수 있습니다.

## 시작하기

1. 릴리즈의 `Nanum-LoL-*-win-x64-setup.exe`를 내려받아 설치합니다. 설치에는 관리자 승인이 필요하고, 설치 후에는 시작 메뉴의 **Nanum LoL**을 일반 사용자로 실행합니다.
2. Windows 알림 영역에서 Nanum LoL 아이콘을 확인합니다. LoL의 화면 모드를 **테두리 없음**으로 설정하고 경기나 연습 모드에 들어갑니다.
3. 오버레이가 꺼져 있으면 트레이 메뉴나 메인 카드에서 켭니다. 기본 위치는 챔피언 카드가 왼쪽 위, 팀 현황이 오른쪽 위입니다. 카드 제목 부분을 끌어 이동하거나 메인 카드의 ↶로 위치를 초기화할 수 있습니다.
4. **설정 → 초보 모드**를 켜면 연습 목표·용어 풀이·쉬운 아이템 추천 이유가 표시됩니다. 기록된 경기가 끝나면 한 줄 복기가 열립니다. 트레이의 **내 경기 복기**에서 다시 볼 수 있습니다.

팀 현황은 매 경기 **간편**으로 시작합니다. 양 팀의 챔피언·레벨·K/D/A와 확인된 체력 또는 부활 시간을 크게 표시합니다. 제목 표시줄에서 **상세**를 누르면 아이템·능력치·최근 이벤트까지 볼 수 있고, **접기**를 누르면 제목 표시줄만 남습니다.

경기 시작 시 양 팀의 공개된 Riot ID와 서버 지역을 OP.GG에 보내 솔로 랭크를 순차 조회합니다. 봇과 숨겨진 ID는 제외합니다. 간편 모드는 K/D/A 옆에 티어와 등급을, 상세 모드는 초상화에 티어를 표시합니다. 회색 배지는 미배치이며, 확인할 수 없는 경우 배지를 생략합니다. OP.GG의 갱신 시점과 앱의 30분 캐시 때문에 실제 랭크와 차이가 날 수 있습니다.

경기 3분 이후 같은 포지션의 장비 가치·레벨·전투 기록 등을 비교해 10초 이상 유지된 성장 우위를 파란색(아군) 또는 빨간색(적군) 화살표로 표시합니다. `=`는 대등, 공백은 판단 보류입니다. 왕관과 경고 표식은 상대보다 성장이 두드러진 각 팀 최대 2명입니다. 표식에 마우스를 올려 근거를 확인하거나 설정에서 세 표시를 따로 끌 수 있습니다. 교전 결과 예측이 아닙니다.

v0.1.4부터 Windows 표시 언어가 한국어이면 앱이 한국어로, 그 외에는 영어로 표시됩니다.

| 기능 | 앱만으로 사용 | 별도 Riot 백엔드 |
|---|---|---|
| 챔피언·스킬·룬·주문·아이템 정보 | 가능. 게임 데이터와 Riot 정적 데이터 사용 | 불필요 |
| 팀 현황·오브젝트·최근 주요 이벤트 | 가능. 경기 중에 표시 | 불필요 |
| 초보 모드·로컬 경기 복기 | 가능 | 불필요 |
| 계정 레벨·티어·시즌 챔피언 전적 | 팀 현황의 ID·챔피언 이름·초상화·배지에 마우스를 올리세요. 이번 시즌 OP.GG 솔로 랭크 주요 챔피언에 포함된 경우 승패와 평균 K/D/A를 표시합니다. | 불필요 |
| 메타 빌드 조합·승률·상성·포지션별 승률 | 연결 설정과 해당 패치 표본이 있을 때 표시 | 필요 · KR 솔로 랭크 |

기본 다운로드에는 운영 서버 주소나 SSH 개인키가 들어 있지 않습니다. 정확한 양 팀 누적 골드나 화면에 보이지 않는 체력을 추정해서 표시하지 않습니다. `메타 통계`의 최종 아이템 조합은 **구매 순서가 아닙니다**.

## 개발

Windows x64에서 Node.js 24 LTS, npm, Git을 준비합니다. 별도 서버 없이 오버레이와 로컬 복기를 개발할 수 있습니다.

```powershell
git clone https://github.com/kimmingul/nanum-lol.git
cd nanum-lol
npm ci
npm test
npm start
```

- [개발·검증 가이드](docs/development.md) — 실행 환경, 테스트, 경기 중 확인 항목, 문제 해결
- [아키텍처와 데이터 흐름](docs/architecture.md) — Electron, 게임 데이터, 화면 인식, 저장 구조
- [Riot 백엔드 운영](docs/backend.md) — Linux 배포, SSH 터널, API, 표본 및 상태 확인
- [Windows 릴리즈와 GitHub Pages](docs/release.md) — 패키징, 파일 무결성, 설치 프로그램 서명 및 배포

## 개발자 정보

- 개발자: Min-Gul Kim
- 이메일: [mgkim@nanumspace.com](mailto:mgkim@nanumspace.com)
- 회사: Nanum Space Co., Ltd.
- 개발일: 2026-11-30

## Riot Games 고지

Nanum LoL is not endorsed by Riot Games and does not reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
