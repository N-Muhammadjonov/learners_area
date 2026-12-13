"""Read earned media coverage in the same statement as the plan completion.

Playback position is a resume bookmark. It is insufficient evidence of learning.
Standalone TED uses the server-clock coverage collected by media_heartbeat.
The signed-in player reports duration for un-timed embeds. Never shrink the
assessment window below the farthest position or count a seek as watched time.
"""
from .coin_policy import MAX_RATE, MEDIA_SLICE_MS, MIN_WALL_S

# Negative buckets encode the covered bounds of each media slice. Exclude
# control markers (-2) and count only slices with actual server-clock credit
# earned during the study window. Credit a content interval once even at 2x.
VIDEO_COMPLETION = f"""
SELECT p.completed_at
FROM video_lesson_progress p
JOIN video_lessons v ON v.id=p.video_lesson_id
CROSS JOIN LATERAL (
  SELECT 1000::bigint * CASE WHEN v.duration_seconds>0 THEN v.duration_seconds
       WHEN p.playback_duration_seconds>={int(MIN_WALL_S)} THEN greatest(p.watched_seconds,p.playback_duration_seconds)
       END AS length_ms
) d
WHERE p.user_id=$1 AND p.video_lesson_id=$2 AND p.state='completed'
  AND p.completed_at BETWEEN $3 AND $4
  AND v.lesson_id IS NULL AND v.is_active AND v.media_kind='video'
  AND (v.publication_state='published' OR (v.publication_state='scheduled' AND v.publish_at<=$4))
  AND d.length_ms>0
  AND NOT EXISTS (
      SELECT 1 FROM video_lesson_questions q WHERE q.video_lesson_id=v.id
      AND (p.answers->q.id::text->'correct') IS DISTINCT FROM 'true'::jsonb
  )
  AND (
    SELECT sum(least(c.credited_ms::bigint*{int(MAX_RATE)},
            greatest(0,least(b.credited_ms % {MEDIA_SLICE_MS+1},
                        d.length_ms-c.bucket::bigint*{MEDIA_SLICE_MS}) - b.credited_ms/{MEDIA_SLICE_MS+1})))
    FROM coin_media_coverage c
    JOIN coin_media_coverage b ON b.user_id=c.user_id AND b.media_id=c.media_id
      AND b.bucket=-10-c.bucket
    WHERE c.user_id=p.user_id AND c.media_id=v.id::text AND c.bucket>=0
      AND c.credited_ms>0 AND c.updated_at BETWEEN $3 AND $4
      AND b.updated_at BETWEEN $3 AND $4
  ) * 5 >= d.length_ms * 4
"""
