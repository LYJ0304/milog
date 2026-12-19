<p align="center">
  <img src="src/app/icon.svg" width="80" height="80" alt="">
</p>

<h1 align="center">milog</h1>

<p align="center">
  <strong>나의 복무 기록</strong><br>
  상벌점부터 남은 휴가까지 한눈에 확인하세요.
</p>

<p align="center">
  <a href="#docker로-시작하기">시작하기</a> ·
  <a href="docs/setup.md">로컬 개발과 테스트</a> ·
  <a href="docs/setup.md#단일-서버-배포">서버 배포</a> ·
  <a href="docs/setup.md#postgresql-백업-및-복원">백업과 복원</a>
</p>

## 주요 기능

- **상벌심의 기록** — 회차별 심의 결과를 기록하면 상점과 벌점을 합산합니다.
- **포상휴가 전환** — 설정한 전환 기준에 따라 상점을 포상휴가로 바꿉니다.
- **휴가 관리** — 연가와 포상휴가의 사용 계획과 내역을 기록하고 남은 일수를 확인합니다.

## Docker로 시작하기

Bash, OpenSSL, Docker Compose v2가 필요합니다. 저장소 루트에서 실행하세요.

```bash
bash scripts/setup/env.sh
./scripts/compose.sh local up -d --build
```

`./scripts/compose.sh local logs app`에서 `Ready`를 확인하고 [localhost:3000](http://localhost:3000)에서 **회원가입**을 선택하세요. 아이디와 비밀번호를 입력하고 군 구분(육군·해군·공군)과 입대일을 지정하면 자동으로 로그인됩니다. 복무 정보는 설정에서 확인할 수 있습니다. 이후에는 `./scripts/compose.sh local up -d`만 실행하면 됩니다.

외부에 공개하면 로그인 화면에 접근할 수 있는 누구나 가입할 수 있습니다. 가입 요청은 앱 프로세스당 1분에 20회로 제한합니다.

군 관련 민감정보나 부대·작전 정보는 입력하지 마세요.

## GHCR 이미지로 배포하기

이미지가 발행된 후에는 서버에서 빌드 없이 실행할 수 있습니다. 새 서버에서는 먼저 `bash scripts/setup/env.sh`로 환경 파일을 만드세요. `.env`에 `APP_IMAGE=ghcr.io/lyj0304/milog:TAG`를 추가하고 `TAG`를 발행된 태그로 바꾸세요. `NEXTAUTH_URL`에는 실제 HTTPS 주소를 지정하고 내장 DB를 쓰면 `DATABASE_URL`은 비워 두세요.

```bash
./scripts/compose.sh prod config --quiet
./scripts/compose.sh prod pull
./scripts/compose.sh prod up -d --no-build
./scripts/compose.sh prod logs app
```

앱은 시작 시 마이그레이션을 실행합니다. 계정 생성과 백업 등 이후 명령에도 `./scripts/compose.sh prod`를 사용하세요.
