# milog

개인용 상벌심의·상점·휴가 원장입니다. 웹 회원가입이 없으며 처음 실행하면 빈 DB로 시작합니다. 군 관련 민감정보나 부대·작전 정보는 입력하지 마세요.

![데스크톱 화면](screenshots/desktop.png)

## 로컬 개발

Node.js 24, pnpm 11.25.0, Bash, OpenSSL, Docker Compose v2를 사용합니다. 아래 명령은 저장소 루트에서 실행합니다. pnpm이 없다면 `npm install -g pnpm@11.25.0`으로 설치합니다.

```bash
bash scripts/env.sh local
pnpm install --frozen-lockfile
docker compose -f compose.yaml -f compose.dev.yaml up -d --wait db
pnpm run migrate
read -rs -p '새 비밀번호: ' PW
printf '%s' "$PW" | pnpm run user myid
unset PW
pnpm dev
```

http://localhost:3000 에서 로그인하세요. 아이디는 영문, 숫자, 밑줄, 점, 하이픈 3~40자입니다. 비밀번호는 12자 이상, UTF-8 72바이트 이하로 정하고 끝 공백은 사용하지 마세요. 계정 생성은 한 번만 실행합니다. 개발용 Compose 설정은 DB 포트를 127.0.0.1에만 연결합니다.

### 환경변수

`scripts/env.sh`는 최초 1회만 실행합니다. 기존 환경은 .env.example을 참고해 직접 수정하세요. .env는 Git, 이미지, 공유 파일에서 제외합니다.

| 이름 | 값 |
| --- | --- |
| POSTGRES_PASSWORD | 내장 DB 초기 비밀번호. 스크립트가 24바이트 난수의 16진수 표현을 생성합니다. 기존 볼륨에서는 환경변수 변경만으로 암호가 바뀌지 않습니다. |
| DATABASE_URL | 개발에서는 postgres://milog:PASSWORD@127.0.0.1:5432/milog 형식. Compose 내장 DB 사용 시 이 줄을 삭제해 db 호스트를 자동 선택합니다. |
| NEXTAUTH_SECRET | 세션 암호화용 난수. 32바이트 이상을 안전하게 보관하세요. 교체하면 기존 세션이 무효가 됩니다. |
| NEXTAUTH_URL | 앱의 외부 원점. 로컬은 http://localhost:3000, 인터넷 공개 시 실제 HTTPS 주소를 사용합니다. |
| APP_PORT | Compose 앱이 호스트 루프백에 바인딩할 포트. 기본값 3000 |

직접 호스팅한 외부 PostgreSQL은 DATABASE_URL만 교체합니다. URL 예약 문자를 인코딩하고 컨테이너에서 접근 가능한 호스트와 인증서 검증이 가능한 TLS 연결을 사용하세요. DB 계정에는 대상 DB와 마이그레이션 스키마 생성 권한이 필요합니다. 내장 DB를 시작하지 않으려면 `docker compose up -d --build --no-deps app`을 실행합니다. Compose 설정 해석을 위해 POSTGRES_PASSWORD 값은 유지합니다.

## 단일 서버 배포

새 서버에서 다음을 실행합니다. 개발용 .env를 재사용한다면 local용 DATABASE_URL 줄을 삭제하고 compose.dev.yaml로 실행했던 db를 기본 설정으로 재생성하세요. 볼륨 이름이 달라지지 않도록 프로젝트 이름을 유지합니다.

```bash
bash scripts/env.sh
# 공개 배포 시 .env의 NEXTAUTH_URL을 실제 https 주소로 변경
docker compose up -d --build
docker compose logs -f app
# Ready 확인 후 Ctrl+C로 로그 보기 종료
read -rs -p '새 비밀번호: ' PW
printf '%s' "$PW" | docker compose exec -T app node cli/user.js myid
unset PW
```

앱은 시작할 때 Drizzle 마이그레이션을 적용합니다. 수동 실행은 `docker compose exec app node cli/migrate.js`입니다. 새 버전은 백업 후 `docker compose up -d --build`로 반영하세요. ARM64 서버에서는 다중 아키텍처 기반 이미지와 해당 서버용 의존성으로 네이티브 빌드합니다. 별도 신뢰 CA가 필요한 환경에서는 `docker build --secret id=ca,src=/path/to/ca.crt -t milog-app .` 후 프로젝트 이름 milog로 `docker compose up -d --no-build`를 사용합니다.

### HTTPS

기본 Compose는 DB 포트를 공개하지 않고 앱만 호스트 127.0.0.1에 연결합니다. 호스트에 Caddy를 설치하고 DNS A/AAAA 레코드를 서버로 연결한 뒤 80, 443만 웹 트래픽에 허용하세요. Caddyfile 예시의 호스트를 실제 도메인으로 바꾸고 Caddy를 다시 로드합니다.

```caddy
your-domain.example {
    reverse_proxy 127.0.0.1:3000
}
```

NEXTAUTH_URL도 동일한 HTTPS 원점으로 설정하고 앱을 재생성하세요. 프록시는 원래 Host와 HTTPS 프로토콜을 전달해야 합니다. 운영 쿠키는 Secure, HttpOnly입니다. 로그인 제한은 단일 프로세스에서 1분당 아이디별 6회, 전체 40회입니다. 공개 서버에서는 프록시에도 IP별 제한을 권장합니다.

### PostgreSQL 백업 및 복원

```bash
umask 077
docker compose exec -T db pg_dump -U milog -d milog -Fc > milog.dump
docker compose exec -T db pg_restore -l < milog.dump
# 기존 DB를 유지하고 새 DB에 복원
docker compose exec -T db createdb -U milog milog_restore
docker compose exec -T db pg_restore -U milog -d milog_restore --no-owner --exit-on-error < milog.dump
```

복원본을 확인하려면 DATABASE_URL 마지막 DB 이름을 milog_restore로 바꾸고 앱을 재생성합니다. 덤프에는 암호 해시와 개인 기록이 있으므로 암호화해 별도 보관하세요. 설정의 JSON 내보내기는 사용자 기록 확인용입니다. 볼륨을 삭제하는 `down -v`는 피하세요.

## 사용과 계산 방식

1. 설정에서 전환 기준을 지정하고 초기 보유량을 등록합니다. 여러 번 입력하면 합산됩니다. 기존 초기 기록을 눌러 수정하거나 삭제할 수 있습니다.
2. 상벌심의에서 연도와 회차를 찾고 심의를 등록합니다. 해당 사항 없음은 회차만 저장합니다. 기록 완료를 선택하면 사유와 점수 등을 이어서 입력합니다. 회차 저장 후 추가 패널을 닫으면 빈 완료 회차가 남으므로 필요하면 회차를 눌러 삭제하세요. 회차를 삭제하면 연결된 원장 항목도 삭제됩니다.
3. 상벌심의의 변동 이력에서 독립 기록을 포함해 수정합니다. 누적 획득은 상점 획득 유형의 합입니다. 보유 상점은 초기값, 벌점, 수동 조정, 전환을 모두 반영합니다. 전환 한 번에 1일을 지급합니다.
4. 휴가 탭의 휴가 추가는 지급, 휴가 등록은 일정 입력입니다. 시작일과 종료일을 모두 포함하며 실제 차감은 정수 일 단위로 수정할 수 있습니다. 일정을 눌러 상태를 변경합니다. 예정은 사용 가능 일수에서만 제외하고 사용 완료는 실제로 차감합니다. 취소는 양쪽에서 제외합니다.
5. 잔액은 입력된 상태 기준입니다. 날짜에 따라 자동 사용 처리하지 않습니다. 과거 누락분을 보충할 수 있게 휴가 초과 사용과 정정으로 인한 음수 잔액은 표시합니다. 상점이 모자라면 새 전환은 차단합니다.

## 개발과 테스트

```bash
pnpm run generate     # lib/schema.ts 변경 후 생성된 SQL 검토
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

### 구조

- `app/`에 App Router 페이지, 대시보드, Radix 입력 패널, Server Action, 인증 및 내보내기 경로, PWA 매니페스트가 있습니다.
- `components/ui/`는 shadcn/ui 버튼입니다. Tailwind CSS와 Pretendard를 사용합니다.
- `lib/auth.ts`는 NextAuth Credentials, bcrypt, 7일 JWT 세션을 관리합니다. `lib/schema.ts`와 `drizzle/`은 PostgreSQL 스키마와 마이그레이션입니다.
- `lib/ledger.ts`는 Zod 검증 후 사용자 행을 잠가 쓰기를 직렬화합니다. 요청 UUID를 원장 기본 키로 사용합니다. 전환은 당시 기준과 두 변동량을 한 행에 저장합니다. 사용 휴가는 고유한 휴가 ID로 연결해 같은 휴가의 차감이 겹치지 않습니다.
- `lib/model.ts`에서 잔액, 서울 기준 오늘 날짜, 연간 24회차를 계산합니다. 개인 사용 규모를 전제로 한 사용자의 전체 이력을 한 번에 읽습니다.
- `scripts/`는 환경 설정과 CLI, `tests/`는 Vitest 및 Playwright 시나리오입니다. `screenshots/`의 예시는 앱에 자동 입력되지 않습니다.

참고 문서 [Next.js](https://nextjs.org/docs/app/getting-started/installation) · [Drizzle](https://orm.drizzle.team/docs/get-started/postgresql-new) · [NextAuth](https://next-auth.js.org/providers/credentials) · [shadcn/ui](https://ui.shadcn.com/docs/installation/manual)
