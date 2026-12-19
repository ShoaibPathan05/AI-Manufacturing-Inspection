#!/usr/bin/env bash
set -euo pipefail

PERSIST_ROOT="${RENDER_DISK_PATH:-/var/data}"

# Ensure persistent subdirectories exist when Render disk is mounted
mkdir -p \
  "${PERSIST_ROOT}/storage/inspection-videos" \
  "${PERSIST_ROOT}/storage/inspection-images" \
  "${PERSIST_ROOT}/storage/reference-images" \
  "${PERSIST_ROOT}/storage/inspection-evidence" \
  "${PERSIST_ROOT}/storage/inspection-reports" \
  "${PERSIST_ROOT}/tmp" \
  "${PERSIST_ROOT}/ai-model/weights/pretrained" \
  "${PERSIST_ROOT}/ai-model/patchcore_artifacts/backbones" \
  "${PERSIST_ROOT}/ai-model/manifests"

# Preserve tracked template manifests onto persistent disk if not yet present
if [ -d "/app/ai-model/manifests.seed" ]; then
  cp -n /app/ai-model/manifests.seed/* "${PERSIST_ROOT}/ai-model/manifests/" 2>/dev/null || true
fi

# Point ai-model artifact directories to Render Persistent Disk
for sub in weights patchcore_artifacts manifests; do
  target="${PERSIST_ROOT}/ai-model/${sub}"
  link="/app/ai-model/${sub}"
  if [ -L "${link}" ]; then
    rm -f "${link}"
  elif [ -d "${link}" ]; then
    rm -rf "${link}"
  fi
  ln -s "${target}" "${link}"
done

export TMPDIR="${PERSIST_ROOT}/tmp"
export TEMP="${PERSIST_ROOT}/tmp"
export TMP="${PERSIST_ROOT}/tmp"

cd /app/backend
alembic upgrade head

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1
