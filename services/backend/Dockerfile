FROM node:24-bookworm-slim AS browser-bundler
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY frontend/vanilla/ ./frontend/vanilla/
COPY services/backend/app/ ./services/backend/app/
COPY scripts/bundle_browser.mjs scripts/riwi-site-catalog.mjs ./scripts/
RUN node scripts/riwi-site-catalog.mjs && node scripts/bundle_browser.mjs

FROM python:3.14-slim AS assets
WORKDIR /build
COPY frontend/vanilla/ ./frontend/vanilla/
COPY services/backend/app/ ./services/backend/app/
# Browser assets and RIWI knowledge are built independently, then packaged together.
COPY --from=browser-bundler /build/services/backend/app/data/riwi_site_catalog.json ./services/backend/app/data/riwi_site_catalog.json
COPY scripts/build_native_assets.py ./scripts/build_native_assets.py
COPY --from=browser-bundler /build/bundle-output/ ./bundle-output/
RUN pip install --no-cache-dir rjsmin==1.2.5 rcssmin==1.2.2 \
    && LA_BROWSER_BUNDLES=/build/bundle-output python scripts/build_native_assets.py

FROM python:3.14-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
# PostgreSQL tools support the pre-deploy recovery rehearsal. ffprobe verifies Mock audio.
# Prevent Debian from creating a persistent default PostgreSQL cluster.
RUN mkdir -p /etc/postgresql-common \
    && echo 'create_main_cluster = false' > /etc/postgresql-common/createcluster.conf \
    && apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libicu-dev postgresql-17 postgresql-client-17 \
    && ffprobe -version > /dev/null \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/app
COPY services/backend/requirements.txt ./services/backend/requirements.txt
RUN pip install --no-cache-dir -r services/backend/requirements.txt
COPY services/backend/app/ ./services/backend/app/
COPY services/backend/migrate_academy.py ./services/backend/migrate_academy.py
COPY services/backend/migrate_self_service_payments.py ./services/backend/migrate_self_service_payments.py
COPY services/backend/migrate_prepaid_services.py ./services/backend/migrate_prepaid_services.py
COPY services/backend/migrations/ ./services/backend/migrations/
COPY services/backend/tools/ ./services/backend/tools/
COPY supabase/migrations/20261130024500_preserve_assessment_history_and_index_writing.sql ./supabase/migrations/20261130024500_preserve_assessment_history_and_index_writing.sql
COPY supabase/migrations/20261130025000_finance_audit_append_only.sql ./supabase/migrations/20261130025000_finance_audit_append_only.sql
COPY supabase/migrations/20261130032500_branch_receivable_openings.sql ./supabase/migrations/20261130032500_branch_receivable_openings.sql
COPY supabase/migrations/20261130033000_telegram_update_leases.sql ./supabase/migrations/20261130033000_telegram_update_leases.sql
COPY supabase/migrations/20261201080000_writing_prompt_snapshots.sql ./supabase/migrations/20261201080000_writing_prompt_snapshots.sql
COPY supabase/migrations/20261201080100_mock_grading_current_and_export_retries.sql ./supabase/migrations/20261201080100_mock_grading_current_and_export_retries.sql
COPY supabase/migrations/20261201080300_translation_answer_claim.sql ./supabase/migrations/20261201080300_translation_answer_claim.sql
COPY supabase/migrations/20261201080301_vocabulary_usage_evaluation_reference.sql ./supabase/migrations/20261201080301_vocabulary_usage_evaluation_reference.sql
COPY supabase/migrations/20261201080302_learning_evaluation_recovery.sql ./supabase/migrations/20261201080302_learning_evaluation_recovery.sql
COPY supabase/migrations/20261211193533_writing_feedback_half_band.sql ./supabase/migrations/20261211193533_writing_feedback_half_band.sql
COPY supabase/migrations/20261212050000_study_plan_repair_revision.sql ./supabase/migrations/20261212050000_study_plan_repair_revision.sql
# Ship the generated same-commit site guide, never the stale checkout snapshot.
COPY --from=assets /build/services/backend/app/data/riwi_site_catalog.json ./services/backend/app/data/riwi_site_catalog.json
COPY services/backend/assets/ ./services/backend/assets/
COPY services/backend/contracts/ ./services/backend/contracts/
COPY services/live-signal/server.py ./services/live-signal/server.py
COPY --from=assets /build/frontend/vanilla/build/ ./frontend/vanilla/build/
COPY scripts/serve.py ./scripts/serve.py
ENV PYTHONUNBUFFERED=1 HOST=0.0.0.0 PORT=8000 APP_ENV=production
EXPOSE 8000
CMD ["python", "scripts/serve.py"]
