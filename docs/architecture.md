# 아키텍처와 데이터 흐름

[README](../README.md) · [개발 가이드](development.md) · [백엔드](backend.md)

[개발자·연락처·개발일](../README.md#개발자-정보)

## 구성

```mermaid
flowchart LR
  Game[LoL 경기 창] --> Live[Riot 로컬 경기 API]
  Game --> Capture[Windows 화면 인식]
  Live --> Main[Electron 메인 프로세스]
  Capture --> Main
  Dragon[Riot Data Dragon] --> Main
  Main --> Cards[챔피언 카드 · 팀 현황]
  Main --> Companion[로컬 프로필 · 로컬 복기]
  Main --> History[PC의 설정 · 경기 기록]
  Main -->|선택적 SSH 터널| API[Oracle: JSON API]
  API --> Riot[Riot 공식 웹 API]
  API --> SQLite[(SQLite: KR 경기 표본)]
```

| 영역 | 구현 위치 | 책임 |
|---|---|---|
| 앱 진입·세션 추적 | `src/main.cjs`, `src/foreground.cjs` | LoL 전면 창 감지, 경기 조회, 종료 시 복기 저장 |
| 오버레이 | `src/card-windows.cjs`, `src/renderer.js` | 별도 카드 창, 기본 배치와 겹침 방지, 필요한 제어 영역만 클릭을 받음 |
| 게임 및 정적 정보 | `src/champion.cjs`, `src/visuals.cjs` | `127.0.0.1:2999` 게임 데이터와 Riot Data Dragon 카탈로그를 결합 |
| 화면 관측 | `src/visible-health.cjs`, `src/visible-health.ps1` | Windows 화면에서 확인 가능한 체력과 내 주문 재사용 상태를 분석 |
| 초보 코칭 | `src/beginner-goals.cjs`, `src/next-items.cjs`, `src/match-review.cjs` | 역할별 목표, 아이템 후보 이유, 관측한 경기 지표의 복기 |
| 경기 도우미 | `src/companion-window.cjs`, `src/companion.html`, `src/companion.js` | PC에서 렌더링하는 프로필·복기·픽 도우미·패치·포지션별 승률 |
| 원격 API | `src/private-backend.cjs`, `server/main.cjs`, `server/meta.cjs` | SSH 터널, Riot 프로필 JSON, 경기 수집과 통계 집계 |

## 서버와 로컬의 경계

서버가 웹페이지를 제공하지 않습니다. 팀 현황에서 Riot ID를 클릭하면 **PC에 포함된 HTML**을 Electron에서 열고, 조회 결과만 서버에서 가져옵니다. 화면 프레임과 로컬 복기 기록은 백엔드로 전송하지 않습니다. 프로필 조회에는 Riot ID와 현재 챔피언 식별 정보가 전달됩니다. 상대 프로필을 열기 위해 게임이 숨긴 ID를 복원하지 않습니다.

로컬 경기 API는 경기 상황, 공개된 팀 정보와 이벤트를 제공합니다. 화면 인식은 확인된 값만 표시합니다. 상대의 비공개 정보나 정확한 팀 누적 골드를 만들어내지 않습니다. 앱은 자동 구매나 게임 입력 자동화를 하지 않습니다.

## 저장 위치

브랜드 변경 전 사용자의 설정 복원을 위해 현재도 **`%APPDATA%/Champion Card/`**를 사용합니다.

- `card-positions.json`: 카드 배치·접기·표시 여부, 설정, 마지막 탭
- `match-history.json`: 앱이 기록한 완료 경기와 확인한 시점별 지표. 최대 100경기
- `backend.json`: 개발용 서버 연결 설정. 기본 배포판에는 없음

서버에는 일치하는 경기의 메타 집계용 필드와 중복 확인용 경기 ID를 SQLite에 저장합니다. 집계 결과는 전체 한국 서버의 전수 통계가 아니라 **Riot에서 수집한 표본**입니다.
