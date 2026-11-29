# Riot 백엔드 운영

[README](../README.md) · [아키텍처](architecture.md) · [릴리즈](release.md)

[개발자·연락처·개발일](../README.md#개발자-정보)

서버는 **Node.js 24 LTS + 내장 `node:sqlite` + systemd**로 운영합니다. Linux 서버 한 대에서 JSON API와 수집 작업이 실행됩니다. Oracle VM은 기존 개발 환경일 뿐이며, 공개 릴리즈에 서버 계정이나 접속 키가 제공되지는 않습니다.

## 배치와 시작

1. Node.js 24 LTS를 설치합니다. 저장소의 systemd 유닛은 Node 실행 경로를 `/opt/champion-card-node/bin/node`로 가정합니다. 다른 경로라면 유닛의 `ExecStart`를 맞춥니다.
2. `server/main.cjs`, `server/meta.cjs`, `src/riot-api.cjs`, `src/player-profile.cjs`를 디렉터리 구조를 유지해 `/opt/champion-card-api/`에 배치하고 root만 수정할 수 있게 합니다.
3. `/etc/champion-card-api/riot.env`를 **root 소유, 권한 `600`**으로 만든 뒤 `RIOT_API_KEY=`에 키를 넣습니다. 설정 파일이나 비밀 값은 GitHub·채팅·릴리즈에 올리지 않습니다.
   별도 `tunnel.env`에 32바이트 랜덤 토큰을 64자리 소문자 hex로 생성해 `NANUM_TUNNEL_TOKEN=`으로 설정합니다. 이 파일도 root 소유 `600`으로 보호합니다.
4. `server/champion-card-api.service`를 `/etc/systemd/system/`에 설치한 후 아래 명령으로 초기화합니다.

```sh
sudo systemd-analyze verify /etc/systemd/system/champion-card-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now champion-card-api.service
sudo systemctl is-active champion-card-api.service
sudo sh -c '. /etc/champion-card-api/tunnel.env; printf "Authorization: Bearer %s\n" "$NANUM_TUNNEL_TOKEN" | curl -fsS -H @- http://127.0.0.1:8787/health'
sudo journalctl -u champion-card-api.service -n 30 --no-pager
```

유닛은 동적 사용자와 전용 상태 디렉터리를 사용합니다. SQLite는 `STATE_DIRECTORY`의 `meta.sqlite`에 저장됩니다. 포트 `8787`은 **서버 루프백에만** 바인딩됩니다. 외부 인바운드로 열지 않습니다. 키 교체 후에는 서비스를 다시 시작하고 `/health`와 실제 전적 응답을 확인합니다. DB를 백업할 때는 SQLite의 온라인 백업 방식이나 서비스 중지 후의 일관된 파일 복사를 사용합니다.

## Windows 개발 연결

1. 관리자 계정과 분리한 `nanum-lol-tunnel` SSH 계정을 만듭니다. 키에는 `restrict,port-forwarding,permitopen="127.0.0.1:8787"`을 적용하고, `sshd`의 사용자별 정책에도 `MaxSessions 0`, `AllowTcpForwarding local`, `PermitOpen 127.0.0.1:8787`, `PermitListen none`을 설정합니다. 셸·SFTP·역방향 전달·다른 대상 전달은 허용하지 않습니다.
2. Windows OpenSSH의 `known_hosts`에 확인한 호스트 키가 있어야 합니다. 앱에는 `%USERPROFILE%/.ssh/nanum-lol-tunnel` 전용 개인키만 설치합니다. 관리자 키는 앱 설정에 사용하지 않습니다.
3. `%APPDATA%/Champion Card/backend.json`의 예시 주소를 본인 VM으로 바꾸고, 같은 폴더의 `backend-token`에 서버 토큰 값만 별도로 저장합니다. 이 파일은 사용자 계정에서만 읽을 수 있게 관리합니다.

```json
{"sshHost":"nanum-lol-tunnel@overlay.example.org"}
```

4. 앱을 재시작합니다. 개발 실행 로그에서 `Connected to Oracle backend through SSH`를 확인합니다. 앱이 로컬 `127.0.0.1:18787`에서 서버 `127.0.0.1:8787`로 터널을 열므로 같은 포트를 다른 프로세스가 점유하면 연결되지 않습니다.

직접 API를 확인할 때 토큰 없는 요청은 `401`이어야 합니다. 동시에 올바른 토큰의 SSH 전달 요청은 `200`이고, 서버에서 `ss -lnt`로 API가 `127.0.0.1:8787`에만 바인딩되어 있는지 확인합니다. 같은 Windows 계정에서 토큰 파일에 접근할 수 있는 프로그램까지 차단하지는 않습니다.

## API 계약

| 경로 | 반환 |
|---|---|
| `GET /health` | 프로세스 상태와 최근 경기 수집 상태. HTTP 연결 성공과 수집 성공은 별개입니다. |
| `GET /v1/profile?id=…&champion=…&name=…&lang=en` | KR Riot ID의 계정·솔로 랭크 요약과 선택한 챔피언의 날짜별 결과. 챔피언 값은 Data Dragon 숫자 키입니다. `lang=en`은 영어, 생략 또는 `lang=ko`는 한국어입니다. |
| `GET /v1/meta?role=MIDDLE&champion=103&patch=16.23` | 해당 패치·포지션·챔피언 표본, 승률, 최종 아이템·룬·주문 조합, 같은 포지션 상성 |
| `GET /v1/meta?role=MIDDLE&patch=16.23` | 포지션 챔피언 목록과 표본 수. 지원 역할: `TOP`, `JUNGLE`, `MIDDLE`, `BOTTOM`, `UTILITY`. |

## 표본과 운영 제한

앱 서버는 시작 시 및 약 15분 간격으로 KR 솔로 랭크를 수집합니다. 골드·플래티넘·에메랄드 래더에 있는 계정을 순환해 일정량의 최근 경기를 조회합니다. 경기 ID로 중복을 제거하고 패치를 섞지 않습니다. 표본은 래더에서 출발한 것이므로 개별 경기 또는 모든 참가자가 특정 티어에 속한다는 뜻은 아닙니다. 재경기와 일치하지 않는 큐는 통계에서 제외합니다. 기본 표시 기준은 일반 승률·상성 20경기, 개별 빌드 조합 5경기입니다. 최종 장비에서 구매 순서를 추정하지 않습니다.

네트워크 오류 또는 Riot `401`·`403`에서는 서버 키와 서비스 로그를 확인합니다. `429`에서는 무한 반복하지 말고 Riot 제한과 `Retry-After`를 따릅니다. 공개 배포용 데이터 서비스를 운영하려면 [Riot Developer Portal](https://developer.riotgames.com/docs/portal)의 제품 등록과 Production 키 요건을 확인하세요. 개발 서버의 SSH 접근 권한이나 개인용 키를 사용자에게 배포하지 않습니다.
