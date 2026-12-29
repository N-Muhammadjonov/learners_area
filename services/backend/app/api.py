"""Compose the API routers and own the background worker lifecycle."""
from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI

from . import main as core
from .request_lifecycle import control
from .runtime_config import academy_enabled

LOG = logging.getLogger(__name__)


async def _rejected_account_cleanup():
    """Enforce seven-day rejection retention while this API worker is running."""
    while True:
        try:
            from .accounts_extra_port import purge_rejected_accounts
            await purge_rejected_accounts()
        except asyncio.CancelledError:
            raise
        except Exception:
            LOG.exception('Rejected account retention cleanup failed')
        await asyncio.sleep(3600)


@asynccontextmanager
async def lifespan(_app):
    from .security import warn_deployment_settings
    warn_deployment_settings()
    worker_state = control.start()
    from .ai_runtime import control as ai_control
    ai_state = ai_control.state()  # Anchor private deduplication for this worker lifespan.
    probes=[asyncio.create_task(_rejected_account_cleanup())]
    if (academy_enabled() and os.getenv('TUITION_PROVIDER_SANDBOX') == '1'
            and os.getenv('TUITION_SANDBOX_OUTBOX') == '1'):
        from .finance_outbox import run_sandbox_worker
        probes.append(asyncio.create_task(run_sandbox_worker(core.pool)))
    if os.getenv('MEDIA_READINESS_CHECK')=='1':
        from .media_readiness import log_probe
        probes.append(asyncio.create_task(log_probe()))
    if os.getenv('DICTIONARY_WORKER_URL'):
        from .step17_dictionary_read_port import log_readiness
        probes.append(asyncio.create_task(log_readiness()))
    from .dictionary_editorial_publication import production_target, run as publish_editorial
    if production_target(os.environ):
        probes.append(asyncio.create_task(publish_editorial()))
    try:
        yield
    finally:
        for probe in probes:
            if not probe.done():probe.cancel()
        if probes:await asyncio.gather(*probes,return_exceptions=True)
        from .access_events import bus
        from .live_classes_port import chat_bus
        try:
            await control.drain(state=worker_state)
        finally:
            try:
                await ai_control.close(state=ai_state)
            finally:
                try:
                    await asyncio.wait_for(asyncio.gather(bus.close(), chat_bus.close(), return_exceptions=True), timeout=5)
                except (TimeoutError, OSError):
                    LOG.warning('Access-event shutdown grace expired')
                finally:
                    await core.close_pool()


app = FastAPI(title='Learners Area FastAPI', docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
app.add_middleware(core.SecureTransport)
app.include_router(core.router)
from .workspace_preferences import router as workspace_router
app.include_router(workspace_router)


from .migration_phase2 import install as _install_phase2
_install_phase2(app)

from .admin_authoring_port import install as _install_admin_authoring_port
_install_admin_authoring_port(app)

from .learner_admin_port import install as _install_learner_admin_port
_install_learner_admin_port(app)

from .support_reports_port import install as _install_support_reports_port
_install_support_reports_port(app)

from .lesson_writing_port import install as _install_lesson_writing_port
_install_lesson_writing_port(app)

from .writing_exam_read_port import install as _install_writing_exam_read_port
_install_writing_exam_read_port(app)

from .speaking_catalog_port import install as _install_speaking_catalog_port
_install_speaking_catalog_port(app)

from .vocabulary_packs_port import install as _install_vocabulary_packs_port
_install_vocabulary_packs_port(app)

from .exam_lifecycle_port import install as _install_exam_lifecycle
_install_exam_lifecycle(app)

from .writing_submissions_port import install as _install_writing_submissions
_install_writing_submissions(app)

from .owner_ai_control_port import install as _install_owner_ai_control
_install_owner_ai_control(app)

from .auth_google_start_port import install as _install_google_start
_install_google_start(app)
from .internal_bot_ready_port import install as _install_internal_bot_ready
_install_internal_bot_ready(app)

from .content_capabilities_port import install as _install_content_capabilities
_install_content_capabilities(app)

from .bot_operations_port import install as _install_bot_operations
_install_bot_operations(app)

from .telegram_preferences_port import install as _install_telegram_preferences
_install_telegram_preferences(app)

from .telegram_settings_port import install as _install_telegram_settings
_install_telegram_settings(app)

from .telegram_notification_queue_port import install as _install_telegram_queue
_install_telegram_queue(app)
from .telegram_ops_port import install as _install_telegram_ops
_install_telegram_ops(app)

from .telegram_admins_port import install as _install_telegram_admins
_install_telegram_admins(app)

from .telegram_broadcast_port import install as _install_telegram_broadcast
_install_telegram_broadcast(app)

from .telegram_directory_port import install as _install_telegram_directory
_install_telegram_directory(app)

from .telegram_support_drafts_port import install as _install_telegram_support
_install_telegram_support(app)
from .center_admin_port import install as _install_center_admin
_install_center_admin(app)
from .telegram_extra_port import install as _install_telegram_extra
_install_telegram_extra(app)
from .accounts_extra_port import install as _install_accounts_extra
_install_accounts_extra(app)
from .video_progress_port import install as _install_video_progress
_install_video_progress(app)
from .content_import_catalog_port import install as _install_content_import_catalog
_install_content_import_catalog(app)
from .retention_admin_port import install as _install_retention_admin
_install_retention_admin(app)
from .grammar_bundle_import_port import install as _install_grammar_bundle_import
_install_grammar_bundle_import(app)
from .assignable_content_port import install as _install_assignable
_install_assignable(app)
from .admission_decision_port import install as _install_admission_decision
_install_admission_decision(app)

from .video_answers_join_port import install as _install_video_answers_join
_install_video_answers_join(app)

from .speaking_workflow_port import install as _install_speaking_workflow
_install_speaking_workflow(app)
from .reading_feedback_port import install as _install_reading_feedback
_install_reading_feedback(app)
from .writing_admin_content_port import install as _install_writing_admin_content
_install_writing_admin_content(app)

from .step15_basic_port import install as _install_step15_basic
_install_step15_basic(app)

from .retention_authoring_port import install as _install_retention_authoring
_install_retention_authoring(app)

from .writing_translation_port import install as _install_writing_translation
_install_writing_translation(app)


from .step16_lessons_port import install as _install_step16_lessons
_install_step16_lessons(app)

from .step16_bank_port import install as _install_step16_bank
_install_step16_bank(app)

from .step16_telegram_user_port import install as _install_step16_telegram_user
_install_step16_telegram_user(app)

from .step16_stealing_port import install as _install_step16_stealing
_install_step16_stealing(app)

from .step16_units_prompts_port import install as _install_units_prompts
_install_units_prompts(app)

from .step16_leaderboard_port import install as _install_step16_leaderboard
_install_step16_leaderboard(app)

from .step16_vocab_library_port import install as _install_step16_vocab_library
_install_step16_vocab_library(app)

from .step17_admin_safe_port import install as _install_step17_admin_safe
_install_step17_admin_safe(app)
from .step17_access_events_port import install as _install_step17_access
_install_step17_access(app)
from .step17_dictionary_read_port import install as _install_step17_dictionary_read
_install_step17_dictionary_read(app)
from .step17_stealing_workflow_port import install as _install_step17_stealing_workflow
_install_step17_stealing_workflow(app)
from .step17_mcq_port import install as _install_step17_mcq
_install_step17_mcq(app)
from .step17_speaking_write_port import install as _install_step17_speaking_write
_install_step17_speaking_write(app)
from .step17_listening_start_port import install as _install_step17_listening_start
_install_step17_listening_start(app)
from .step17_listening_course_port import install as _install_step17_listening_course
_install_step17_listening_course(app)
from .step17_listening_work_port import install as _install_step17_listening_work
_install_step17_listening_work(app)

from .step18_telegram_auth_port import install as _install_step18_telegram_auth
_install_step18_telegram_auth(app)
from .step18_telegram_admission_port import install as _install_step18_telegram_admission
_install_step18_telegram_admission(app)
from .step19_bot_delete_port import install as _install_step19_bot_delete
_install_step19_bot_delete(app)
from .step19_vocab_srs_port import install as _install_step19_vocab_srs
_install_step19_vocab_srs(app)
from .telegram_handoff_port import install as _install_telegram_handoff
_install_telegram_handoff(app)
from .step19_telegram_exchange_port import install as _install_step19_exchange
_install_step19_exchange(app)
from .step19_uploads_speaking_port import install as _install_step19_uploads
_install_step19_uploads(app)
from .step19_vocab_games_port import install as _install_step19_vocab_games
_install_step19_vocab_games(app)

from .step20_lesson_editor_port import install as _install_step20_lesson_editor
_install_step20_lesson_editor(app)
from .step20_media_port import install as _install_step20_media
_install_step20_media(app)
from .step20_upload_finalize_port import install as _install_step20_upload_finalize
_install_step20_upload_finalize(app)
from .step20_retention_transitions_port import install as _install_step20_retention_transitions
_install_step20_retention_transitions(app)

from .step21_lesson_reads_port import install as _install_step21_lesson_reads
_install_step21_lesson_reads(app)

from .step21_packs_port import install as _install_step21_packs
_install_step21_packs(app)

from .step21_reading_port import install as _install_step21_reading
_install_step21_reading(app)

from .step21_sourced_vocab import install as _install_step21_sourced_vocab
_install_step21_sourced_vocab(app)

from .step21_retention_reads import install as _install_step21_retention_reads
_install_step21_retention_reads(app)

from .step21_safe_reads_port import install as _install_step21_safe_reads
_install_step21_safe_reads(app)

from .step21_academic_start_port import install as _install_step21_academic_start
_install_step21_academic_start(app)

from .step21_meaning_access import install as _install_step21_meaning
_install_step21_meaning(app)

from .step21_dictionary_entry_save import install as _install_step21_dictionary
_install_step21_dictionary(app)

from .step21_history_port import install as _install_step21_history
_install_step21_history(app)

from .step21_assignments_create import install as _install_step21_assignments_create
_install_step21_assignments_create(app)

from .step21_vocabulary_create import install as _install_step21_vocabulary_create
_install_step21_vocabulary_create(app)
from .step21_listening_authored_reads import install as _install_step21_listening_authored_reads
_install_step21_listening_authored_reads(app)

from .step22_study_writes import install as _install_step22_study
_install_step22_study(app)
from .step22_resources_port import install as _install_step22_resources
_install_step22_resources(app)
from .step22_listening_submit import install as _install_step22_listening_submit
_install_step22_listening_submit(app)

from .step22_upload_port import install as _install_step22_upload
_install_step22_upload(app)
from .step22_speaking_deletion import install as _install_step22_speaking_deletion
_install_step22_speaking_deletion(app)
from .step22_speaking_patch import install as _install_step22_speaking_patch
_install_step22_speaking_patch(app)

from .step23_vocab_lookup import install as _install_step23_vocab_lookup
_install_step23_vocab_lookup(app)
from .step23_version_preview import install as _install_step23_version_preview
_install_step23_version_preview(app)
from .step23_typing import install as _install_step23_typing
_install_step23_typing(app)
from .step23_typing_legacy import install as _install_step23_typing_legacy
_install_step23_typing_legacy(app)
from .step23_grade import install as _install_step23_grade
_install_step23_grade(app)
from .step23_translation_answer import install as _install_step23_translation_answer
_install_step23_translation_answer(app)
from .step23_stealing_practice import install as _install_step23_stealing_practice
_install_step23_stealing_practice(app)
from .step23_activation_check import install as _install_step23_activation_check
_install_step23_activation_check(app)

from .step24_live_partner import install as _install_step24_live_partner
_install_step24_live_partner(app)

from .step25_google_callback import install as _install_step25_google_callback
_install_step25_google_callback(app)
from .step25_speaking_material_create import install as _install_step25_speaking_material_create
_install_step25_speaking_material_create(app)

from .step26_owner_handover import install as _install_owner_handover
_install_owner_handover(app)
from .academy_branches_port import install as _install_academy_branches
_install_academy_branches(app)
from .step26_owner_transfer import install as _install_owner_transfer
_install_owner_transfer(app)
from .step26_listening_convert import install as _install_listening_convert
_install_listening_convert(app)
from .step26_dictionary_owner_read import install as _install_dictionary_owner_read
_install_dictionary_owner_read(app)

from .step26_dictionary_discard import install as _install_dictionary_discard
_install_dictionary_discard(app)

from .step27_dictionary_edit import install as _install_step27_dictionary_edit
_install_step27_dictionary_edit(app)
from .step27_listening_authored_write import install as _install_step27_listening_authored_write
_install_step27_listening_authored_write(app)
from .step31_version_publication import install as _install_step31_version_publication
_install_step31_version_publication(app)
from .step27_publication import install as _install_step27_publication
_install_step27_publication(app)
from .step27_retention_policy import install as _install_step27_retention_policy
_install_step27_retention_policy(app)
from .step28_search import install as _install_step28_search
_install_step28_search(app)
from .step29_lesson_revision import install as _install_step29_lesson_revision
_install_step29_lesson_revision(app)
from .step30_admin_video_lessons import install as _install_step30_admin_video_lessons
_install_step30_admin_video_lessons(app)

from .step31_learning_production import install as _install_step31_learning_production
_install_step31_learning_production(app)

from .step32_grammar_practice import install as _install_step32_grammar_practice
_install_step32_grammar_practice(app)
from .step32_writing_submit import install as _install_step32_writing_submit
_install_step32_writing_submit(app)
from .step32_speaking_submit import install as _install_step32_speaking_submit
_install_step32_speaking_submit(app)
from .step33_assignment import install as _install_step33_assignment
_install_step33_assignment(app)
from .step34_reading_import import install as _install_step34_reading_import
_install_step34_reading_import(app)
from .step35_retention_attempts import install as _install_step35_retention_attempts
_install_step35_retention_attempts(app)
from .step36_student_export import install as _install_step36_student_export
_install_step36_student_export(app)
from .step37_reports import install as _install_step37_reports
_install_step37_reports(app)
from .step38_content_validate import install as _install_step38_content_validate
_install_step38_content_validate(app)

from .step39_listening_conversion import install as _install_step39_listening_conversion
_install_step39_listening_conversion(app)
from .step39_content_import import install as _install_step39_content_import
_install_step39_content_import(app)
from .step39_dictionary_publish import install as _install_step39_dictionary_publish
_install_step39_dictionary_publish(app)
from .step40_content_drafts import install as _install_step40_content_drafts
_install_step40_content_drafts(app)

from .writing_study_port import install as _install_writing_study
_install_writing_study(app)

from .article_progress_port import install as _install_article_progress
_install_article_progress(app)

from .coin_port import install as _install_coin_economy
_install_coin_economy(app)
from .coin_economy_port import install as _install_coin_daily_gifts
_install_coin_daily_gifts(app)

from .live_classes_port import install as _install_live_classes
_install_live_classes(app)

from .mock_system_port import install as _install_mock_system
_install_mock_system(app)
from .riwi_port import install as _install_riwi_port
_install_riwi_port(app)

from .study_time import install as _install_study_time
_install_study_time(app)

# Register legacy 7/30-day APIs and the new sequenced 30-day planner.
# Keep their route groups separate to preserve existing clients.
from .study_plan_port import router as _study_plan_router
app.include_router(_study_plan_router)
from .study_plan_month_port import router as _study_plan_month_router
app.include_router(_study_plan_month_router)
from .study_plan_thirty_port import install as _install_study_plan_thirty
_install_study_plan_thirty(app)
from .study_plan_level_port import install as _install_plan_level_check
_install_plan_level_check(app)

from .guardian_port import install as _install_guardian
_install_guardian(app)
from .tuition_port import install as _install_tuition
_install_tuition(app)
from .self_service_payment_port import install as _install_self_service_payments
_install_self_service_payments(app)
from .prepaid_services_port import install as _install_prepaid_services
_install_prepaid_services(app)
from .academy_workbench_port import install as _install_academy_workbench
_install_academy_workbench(app)
from .academy_assistant_port import install as _install_academy_assistant
_install_academy_assistant(app)
from .study_plan_staff_port import install as _install_study_plan_staff
_install_study_plan_staff(app)
from .academy_groups_port import install as _install_academy_groups
_install_academy_groups(app)
