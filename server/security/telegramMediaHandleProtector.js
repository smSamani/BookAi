import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const FILE_ID=/^[A-Za-z0-9_-]{1,512}$/u;
export function validTelegramFileId(value){return typeof value==="string"&&FILE_ID.test(value);}

// Separate key purpose and authenticated message scope. The protected file
// reference is never projected into metadata, logs, normalized turns or models.
export function createTelegramMediaHandleProtector({key}={}){
  const root=Buffer.isBuffer(key)?key:typeof key==="string"?Buffer.from(key,"base64"):null;
  if(root?.length!==32)throw new TypeError("Fixture media handle key is invalid.");
  const derived=Buffer.from(hkdfSync("sha256",root,Buffer.from("bookai-telegram-media-v1"),Buffer.from("file-reference"),32));
  function aad(scope){return Buffer.from(JSON.stringify([scope.botScope,scope.conversationId,scope.messageId,scope.consentEpoch,scope.automationGeneration]));}
  function protect(fileId,scope){
    if(!validTelegramFileId(fileId))throw new TypeError("Invalid provider file reference.");
    const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",derived,iv);
    cipher.setAAD(aad(scope));
    const ciphertext=Buffer.concat([cipher.update(fileId,"utf8"),cipher.final()]);
    return ["mf1",iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),ciphertext.toString("base64url")].join(".");
  }
  function reveal(envelope,scope){
    try {
      const [version,iv,tag,ciphertext,...extra]=String(envelope).split(".");
      if(version!=="mf1"||extra.length||![iv,tag,ciphertext].every(value=>/^[A-Za-z0-9_-]+$/.test(value||"")))throw new Error();
      const decipher=createDecipheriv("aes-256-gcm",derived,Buffer.from(iv,"base64url"));
      decipher.setAAD(aad(scope));decipher.setAuthTag(Buffer.from(tag,"base64url"));
      const fileId=Buffer.concat([decipher.update(Buffer.from(ciphertext,"base64url")),decipher.final()]).toString("utf8");
      if(!validTelegramFileId(fileId))throw new Error();
      return fileId;
    }catch{throw new Error("Protected media reference could not be authenticated.");}
  }
  return Object.freeze({protect,reveal});
}
