# HANUI CMS 설치 방법 (Docker)

기관 서버 한 대에 HANUI CMS 전체를 Docker로 설치하는 방법입니다. 설치에 쓰는 파일은 모두 [deploy/](../deploy/) 폴더에 있습니다.

## 1. 구성

| 서비스 | 하는 일 | 밖에서 접속 |
| --- | --- | --- |
| `proxy` (nginx) | 받은 요청을 주소에 따라 나눠 보냄: `/api/*`·`/files/*` → 백엔드, `/admin/` → 관리자 화면, 그 밖의 주소 → 공개 사이트 | **열림** (`HANUI_HTTP_PORT`) |
| `public` (Nuxt) | 공개 사이트 (서버에서 화면을 그려 보냄) | 닫힘 |
| `backend` (전자정부 표준프레임워크 5 · Spring Boot) | API, 로그인, 파일, 변경 기록 | 닫힘 |
| `rules` (Node) | 본문 정리, 게시 전 접근성 검사, 본문 CSS 변환. 관리자 화면과 같은 규칙을 씀 | 닫힘 (토큰 필수) |
| `db` (PostgreSQL 16) | 데이터베이스 | 닫힘 |

밖으로 열리는 포트는 proxy 하나뿐입니다. DB와 본문 규칙 도우미는 바깥과 끊긴 내부망(`internal`)에만 있어서, proxy와 공개 사이트도 직접 닿을 수 없습니다. 공개 사이트, 관리자 화면, API가 모두 같은 도메인을 씁니다(관리자 화면은 `https://기관도메인/admin/`).

데이터는 Docker 볼륨 두 개에 남습니다.

- `db`: 데이터베이스
- `data`: 올린 파일, 로그, 첫 관리자 임시 비밀번호 파일

## 2. 준비물

- **서버**
  - Linux (x86_64 또는 arm64)
  - CPU 2코어, 메모리 4GB, 디스크 20GB 이상. 디스크는 올릴 파일 양에 따라 늘립니다.
- **설치 프로그램**
  - Docker Engine 24 이상
  - Docker Compose v2 (`docker compose` 명령)
  - `openssl` (설치 스크립트가 비밀값을 만들 때 씀. 대부분의 Linux에 기본으로 있음)
- **설치 파일** — 둘 중 하나
  - **배포판 묶음 (권장):** `hanui-cms-<버전>-linux-<아키텍처>.tar.gz`. 빌드한 프로그램 이미지가 들어 있어 **인터넷 없이** 설치합니다(기관 폐쇄망 가능). 서버에 맞는 아키텍처(대부분 `amd64`)를 받습니다.
  - **소스 저장소:** 이 저장소(hanui-cms). 서버에서 빌드하므로 인터넷이 필요합니다. 라이브러리는 잠금 파일(`pnpm-lock.yaml`)에 적힌 버전 그대로 내려받습니다.

이 설명서의 명령에 나오는 `deploy/`는 소스 저장소의 폴더입니다. **배포판 묶음에서는 압축을 푼 폴더**(`./install.sh`, `./backup.sh`, `docker-compose.yml`, `.env`)로 바꿔 읽습니다.

## 3. 설치

### 3-1. 배포판 묶음으로 설치 (권장)

```bash
sha256sum -c hanui-cms-1.0.0-linux-amd64.tar.gz.sha256   # 내려받은 파일이 온전한지 확인 (macOS: shasum -a 256 -c)
tar -xzf hanui-cms-1.0.0-linux-amd64.tar.gz
cd hanui-cms-1.0.0-linux-amd64
./install.sh
```

설치 스크립트는 다음 값만 묻습니다. 나머지 비밀값(DB 비밀번호, 본문 규칙 도우미 토큰)은 무작위로 만듭니다.

| 질문 | 예 |
| --- | --- |
| 공개 주소 | `https://www.example.go.kr` (HTTPS 주소면 로그인 쿠키에 Secure를 붙임) |
| 밖에 여는 HTTP 포트 | `80` |
| 예시 구성을 넣을지 | 시험·시연은 `y`, 운영은 `N` (아래 3-4의 `HANUI_SAMPLE_CONTENT`) |
| 첫 관리자 비밀번호 | 비워 두면 임시 비밀번호를 만들어 설치 끝에 알려 줌 |

스크립트는 다음 순서로 진행합니다.

1. 설정 파일 `.env`를 만듭니다(본인만 읽기).
2. 묶음의 이미지를 불러옵니다.
3. 서비스를 켜고, 모두 켜질 때까지 기다립니다.
4. 공개 주소, 관리자 주소, 임시 비밀번호(비워 둔 경우)를 알려 줍니다.

### 3-2. 소스에서 설치

```bash
git clone <저장소 주소> hanui-cms && cd hanui-cms
./deploy/install.sh        # 묻는 값은 3-1과 같고, 이미지를 서버에서 빌드한다(처음 몇 분)
```

설정 파일을 직접 쓰려면 `cp deploy/.env.example deploy/.env`로 견본을 복사해 값을 채운 뒤 아래를 실행합니다. 비밀값은 `openssl rand -base64 32`처럼 길고 무작위로 만듭니다.

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

서비스는 아래 순서로 켜집니다. `ps`에서 모든 서비스가 `healthy`(proxy는 `running`)가 되면 켜진 것입니다.

1. DB
2. 본문 규칙 도우미
3. 백엔드: 켜질 때 DB 표를 자동으로 만들거나 고칩니다(Flyway).
4. 공개 사이트
5. proxy

### 3-3. 설치 확인

아래 다섯 가지가 모두 맞으면 정상 설치입니다(`dc` = `docker compose -f deploy/docker-compose.yml --env-file deploy/.env`).

| 확인 | 방법 | 정상 |
| --- | --- | --- |
| 서비스 상태 | `dc ps` | `db`·`rules`·`backend`·`public`은 `healthy`, `proxy`는 `running` |
| 백엔드 상태 | `dc exec backend curl -s localhost:4020/actuator/health` | `{"status":"UP"}` (본문 규칙 도우미가 꺼져 있으면 `DEGRADED`) |
| 공개 사이트 | 브라우저로 `HANUI_SITE_URL` 열기 | 홈 화면이 열림 |
| 관리자 화면 | 브라우저로 `HANUI_SITE_URL/admin/` 열기 | 로그인 화면이 열림 |
| 관리 기능 차단 | `curl -s -o /dev/null -w "%{http_code}" HANUI_SITE_URL/actuator/health` | `404` (밖에서는 상태 확인 주소가 열리지 않음) |

### 3-4. 설정 값 (나중에 바꾸기)

설정은 `.env` 파일에 있습니다. 바꾼 뒤 `docker compose -f <폴더>/docker-compose.yml --env-file <폴더>/.env up -d`를 실행하면 반영됩니다. 이 파일에는 비밀값이 들어 있으므로 다른 사람이 읽지 못하게 두고 저장소에 올리지 않습니다.

| 이름 | 설명 |
| --- | --- |
| `HANUI_SITE_URL` | 브라우저가 여는 공개 주소. 끝에 `/`를 붙이지 않습니다(예: `https://www.example.go.kr`). |
| `HANUI_HTTP_PORT` | proxy가 여는 포트. 앞단 장비가 HTTPS를 처리하면 그 장비가 이 포트로 요청을 넘깁니다. |
| `HANUI_COOKIE_SECURE` | 운영(HTTPS)에서는 `true`(기본값). HTTPS 없이 시험할 때만 `false`로 둡니다. `true`인데 HTTP로 접속하면 로그인이 유지되지 않습니다. |
| `HANUI_FRONT_PROXY` | 앞단 장비(로드밸런서·웹방화벽)의 주소나 대역(예: `10.0.0.5/32`). 5장 참고. 앞단 장비가 없으면 기본값(`127.0.0.1/32`)을 그대로 둡니다. |
| `HANUI_DB_PASSWORD` | DB 비밀번호 (필수) |
| `HANUI_RULES_TOKEN` | 백엔드와 본문 규칙 도우미가 함께 쓰는 토큰 (필수) |
| `HANUI_INITIAL_ADMIN_PASSWORD` | 첫 관리자(`admin`) 비밀번호. 비워 두면 임시 비밀번호를 만들어 파일에 남깁니다(4장). |
| `HANUI_THEME` | 공개 사이트 테마. 기본값은 `krds`입니다. |
| `HANUI_GOV_MASTHEAD` | 맨 위 "이 누리집은 대한민국 공식 전자정부 누리집입니다" 띠. 정부·공공기관 누리집만 `true`(기본값), 그 밖의 기관·단체·회사는 `false`. |
| `HANUI_SAMPLE_CONTENT` | `true`면 처음 켤 때(비어 있을 때 한 번) 예시 구성을 넣습니다: 게시판(공지사항 `notices`·자료실 `resources`), 시작 페이지 8개(기관 소개·오시는 길·사업 목록과 사업 3개·개인정보처리방침·저작권 정책 — 이 중 사업 3개를 뺀 5개는 보호 페이지), 메뉴. **시험·시연 설치용**이며 운영은 `false`(기관별 구성으로 납품)입니다. |
| `HANUI_SESSION_TIMEOUT` | 관리자 로그인이 아무 동작 없이 유지되는 시간. 기본 `30m`(30분). |
| `HANUI_LOGIN_IP_MAX_ATTEMPTS` | IP 하나에서 10분 동안 허용하는 로그인 시도 수. 기본 `60`. |
| `HANUI_DORMANT_DAYS` | 이 날 수 동안 접속하지 않은 계정은 사용 중지. 기본 `90`, `0`이면 끕니다. |


## 4. 첫 로그인

1. `HANUI_SITE_URL/admin/`을 엽니다.
2. 아이디 `admin`으로 로그인합니다.
   - 비밀번호는 `HANUI_INITIAL_ADMIN_PASSWORD`에 넣은 값입니다.
   - 비워 뒀다면 임시 비밀번호가 데이터 폴더의 파일에 있습니다.

     ```bash
     docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec backend cat /data/initial-admin-password.txt
     ```

3. 첫 로그인 때 비밀번호를 바꿉니다. 바꾸기 전에는 다른 화면을 쓸 수 없습니다. 첫 관리자 비밀번호는 사용 기한이 없어 설치 뒤 늦게 로그인해도 됩니다(담당자에게 발급·초기화한 임시 비밀번호는 72시간).
4. 임시 비밀번호 파일을 지웁니다.

   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env exec backend rm /data/initial-admin-password.txt
   ```

5. 설정 → 사이트 설정에서 기관 이름, 로고, 푸터를 넣습니다.
6. 담당자 계정을 만듭니다.

## 5. HTTPS

운영에서는 반드시 HTTPS를 씁니다. 두 가지 방법이 있습니다.

- **기관 앞단 장비에서 HTTPS를 처리** (권장)
  - 로드밸런서나 웹방화벽이 인증서를 갖고, `HANUI_HTTP_PORT`로 요청을 넘깁니다.
  - 앞단 장비는 `X-Forwarded-For`(방문자 주소)와 `X-Forwarded-Proto: https` 헤더를 보내야 합니다.
  - `HANUI_FRONT_PROXY`에 앞단 장비의 주소를 넣습니다. 이 주소에서 온 헤더만 믿습니다.
  - 넣지 않으면 모든 방문자가 앞단 장비 주소 하나로 보입니다. 그러면 로그인 제한(같은 주소에서 10분 동안 60번)을 모든 사용자가 함께 쓰게 되고, 변경 기록에도 실제 주소가 남지 않습니다.
- **이 서버의 nginx에 인증서를 넣기**
  - [deploy/nginx/default.conf.template](../deploy/nginx/default.conf.template)에 `listen 443 ssl;`과 인증서 경로를 추가합니다.
    (실제 파일은 `.template` 하나뿐입니다. [deploy/Dockerfile.web](../deploy/Dockerfile.web)이 이것을
    nginx 이미지의 `/etc/nginx/templates/`에 넣고, nginx 진입 스크립트가 환경 변수를 채워 설정을 만듭니다.)
  - compose의 proxy 서비스에 인증서 볼륨과 `443` 포트를 추가합니다.

두 방법 모두 `HANUI_COOKIE_SECURE=true`로 둡니다.

## 6. 백업과 복구

```bash
./deploy/backup.sh                 # backups/ 아래에 db-날짜.dump와 data-날짜.tar.gz를 만듦
./deploy/backup.sh /백업/경로       # 저장할 위치를 지정
```

- 매일 cron으로 돌리고, 백업 파일은 다른 서버나 저장장치에도 보관합니다.
- 보관 기간은 기관 정책을 따릅니다.

```cron
30 2 * * * cd /opt/hanui-cms && ./deploy/backup.sh /backup/hanui-cms >> /var/log/hanui-backup.log 2>&1
```

- 백업 파일은 받은 사람만 읽을 수 있게 만들어집니다. 비밀번호 해시와 비공개 첨부가 들어 있으니 옮길 때도 보호합니다.
- 실패하면 백업 파일을 남기지 않고 오류로 끝납니다. cron 기록에서 실패를 확인합니다.

복구하면 지금 내용이 지워집니다. 먼저 백업을 받은 뒤 복구합니다. 백업을 받은 때와 같은 버전의 HANUI CMS로 복구합니다(버전마다 DB 구조가 다를 수 있음).

```bash
./deploy/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/data-YYYYMMDD-HHMMSS.tar.gz
```

복구 스크립트는 다음 순서로 동작합니다.

1. 백업 파일이 깨지지 않았는지 먼저 확인합니다. 깨졌으면 아무것도 바꾸지 않고 끝납니다.
2. 백엔드, 공개 사이트, proxy를 멈춥니다.
3. DB를 비우고 백업 내용을 한 번에 넣습니다. 넣다가 실패하면 넣기 전 상태로 돌아갑니다.
4. 데이터 폴더는 임시 폴더에 다 푼 뒤에 지금 파일과 바꿉니다.
5. 서비스를 다시 켭니다.

중간에 실패하면 어느 단계에서 멈췄는지 알려 주고, 서비스는 멈춘 채로 둡니다.

## 7. 인터넷이 막힌 망에 설치하기

**배포판 묶음**(3-1)은 이미지가 들어 있어 그대로 옮겨 설치하면 됩니다. 인터넷이 필요 없습니다.

소스로 직접 빌드한 이미지를 옮길 때만 아래처럼 합니다.

1. 인터넷이 되는 PC에서 3-2의 빌드까지 마칩니다. 또는 `./release/build.sh linux/amd64`로 배포판 묶음을 직접 만듭니다(대상 서버의 아키텍처로).
2. 이미지를 파일로 저장해 대상 서버로 옮긴 뒤 불러옵니다.

   ```bash
   docker save hanui-cms-backend:1.0.0 hanui-cms-rules:1.0.0 hanui-cms-public:1.0.0 hanui-cms-proxy:1.0.0 postgres:16-alpine | gzip > hanui-cms-images.tar.gz
   gunzip -c hanui-cms-images.tar.gz | docker load      # 대상 서버에서
   ```

3. 대상 서버에서는 빌드 없이 실행합니다(`.env`의 `HANUI_VERSION`이 불러온 이미지의 버전과 같아야 함).

   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --no-build
   ```

## 8. 운영 명령

| 할 일 | 명령 (`dc` = `docker compose -f deploy/docker-compose.yml --env-file deploy/.env`) |
| --- | --- |
| 상태 보기 | `dc ps` |
| 로그 보기 | `dc logs -f backend` (서비스 이름: `proxy`, `public`, `backend`, `rules`, `db`) |
| 백엔드 파일 로그 | `dc exec backend ls /data/logs` (변경 기록은 관리자 화면 → 변경 기록) |
| 멈추기 / 켜기 | `dc stop` / `dc up -d` |
| 새 버전으로 바꾸기 | **배포판 묶음:** 새 묶음을 풀고, 이전 폴더의 `.env`를 새 폴더로 복사한 뒤 `./install.sh`(먼저 백업할지 묻고, 이미지를 바꾸고, 다시 켬). **소스:** 소스를 받고 `./deploy/install.sh`. 데이터는 Docker 볼륨에 있어 폴더를 바꿔도 그대로입니다. DB 변경은 백엔드가 켜질 때 자동으로 적용됩니다. 문제가 생기면 이전 버전 묶음으로 다시 `./install.sh`를 실행한 뒤 업그레이드 전 백업으로 복구합니다(6장). |
| DB 비밀번호 바꾸기 | `.env`만 바꾸면 적용되지 않습니다(처음 켤 때 DB에 저장됨). `dc exec db psql -U hanui -d hanui_cms -c "ALTER USER hanui PASSWORD '새 비밀번호'"` 실행 뒤 `.env`를 바꾸고 `dc up -d`. |
| 모두 지우기 (데이터 포함) | `dc down -v`. **되돌릴 수 없으므로** 먼저 백업합니다. |

## 9. 문제 해결

- **켤 때 "Pool overlaps with other one on this address space" 오류가 납니다**
  - Docker 내부망 대역 `172.31.250.0/24`가 서버의 다른 망과 겹치는 경우입니다.
  - [deploy/docker-compose.yml](../deploy/docker-compose.yml)에서 `subnet`, proxy의 `ipv4_address`, `HANUI_TRUSTED_PROXIES` 세 곳을 같은 새 대역으로 바꿉니다.

- **로그인해도 다시 로그인 화면으로 돌아옵니다**
  - HTTP로 접속하면서 `HANUI_COOKIE_SECURE=true`인 경우입니다.
  - HTTPS로 접속하거나, 시험할 때만 `false`로 바꿉니다.
- **글을 저장할 때 "본문 정리 기능을 잠시 쓸 수 없습니다"(503)가 나옵니다**
  - 본문 규칙 도우미(`rules`)가 꺼져 있거나 토큰이 맞지 않는 경우입니다.
  - `dc logs rules`를 확인합니다.
  - 백엔드 상태 확인 결과는 `DEGRADED`로 나옵니다.
- **백엔드가 `healthy`가 되지 않습니다**
  - `dc logs backend`에서 DB 연결 오류나 `HANUI_INITIAL_ADMIN_PASSWORD` 규칙 오류를 확인합니다.
  - 비밀번호 규칙: 영문·숫자·특수문자 중 2종류 이상이면 10자 이상, 3종류 이상이면 8자 이상. 공백과 아이디(`admin`)는 넣을 수 없습니다.

## 10. 삭제(제거)

HANUI CMS를 서버에서 완전히 지우는 절차입니다. **데이터(DB·올린 파일)까지 지워지며 되돌릴 수 없으니**, 필요하면 먼저 `./deploy/backup.sh`로 백업해 다른 곳에 옮겨 둡니다.

1. 서비스를 멈추고 컨테이너·내부망·데이터 볼륨(`hanui-cms_db`, `hanui-cms_data`)을 지웁니다.

   ```bash
   docker compose -f deploy/docker-compose.yml --env-file deploy/.env down -v
   ```

2. 빌드한 이미지를 지웁니다.

   ```bash
   docker image rm $(docker image ls "hanui-cms-*" -q)
   docker image rm postgres:16-alpine     # 다른 곳에서 쓰지 않을 때만
   ```

3. 설치 폴더(소스·`deploy/.env`)와 백업 폴더(`backups/` 또는 cron에 지정한 곳)를 지웁니다. `deploy/.env`에는 비밀번호가 들어 있으므로 남기지 않습니다.
4. 백업을 cron에 등록했다면 그 줄도 지웁니다(`crontab -e`).
5. 확인: 아래 명령의 결과가 모두 비어 있으면 삭제가 끝난 것입니다.

   ```bash
   docker ps -a --filter name=hanui-cms -q
   docker volume ls --filter name=hanui-cms -q
   docker network ls --filter name=hanui-cms -q
   docker image ls "hanui-cms-*" -q
   ```
