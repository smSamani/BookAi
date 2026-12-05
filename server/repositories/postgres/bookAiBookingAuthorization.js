// Unresolved reservations survive consent changes, takeover and conversation rollover.
// A separate, exact audited Core review is required; old blanket release flags
// are historical evidence only and cannot authorize a new booking.
export const UNRESOLVED_BOOKING_AUTHORIZATION = `
  submission.status IN ('processing','completed','failed')
  AND submission.bookai_booking_authorization_json IS NOT NULL
  AND COALESCE(submission.bookai_result_json->'directive'->>'action','') NOT IN ('BOOKING_CREATED','BOOKING_ALREADY_CREATED')
  AND NOT EXISTS (
    SELECT 1 FROM bookai_booking_review_resolutions resolution
    WHERE resolution.source_turn_id=submission.id AND (
      resolution.outcome='created' OR EXISTS (
        SELECT 1 FROM booking_idempotency_records fence
        WHERE fence.id=resolution.core_fence_record_id AND fence.status='fenced'
          AND fence.idempotency_key=submission.bookai_booking_authorization_json->>'idempotencyKey'
      )
    )
  )`;

export async function listUnresolvedBookingAuthorizations(executor,conversationId,excludeTurnId=null) {
  const result=await executor.query(`SELECT submission.id,submission.conversation_id,submission.status,
    submission.bookai_booking_authorization_json AS authorization
    FROM normalized_turns submission JOIN conversations source ON source.id=submission.conversation_id
    JOIN conversations current ON current.channel_identity_id=source.channel_identity_id
    WHERE current.id=$1 AND ($2::uuid IS NULL OR submission.id<>$2)
      AND ${UNRESOLVED_BOOKING_AUTHORIZATION}
    ORDER BY submission.created_at,submission.id LIMIT 100`,[conversationId,excludeTurnId]);
  return result.rows;
}

export async function hasUnresolvedBookingAuthorization(executor,conversationId,excludeTurnId=null) {
  return (await listUnresolvedBookingAuthorizations(executor,conversationId,excludeTurnId)).length>0;
}
