# tj-labs — Claude 작업 안내

## 브랜치
- `main` = 운영과 같은 상태. 배포할 때만 `dev` 를 앞으로만 감아 올린다.
- `dev` = 평소 작업 브랜치.

## 운영 배포 ("배포해 줘")
- 순서·명령·되돌리기: `docs/운영배포_절차_GitHub빌드_서버재시작.md` 를 그대로 따른다.
- 요약: 운영 DB 백업 → `dev` 를 `main` 으로 push → GitHub Actions `build-images` 완료 확인 → `ssh e2 "cd ~/tj-labs && git pull --ff-only && ./deploy/deploy.sh"` → 접속·로그 확인.
- 서버에서 직접 빌드(`--build`)하지 않는다(메모리 1GB, 18분). 비상시만.
- 운영 서버 파일 수정·재시작은 그때마다 사용자 지시를 받은 뒤에 한다.

## 지키는 것
- 비밀값(`.env`, 관리자 비밀번호, OAuth 비밀값)은 대화·문서·커밋에 적지 않는다.
- `.env`, `*.db`, 로그, `scripts/seed-production.mjs` 는 커밋하지 않는다.
- `packages/db/prisma/migrations/migration_lock.toml` 은 Windows 줄바꿈 차이만 생기므로 커밋하지 않는다.
- 내전 통계 작업 기록: `docs/scrim-stats-작업노트.md`
