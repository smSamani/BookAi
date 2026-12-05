// Node's test runner gives the aggregate count independently of stdout.
// Never record test names, raw assertion messages, stdout, or customer data.
import { relative } from "node:path";

export default async function* evidenceReporter(events) {
  const failedTestFiles=new Set();
  let summary=null,reportedSkip=false,suiteSkipped=false,reportedTodo=false;
  for await(const event of events){
    if(event.type==="test:pass"||event.type==="test:fail"){
      if(event.data?.skip!==undefined&&event.data.skip!==false){
        reportedSkip=true;
        if(event.data.details?.type==="suite")suiteSkipped=true;
      }
      if(event.data?.todo!==undefined&&event.data.todo!==false)reportedTodo=true;
    }
    if(event.type!=="test:summary")continue;
    const data=event.data;
    if(data.file||data.entryFile){
      if(!data.success&&failedTestFiles.size<10){
        const file=relative(process.cwd(),data.entryFile||data.file).replaceAll("\\","/");
        if(/^(?:server|agent)\/tests\/[A-Za-z0-9_./-]+\.test\.js$/.test(file)&&!file.split("/").includes(".."))failedTestFiles.add(file);
      }
      continue;
    }
    // Exactly one root summary must be emitted.
    if(summary!==null){summary=false;continue;}
    const c=data.counts||{};
    summary={testCount:c.tests,passCount:c.passed,failCount:c.failed,skippedCount:c.skipped,
      cancelledCount:c.cancelled,todoCount:c.todo,success:data.success};
  }
  if(summary&&typeof summary==="object")yield JSON.stringify({...summary,reportedSkip,suiteSkipped,reportedTodo,failedTestFiles:[...failedTestFiles]})+"\n";
}
