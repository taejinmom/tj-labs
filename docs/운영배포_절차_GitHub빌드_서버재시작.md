# 운영 배포 절차 — GitHub 에서 이미지 빌드, 서버는 받아서 재시작

## 한 줄 요약
`main` 에 push 하면 GitHub Actions 가 API·웹 이미지를 만들고, 운영 서버에서 `./deploy/deploy.sh` 를 실행하면 그 이미지를 받아 1분 안에 재시작한다. 서버에서 빌드하지 않는다.

## 작업 맥락
- 작성일: 2026-12-10
- 운영 서버: Oracle Cloud (x86_64, 메모리 1GB). 접속 이름 `e2`(`~/.ssh/config`), 프로젝트 폴더 `~/tj-labs`
- 바꾼 이유: 서버에서 직접 빌드하면 18분 걸리고 그동안 서버가 느려졌다. 바꾼 뒤 배포 65초.

## 배포 순서

> Claude 에게는 "배포해 줘" 라고만 하면 아래 순서대로 진행한다.

| 단계 | 할 일 | 명령 / 확인 |
|---|---|---|
| 1 | 운영 DB 백업 | 아래 「백업」 명령. 결과에 `ok` 확인 |
| 2 | `dev` 를 `main` 으로 올리기 | `git push origin dev dev:main` (main 이 dev 에 포함돼 있을 때만 — 앞으로만 감기) |
| 3 | 이미지 빌드 기다리기 | GitHub → Actions → `build-images` 가 초록색이 될 때까지 (보통 몇 분) |
| 4 | 서버에서 받아서 재시작 | `ssh e2 "cd ~/tj-labs && git pull --ff-only && ./deploy/deploy.sh"` |
| 5 | 확인 | `https://tj-labs.dev/login` 200, `docker logs tj-labs-api` 에 `successfully started` |

### 1) 백업
```
ssh e2 'cd ~/tj-labs && ts=$(date +%Y%m%d_%H%M%S) && python3 -c "
import sqlite3
s=sqlite3.connect(\"deploy/data/dev.db\"); d=sqlite3.connect(\"deploy/backups/manual_before_deploy_$ts.db\"); s.backup(d); d.close()
print(\"backup\", \"$ts\", sqlite3.connect(\"deploy/backups/manual_before_deploy_$ts.db\").execute(\"pragma integrity_check\").fetchone()[0])
"'
```

### 3) 빌드 끝났는지 서버에서 확인 (GitHub 화면 대신)
```
SHA=$(git rev-parse main)
ssh e2 "for n in api web; do docker manifest inspect ghcr.io/taejinmom/tj-labs-\$n:$SHA >/dev/null 2>&1 && echo \$n:ok || echo \$n:아직; done"
```
둘 다 `ok` 면 4단계로. GitHub API 를 15초마다 조회하면 조회 한도(시간당 60번)에 걸리니 이 방법을 쓴다.

## 되돌리기
- 이전 버전 이미지로: `ssh e2 "cd ~/tj-labs && ./deploy/deploy.sh <이전 커밋 해시>"`
- 이미지는 커밋마다 남아 있어서 빌드 없이 1분 안에 돌아간다.
- DB 를 되돌려야 하면 1단계 백업 파일을 `deploy/data/dev.db` 로 복사한 뒤 재시작한다(API 를 먼저 멈출 것).

## 영향 범위 & 주의할 점
- **DB 변경(마이그레이션)** 은 API 가 켜질 때 자동 적용된다. 로그에 `All migrations have been successfully applied` 또는 `No pending migrations` 가 보여야 한다.
- **`docker compose up -d --build api web` 처럼 서비스를 골라 올리지 않는다.** 백업 컨테이너(`tj-labs-db-backup`)가 빠질 수 있다. `deploy.sh` 는 전체를 올린다.
- **이미지는 공개**(ghcr.io). 저장소가 공개라 내용은 같고, `.env`·DB 는 이미지에 들어가지 않는다(`.dockerignore`, 그리고 CI 는 git 에 있는 파일만 본다).
- **운영 `.env` 에 새 값이 필요한 변경**이면 4단계 전에 서버 `.env` 에 넣는다(값은 대화·문서에 적지 않는다).
- 비상시(GitHub 장애 등) 서버에서 직접 빌드: `docker compose -f docker-compose.prod.yml up -d --build` (18분, 서버 느려짐).

## 다음 액션 / 확인 요청
- [ ] 백업 파일은 서버 디스크 안에만 있다. 가끔 서버 밖으로 복사해 둘 것
- [ ] 빌드 끝나면 자동 배포까지 하려면: 서버 접속 키를 GitHub Secrets 에 등록 + Oracle 방화벽에서 GitHub 접속 허용 필요 (지금은 안전하게 수동)

## 참고
- 빌드 설정: `.github/workflows/build-images.yml`
- 서버 배포 스크립트: `deploy/deploy.sh`
- 운영 compose: `docker-compose.prod.yml` (`image:` 가 ghcr.io 이미지, `build:` 는 비상용)
