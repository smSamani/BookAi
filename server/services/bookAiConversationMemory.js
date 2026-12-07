import { assertGeneratedTestSchema, isClearlyTestDatabaseName } from "../db/testSafety.js";
import { withTransaction } from "../db/transaction.js";
import { createPostgresTelegramConsentRepository } from "../repositories/postgres/postgresTelegramConsentRepository.js";
import { buildConversationContext, MEMORY_MODEL, MEMORY_RETENTION_MS, memoryDigest, normalizedLexicalText, safeMemoryExcerpt, serviceConceptVector } from "../../agent/src/orchestration/conversationMemory.js";

const MAX_SOURCE_ROWS=400;
const sameGrant=(a,b)=>a&&b&&a.conversationId===b.conversationId&&a.consentEpoch===b.consentEpoch&&a.automationGeneration===b.automationGeneration;

// A bounded, local derived index. The caller cannot supply historical IDs or
// override the source conversation; every source is joined to the active grant.
export function createBookAiConversationMemory({pool,clock=()=>new Date()}={}){
  if(!pool?.connect)throw new TypeError("A PostgreSQL pool is required.");
  async function verifyFixture(client){
    const identity=(await client.query(`SELECT pg_catalog.current_schema() AS schema,pg_catalog.current_database() AS db,
      pg_catalog.pg_get_userbyid(n.nspowner)=current_user AS owned FROM pg_catalog.pg_namespace n
      WHERE n.nspname=pg_catalog.current_schema()`)).rows[0];
    if(!identity?.owned||!isClearlyTestDatabaseName(identity?.db))throw new Error("Memory requires an owned isolated fixture database.");
    const schema=assertGeneratedTestSchema(identity.schema);
    await client.query(`SET LOCAL search_path TO "${schema}", pg_catalog`);
    return schema;
  }
  async function load({conversationId,normalizedTurnId,grant,query,activeWorkflows=[],start=null,end=null,speaker=null}){
    return withTransaction(pool,async client=>{
      await verifyFixture(client);
      await client.query("SET LOCAL lock_timeout = '2s'");
      await client.query("SET LOCAL statement_timeout = '2s'");
      await client.query("SET LOCAL transaction_timeout = '8s'");
      const current=await createPostgresTelegramConsentRepository({executor:client})
        .loadTurnGrant({conversationId,normalizedTurnId,forUpdate:true});
      if(!sameGrant(current,grant))return null;
      const now=new Date(clock());
      if((start!==null&&!Number.isFinite(Date.parse(start)))||(end!==null&&!Number.isFinite(Date.parse(end)))||(start&&end&&Date.parse(start)>=Date.parse(end))||(speaker!==null&&!["customer","agent"].includes(speaker)))throw new TypeError("Invalid memory search filter.");
      start=start?new Date(start).toISOString():null;end=end?new Date(end).toISOString():null;
      const cutoff=new Date(now.getTime()-MEMORY_RETENTION_MS).toISOString();
      const scope=[conversationId,normalizedTurnId,grant.consentEpoch,grant.automationGeneration,cutoff];
      const anchors=await client.query(`SELECT DISTINCT COALESCE(target.external_message_id,source.metadata_json->>'replyToExternalMessageId') AS external_id,
          target.id AS message_id
        FROM normalized_turn_memberships member JOIN messages source ON source.id=member.message_id
        LEFT JOIN messages target ON target.id=source.reply_to_message_id AND target.conversation_id=source.conversation_id
        WHERE member.normalized_turn_id=$2 AND member.conversation_id=$1
          AND (source.reply_to_message_id IS NOT NULL OR source.metadata_json ? 'replyToExternalMessageId')
        LIMIT 2`,scope.slice(0,2));
      const anchor=anchors.rows.length===1?anchors.rows[0]:null;
      const result=await client.query(`WITH current_turn AS (
        SELECT created_at,id FROM normalized_turns WHERE id=$2 AND conversation_id=$1
      ) SELECT m.id, m.created_at, m.external_message_id, m.sender_type, m.direction, m.sanitized_text,
          CASE WHEN m.direction='inbound' THEN (SELECT mm.normalized_turn_id FROM normalized_turn_memberships mm WHERE mm.message_id=m.id AND mm.conversation_id=m.conversation_id)::text
            ELSE m.metadata_json->>'sourceTurnId' END AS source_turn_id,
          cache.embedding,cache.embedding_model,cache.vector_digest,
          (m.id=$6::uuid OR m.external_message_id=$7::text) AS is_anchor
        FROM messages m JOIN conversations c ON c.id=m.conversation_id CROSS JOIN current_turn t
        LEFT JOIN bookai_conversation_memory cache ON cache.message_id=m.id AND cache.conversation_id=m.conversation_id
          AND cache.consent_epoch::text=$3 AND cache.automation_generation::text=$4
          AND cache.expires_at>$9::timestamptz
        WHERE m.conversation_id=$1 AND m.channel='telegram' AND m.content_type='text'
          AND m.created_at > $5::timestamptz AND m.created_at <= $9::timestamptz AND m.sanitized_text IS NOT NULL
          AND m.metadata_json->>'consentEpoch'=$3
          AND COALESCE(m.metadata_json->>'automationGeneration','0')=$4
          AND (
            (m.direction='inbound' AND m.sender_type='customer' AND m.sender_channel_identity_id=c.channel_identity_id
              AND EXISTS(SELECT 1 FROM normalized_turn_memberships mm JOIN normalized_turns past ON past.id=mm.normalized_turn_id
                WHERE mm.message_id=m.id AND mm.conversation_id=m.conversation_id AND past.status='completed'
                  AND (past.created_at,past.id)<(t.created_at,t.id)))
            OR
            (m.direction='outbound' AND m.sender_type='agent' AND m.recipient_channel_identity_id=c.channel_identity_id
              AND m.status IN ('sent','delivered','read')
              AND EXISTS(SELECT 1 FROM normalized_turns past WHERE past.id::text=m.metadata_json->>'sourceTurnId'
                AND past.conversation_id=m.conversation_id AND past.status='completed'
                AND (past.created_at,past.id)<(t.created_at,t.id)))
          )
      ORDER BY is_anchor DESC NULLS LAST,m.created_at DESC,m.id DESC LIMIT $8 FOR SHARE OF m`,
      [...scope,anchor?.message_id||null,anchor?.external_id||null,MAX_SOURCE_ROWS,now.toISOString()]);
      // Expired entries are never read. Bounded per-conversation cleanup and
      // transactional invalidation triggers keep the derived store separate from source/audit retention.
      await client.query(`DELETE FROM bookai_conversation_memory WHERE conversation_id=$1
        AND (expires_at<=$2 OR consent_epoch::text<>$3 OR automation_generation::text<>$4 OR NOT (message_id=ANY($5::uuid[])))`,
      [conversationId,now.toISOString(),grant.consentEpoch,grant.automationGeneration,result.rows.map(row=>row.id)]);
      const rows=[],upserts=[],zeroIds=[];
      for(const source of result.rows){
        const text=safeMemoryExcerpt(source.sanitized_text,1200);
        if(!text)continue;
        const derived=serviceConceptVector(text);
        const digest=memoryDigest(derived);
        const embedding=source.embedding_model===MEMORY_MODEL&&source.vector_digest===digest&&source.embedding?.length===96
          ?source.embedding:derived;
        if((source.embedding_model!==MEMORY_MODEL||source.vector_digest!==digest)&&embedding.some(Boolean)){
          upserts.push({message_id:source.id,vector_digest:digest,embedding,expires_at:new Date(new Date(source.created_at).getTime()+MEMORY_RETENTION_MS).toISOString()});
        }
        if(!embedding.some(Boolean))zeroIds.push(source.id);
        rows.push({id:source.id,vectorDigest:digest,role:source.direction==="inbound"?"customer":"agent",createdAt:new Date(source.created_at).toISOString(),text,embedding,sourceTurnId:source.source_turn_id,isAnchor:source.is_anchor===true});
      }
      if(zeroIds.length)await client.query("DELETE FROM bookai_conversation_memory WHERE conversation_id=$1 AND message_id=ANY($2::uuid[])",[conversationId,zeroIds]);
      if(upserts.length)await client.query(`INSERT INTO bookai_conversation_memory(message_id,conversation_id,consent_epoch,automation_generation,vector_digest,embedding_model,embedding,expires_at)
        SELECT item.message_id,$2,$3,$4,item.vector_digest,$5,item.embedding,item.expires_at
        FROM jsonb_to_recordset($1::jsonb) AS item(message_id uuid,vector_digest text,embedding smallint[],expires_at timestamptz)
        ON CONFLICT(message_id) DO UPDATE SET vector_digest=EXCLUDED.vector_digest,embedding_model=EXCLUDED.embedding_model,embedding=EXCLUDED.embedding,expires_at=EXCLUDED.expires_at
        WHERE bookai_conversation_memory.conversation_id=EXCLUDED.conversation_id
          AND bookai_conversation_memory.consent_epoch=EXCLUDED.consent_epoch
          AND bookai_conversation_memory.automation_generation=EXCLUDED.automation_generation`,
      [JSON.stringify(upserts),conversationId,grant.consentEpoch,grant.automationGeneration,MEMORY_MODEL]);
      // Exact tenant-first cosine/trigram scoring. Extension schemas are
      // explicitly qualified because fixture search_path excludes public.
      // Fall back to the local implementations if an optional extension
      // is absent or fails inside its own savepoint.
      const extensions=(await client.query(`SELECT e.extname,quote_ident(n.nspname) AS schema
        FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace
        WHERE e.extname IN ('vector','pg_trgm')`)).rows;
      const nativeSchema=name=>extensions.find(e=>e.extname===name)?.schema;
      let vectorBackend="postgres-array-cosine",lexicalBackend="local-trigram";
      async function optionalNative(name,fn){
        const schema=nativeSchema(name);
        if(!schema)return false;
        await client.query("SAVEPOINT memory_native");
        try{await fn(schema);await client.query("RELEASE SAVEPOINT memory_native");return true;}
        catch{await client.query("ROLLBACK TO SAVEPOINT memory_native");await client.query("RELEASE SAVEPOINT memory_native");return false;}
      }
      const q=serviceConceptVector(query);
      if(q.some(Boolean)&&await optionalNative("vector",async schema=>{
        const native=await client.query(`SELECT message_id,1-(embedding::real[]::${schema}.vector OPERATOR(${schema}.<=>) $1::real[]::${schema}.vector) AS score
          FROM bookai_conversation_memory WHERE conversation_id=$2 AND consent_epoch::text=$3
            AND automation_generation::text=$4 AND expires_at>$5 AND embedding_model=$6
            AND EXISTS(SELECT 1 FROM jsonb_to_recordset($7::jsonb) AS candidate(id uuid,digest text)
              WHERE candidate.id=bookai_conversation_memory.message_id AND candidate.digest=bookai_conversation_memory.vector_digest)`,
          [q,conversationId,grant.consentEpoch,grant.automationGeneration,now.toISOString(),MEMORY_MODEL,
            JSON.stringify(rows.filter(r=>r.embedding.some(Boolean)).map(r=>({id:r.id,digest:r.vectorDigest})))]);
        const scores=new Map(native.rows.map(r=>[r.message_id,Number(r.score)]));
        for(const row of rows)if(scores.has(row.id)&&Number.isFinite(scores.get(row.id)))row.semanticScore=scores.get(row.id);
      }))vectorBackend="pgvector";
      if(rows.length&&await optionalNative("pg_trgm",async schema=>{
        const lexical=await client.query(`SELECT item.id,greatest(${schema}.similarity($1,item.text),${schema}.word_similarity($1,item.text)) AS score
          FROM jsonb_to_recordset($2::jsonb) AS item(id uuid,text text)`,
        [normalizedLexicalText(safeMemoryExcerpt(query,1200)),JSON.stringify(rows.map(({id,text})=>({id,text:normalizedLexicalText(text)})))]);
        const scores=new Map(lexical.rows.map(r=>[r.id,Number(r.score)]));
        for(const row of rows)if(scores.has(row.id))row.lexicalScore=scores.get(row.id);
      }))lexicalBackend="pg_trgm";
      return {...buildConversationContext({rows,query,anchorId:rows.find(row=>row.isAnchor)?.id||null,
        anchorRequested:anchors.rowCount>0,activeWorkflows,start,end,speaker}),retrievalMode:{vectorBackend,lexicalBackend}};
    });
  }
  // Explicit maintenance entry point for owned fixture schemas; no source content is deleted.
  async function purgeExpired(){
    return withTransaction(pool,async client=>{
      const schema=await verifyFixture(client);
      await client.query("SET LOCAL lock_timeout = '2s'");
      await client.query("SET LOCAL statement_timeout = '2s'");
      const result=await client.query(`DELETE FROM "${schema}".bookai_conversation_memory WHERE message_id IN
        (SELECT message_id FROM "${schema}".bookai_conversation_memory WHERE expires_at<=$1 ORDER BY expires_at,message_id LIMIT 500 FOR UPDATE SKIP LOCKED)`,[new Date(clock()).toISOString()]);
      return result.rowCount;
    });
  }
  return Object.freeze({load,purgeExpired});
}
