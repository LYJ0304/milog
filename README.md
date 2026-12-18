# milog

군 복무 중 상벌심의 결과와 휴가를 기록하는 개인용 웹 앱입니다. 상점과 벌점을 합산하고, 포상휴가 전환과 휴가 사용 내역을 반영해 남은 일수를 계산합니다.

[화면 미리보기](screenshots/) · [로컬 개발과 테스트](docs/setup.md) · [서버 배포](docs/setup.md#단일-서버-배포) · [백업과 복원](docs/setup.md#postgresql-백업-및-복원)

## Docker로 시작하기

Bash, OpenSSL, Docker Compose v2가 필요합니다. 저장소 루트에서 실행하세요.

```bash
bash scripts/env.sh
docker compose up -d --build
```

처음 한 번만 `docker compose logs app`에서 `Ready`를 확인한 뒤 계정을 만드세요. 비밀번호는 12자 이상, UTF-8 기준 72바이트 이하로 입력하세요.

```bash
read -rs -p '새 비밀번호: ' PW
printf '%s' "$PW" | docker compose exec -T app node cli/user.js myid
unset PW
```

[localhost:3000](http://localhost:3000)에서 `myid`로 로그인하세요. 이후에는 `docker compose up -d`만 실행하면 됩니다.

군 관련 민감정보나 부대·작전 정보는 입력하지 마세요.
