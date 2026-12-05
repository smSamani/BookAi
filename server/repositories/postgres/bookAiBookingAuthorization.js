// A durable reserved operation with no positive outcome is unresolved even
// after customer re-consent. Only a later, explicitly acknowledged staff
// release is allowed to clear the automation hold.
export const UNRESOLVED_BOOKING_AUTHORIZATION = `
  submission.status IN ('processing','completed','failed')
  AND submission.bookai_booking_authorization_json IS NOT NULL
  AND COALESCE(submission.bookai_result_json->'directive'->>'action','') NOT IN ('BOOKING_CREATED','BOOKING_ALREADY_CREATED')
  AND NOT EXISTS (
    SELECT 1 FROM bookai_automation_events event
    WHERE event.conversation_id=submission.conversation_id
      AND event.action='release' AND event.booking_review_acknowledged
      AND event.generation_after > (submission.bookai_booking_authorization_json->>'automationGeneration')::bigint
  )`;

export async function hasUnresolvedBookingAuthorization(executor,conversationId,excludeTurnId=null) {
  const result=await executor.query(`SELECT 1 FROM normalized_turns submission
    WHERE submission.conversation_id=$1 AND ($2::uuid IS NULL OR submission.id<>$2)
      AND ${UNRESOLVED_BOOKING_AUTHORIZATION} LIMIT 1`,[conversationId,excludeTurnId]);
  return result.rowCount>0;
}
