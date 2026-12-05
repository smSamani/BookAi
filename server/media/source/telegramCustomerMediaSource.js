import { MediaProcessingError } from "../errors.js";
import { assertUuid } from "../validation/mediaPolicy.js";
import { TELEGRAM_CONSENT_NOTICE_VERSION } from "../../repositories/postgres/postgresTelegramConsentRepository.js";

export function createTelegramCustomerMediaSource({pool,adapter,protector}={}){
  if(!pool?.query||typeof adapter?.openMediaStream!=="function"||!protector?.reveal)throw new TypeError("Fixture media source is unavailable.");
  const denied=()=>new MediaProcessingError("media_provider_unavailable","Current customer media grant is unavailable.",{retryable:false});
  async function current(messageId,{executor=pool,forUpdate=false}={}){
    if(forUpdate&&executor===pool)throw denied();
    const result=await executor.query(`SELECT handle.*,message.content_type,message.metadata_json
      FROM telegram_customer_media_handles handle
      JOIN messages message ON message.id=handle.message_id AND message.conversation_id=handle.conversation_id
      JOIN conversations conversation ON conversation.id=handle.conversation_id AND conversation.status='active'
      JOIN channel_identities identity ON identity.id=conversation.channel_identity_id AND identity.channel='telegram'
      JOIN telegram_customer_consents consent ON consent.identity_id=identity.id AND consent.status='granted' AND consent.notice_version=$3
      WHERE handle.message_id=$1 AND handle.bot_scope=$2 AND handle.file_id_ciphertext IS NOT NULL
        AND identity.channel_metadata_json->>'botScope'=handle.bot_scope
        AND message.channel='telegram' AND message.direction='inbound' AND message.sender_channel_identity_id=identity.id
        AND handle.consent_epoch=consent.last_command_sequence::text
        AND handle.automation_generation=conversation.automation_generation::text
        AND message.metadata_json->>'consentEpoch'=handle.consent_epoch
        AND message.metadata_json->>'automationGeneration'=handle.automation_generation
      ${forUpdate?'FOR NO KEY UPDATE OF consent,conversation,handle':''}`,
      [messageId,adapter.botScope,TELEGRAM_CONSENT_NOTICE_VERSION]);
    if(!result.rows[0])throw denied();
    return result.rows[0];
  }
  return Object.freeze({
    async open({messageId,contentType,signal}={}){
      const id=assertUuid(messageId,"messageId");
      const row=await current(id);
      if(row.content_type!==contentType)throw denied();
      const scope={botScope:row.bot_scope,conversationId:row.conversation_id,messageId:id,consentEpoch:row.consent_epoch,automationGeneration:row.automation_generation};
      async function assertCurrent(options){await current(id,options);}
      let opened;
      try{
        const fileId=protector.reveal(row.file_id_ciphertext,scope);
        opened=await adapter.openMediaStream({fileId,contentType,signal,declaredMimeType:row.metadata_json?.mediaMimeType,durationMs:row.metadata_json?.mediaDurationMs,assertCurrent});
      }catch{throw denied();}
      async function* stream(){
        await assertCurrent();
        let checkedBytes=0,lastCheck=Date.now();
        for await(const chunk of opened.stream){
          checkedBytes+=chunk.byteLength;
          if(checkedBytes>=256*1024||Date.now()-lastCheck>=1000){
            await assertCurrent();checkedBytes=0;lastCheck=Date.now();
          }
          yield chunk;
        }
        await assertCurrent();
      }
      return {...opened,stream:stream(),assertCurrent};
    },
    async release({messageId}={}){
      await pool.query("UPDATE telegram_customer_media_handles SET file_id_ciphertext=NULL WHERE message_id=$1 AND bot_scope=$2",[assertUuid(messageId,"messageId"),adapter.botScope]);
    },
  });
}
