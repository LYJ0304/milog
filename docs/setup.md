# milog 개발 및 배포

## 디렉터리와 Compose 실행

앱 코드는 `src/`, Drizzle과 Vitest 설정은 `config/`, Docker 파일은 `infra/docker/`에 있습니다. `scripts/`에는 환경 설정(setup), DB 도구(db), 배포 검사(deploy)가 있습니다.

저장소 루트에서 `./scripts/compose.sh` 뒤에 직접 빌드는 `local`, 개발 DB는 `dev`, GHCR 이미지는 `prod`를 지정합니다. 스크립트는 루트를 프로젝트 디렉터리로 유지해 기존 `.env`와 볼륨을 사용합니다. 기존에 프로젝트 이름을 지정했다면 같은 `COMPOSE_PROJECT_NAME`을 유지하세요. 기존 서버에서 루트에 복사한 `compose.prod.yaml`만 사용한다면 기존 명령을 계속 사용할 수 있습니다.

## 로컬 개발

Node.js 24, pnpm 11.25.0, Bash, OpenSSL, Docker Compose v2를 사용합니다. 아래 명령은 저장소 루트에서 실행합니다. pnpm이 없다면 `npm install -g pnpm@11.25.0`으로 설치합니다.

```bash
bash scripts/setup/env.sh local
pnpm install --frozen-lockfile
./scripts/compose.sh dev up -d --wait db
pnpm run migrate
read -rs -p '새 비밀번호: ' PW
printf '%s' "$PW" | pnpm run user myid
unset PW
pnpm dev
```

http://localhost:3000 에서 로그인하세요. 아이디는 영문, 숫자, 밑줄, 점, 하이픈 3~40자입니다. 비밀번호는 8자 이상, UTF-8 72바이트 이하로 정하고 끝 공백은 사용하지 마세요. 계정 생성은 한 번만 실행합니다. 개발용 Compose 설정은 DB 포트를 127.0.0.1에만 연결합니다.

## 개발과 테스트

```bash
pnpm run generate     # src/lib/schema.ts 변경 후 생성된 SQL 검토
pnpm run migrate
pnpm test
pnpm lint
pnpm typecheck
pnpm build
pnpm start
```

테스트는 실제 PostgreSQL에 임시 사용자를 생성하고 정리합니다. 별도 개발 DB를 사용하세요. 브라우저 테스트에는 실행 중인 앱과 Chromium, 기록이 없는 일회용 계정이 필요합니다. 이 테스트는 해당 계정에 기록을 남깁니다.

```bash
read -rs -p '테스트 비밀번호: ' PW
printf '%s' "$PW" | pnpm run user smoketest
TEST_USER=smoketest TEST_PASSWORD="$PW" TEST_URL=http://localhost:3000 CHROMIUM_PATH=/usr/bin/chromium node tests/browser.mjs
unset PW
```

## 환경변수

`scripts/setup/env.sh`는 최초 1회만 실행합니다. 기존 환경은 [환경변수 예시](../.env.example)를 참고해 직접 수정하세요. .env는 Git, 이미지, 공유 파일에서 제외합니다.

| 이름 | 값 |
| --- | --- |
| POSTGRES_PASSWORD | 내장 DB 초기 비밀번호. 스크립트가 24바이트 난수의 16진수 표현을 생성합니다. 기존 볼륨에서는 환경변수 변경만으로 암호가 바뀌지 않습니다. |
| DATABASE_URL | 개발에서는 postgres://milog:PASSWORD@127.0.0.1:5432/milog 형식. Compose 내장 DB 사용 시 이 줄을 삭제해 db 호스트를 자동 선택합니다. |
| NEXTAUTH_SECRET | 세션 암호화용 난수. 32바이트 이상을 안전하게 보관하세요. 교체하면 기존 세션이 무효가 됩니다. |
| NEXTAUTH_URL | 앱의 외부 주소. 로컬은 http://localhost:3000, 인터넷 공개 시 실제 HTTPS 주소를 사용합니다. |
| APP_IMAGE | compose.prod.yaml 전용 필수 값. 발행된 이미지 주소와 태그 또는 다이제스트를 지정합니다. |
| APP_PORT | Compose 앱이 호스트 루프백에 바인딩할 포트. 기본값 3000 |

직접 호스팅한 외부 PostgreSQL은 DATABASE_URL만 교체합니다. URL 예약 문자를 인코딩하고 컨테이너에서 접근 가능한 호스트와 인증서 검증이 가능한 TLS 연결을 사용하세요. DB 계정에는 대상 DB와 마이그레이션 스키마 생성 권한이 필요합니다. 내장 DB를 시작하지 않으려면 `./scripts/compose.sh local up -d --build --no-deps app`을 실행합니다. Compose 설정 해석을 위해 POSTGRES_PASSWORD 값은 유지합니다.

## 단일 서버 배포

미리 발행한 이미지는 [GHCR 배포 절차](../README.md#ghcr-이미지로-배포하기)를 따르세요. 아래는 서버에서 직접 빌드하는 방법입니다.

새 서버에서 다음을 실행합니다. 개발용 .env를 재사용한다면 local용 DATABASE_URL 줄을 삭제하고 compose.dev.yaml로 실행했던 db를 기본 설정으로 재생성하세요. 볼륨 이름이 달라지지 않도록 프로젝트 이름을 유지합니다.

```bash
bash scripts/setup/env.sh
# 공개 배포 시 .env의 NEXTAUTH_URL을 실제 https 주소로 변경
./scripts/compose.sh local up -d --build
./scripts/compose.sh local logs -f app
# Ready 확인 후 Ctrl+C로 로그 보기 종료
read -rs -p '새 비밀번호: ' PW
printf '%s' "$PW" | ./scripts/compose.sh local exec -T app node cli/user.js myid
unset PW
```

앱은 시작할 때 Drizzle 마이그레이션을 적용합니다. 수동 실행은 `./scripts/compose.sh local exec app node cli/migrate.js`입니다. 새 버전은 백업 후 `./scripts/compose.sh local up -d --build`로 반영하세요. ARM64 서버에서는 다중 아키텍처 기반 이미지와 해당 서버용 의존성으로 네이티브 빌드합니다. 별도 신뢰 CA가 필요한 환경에서는 `docker build -f infra/docker/Dockerfile --secret id=ca,src=/path/to/ca.crt -t milog-app .` 후 프로젝트 이름 milog로 `./scripts/compose.sh local up -d --no-build`를 사용합니다.

### HTTPS

기본 Compose는 DB 포트를 공개하지 않고 앱만 호스트 127.0.0.1에 연결합니다. 호스트에 Caddy를 설치하고 DNS A/AAAA 레코드를 서버로 연결한 뒤 80, 443만 웹 트래픽에 허용하세요. Caddyfile 예시의 호스트를 실제 도메인으로 바꾸고 Caddy를 다시 로드합니다.

```caddy
your-domain.example {
    reverse_proxy 127.0.0.1:3000
}
```

NEXTAUTH_URL도 동일한 HTTPS 원점으로 설정하고 앱을 재생성하세요. 프록시는 원래 Host와 HTTPS 프로토콜을 전달해야 합니다. 운영 세션 쿠키에는 Secure와 HttpOnly를 적용합니다. 로그인 제한은 단일 프로세스에서 1분당 아이디별 6회, 전체 40회입니다. 공개 서버에서는 프록시에도 IP별 제한을 권장합니다.

### PostgreSQL 백업 및 복원

GHCR 배포에서는 아래 명령의 `local`을 `prod`로 바꾸세요.

```bash
umask 077
./scripts/compose.sh local exec -T db pg_dump -U milog -d milog -Fc > milog.dump
./scripts/compose.sh local exec -T db pg_restore -l < milog.dump
# 기존 DB를 유지하고 새 DB에 복원
./scripts/compose.sh local exec -T db createdb -U milog milog_restore
./scripts/compose.sh local exec -T db pg_restore -U milog -d milog_restore --no-owner --exit-on-error < milog.dump
```

복원본을 확인하려면 DATABASE_URL 마지막 DB 이름을 milog_restore로 바꾸고 앱을 재생성합니다. 덤프에는 암호 해시와 개인 기록이 있으므로 암호화해 별도 보관하세요. 설정의 JSON 내보내기는 사용자 기록 확인용입니다. 볼륨을 삭제하는 `down -v`는 피하세요.

## ARM64 이미지 발행

PR에서는 CI 검사만 실행합니다. `main`에 푸시하면 같은 커밋의 검사가 통과한 후 GHCR에 `ghcr.io/lyj0304/milog:<커밋 SHA>`를 발행합니다. 발행 전후에 익명 다운로드 권한을 검사합니다. 최초 발행 후 GitHub Packages의 milog 설정에서도 **Private** 표시를 확인하세요.

CI는 발행된 이미지를 digest로 내려받아 Linux ARM64 여부와 임시 DB를 사용한 앱 기동을 검증합니다. 발행 작업은 한 번에 하나씩 실행하며, 검증 시점에 `main`의 최신 커밋인 경우에만 `latest`를 갱신합니다. 배포 시 성공한 작업의 요약에서 `ghcr.io/lyj0304/milog@sha256:…` 전체를 복사해 `APP_IMAGE`로 지정할 수 있습니다. 비공개 이미지를 받으려면 먼저 패키지 읽기 권한이 있는 계정으로 `docker login ghcr.io`를 실행하세요.
