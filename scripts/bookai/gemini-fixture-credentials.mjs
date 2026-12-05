import { open, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { isGeminiFixtureKey } from "../../agent/src/orchestration/geminiFixtureModel.js";

export async function readGeminiFixtureKeys(){
  const keys=[];
  for(const i of [1,2,3]){
    const path="/workspace/.bookai-test/gemini-key-"+i;
    if(await realpath(path)!==path)throw new Error("Invalid Gemini private credential location.");
    const fd=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
    try{
      const stat=await fd.stat();
      if(!stat.isFile()||(stat.mode&0o077)!==0||stat.uid!==process.getuid()||stat.size>256)throw new Error("Unsafe Gemini credential file.");
      const key=(await fd.readFile("utf8")).trim();
      if(!isGeminiFixtureKey(key))throw new Error("Invalid Gemini fixture credential.");
      keys.push(key);
    }finally{await fd.close();}
  }
  return keys;
}
