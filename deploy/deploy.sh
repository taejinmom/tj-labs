#!/usr/bin/env sh
# 운영 배포 — GitHub 에서 빌드해 둔 이미지를 받아 재시작만 한다 (서버에서 빌드하지 않음)
#   ./deploy/deploy.sh             main 최신 커밋의 이미지
#   ./deploy/deploy.sh <커밋해시>  그 커밋의 이미지로 (되돌릴 때)
# 이미지가 아직 없으면(빌드 중) 받기에서 멈추고 기존 컨테이너는 그대로 — GitHub Actions 'build-images' 가 끝난 뒤 다시 실행
# 전체를 함수로 감싼 이유: git pull 이 이 파일을 바꿔도 실행 중인 내용이 섞이지 않게
set -eu

main() {
  cd "$(dirname "$0")/.."
  git pull --ff-only
  TAG="${1:-$(git rev-parse HEAD)}"
  export IMAGE_TAG="$TAG"

  # 되돌릴 때 쓰게 지금 돌던 버전은 남긴다
  PREV="$(docker inspect tj-labs-api --format '{{.Config.Image}}' 2>/dev/null | sed 's/.*://' || true)"

  echo "▶ 이미지 받기: $IMAGE_TAG"
  docker compose -f docker-compose.prod.yml pull api web
  echo "▶ 재시작"
  docker compose -f docker-compose.prod.yml up -d --no-build
  # nginx 는 bind mount 로 설정을 읽으므로 파일만 바뀌어도 reload 필요 (다운타임 X)
  docker compose -f docker-compose.prod.yml exec -T nginx nginx -s reload 2>/dev/null || true
  # 이미지가 쌓이면 디스크와 도커 메모리를 먹는다 — 이번 버전과 직전 버전만 남기고 지운다
  docker images --format '{{.Repository}}:{{.Tag}}' | grep '/tj-labs-' | while read -r img; do
    t="${img##*:}"
    [ "$t" = "$IMAGE_TAG" ] || [ "$t" = "$PREV" ] || docker rmi "$img" >/dev/null 2>&1 || true
  done
  docker image prune -f >/dev/null
  docker builder prune -f >/dev/null 2>&1 || true
  docker compose -f docker-compose.prod.yml ps
}

main "$@"
