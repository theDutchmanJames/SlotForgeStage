'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
// Single-process app checks must finish their assertions; exit zero alone is not proof.
module.exports=function run(script: string,out: string,timeout=120000,{windowsHide=true}={}){
 fs.mkdirSync(out,{recursive:true});
 const runId=randomUUID(),completion=path.join(out,'completion.json');
 const env: NodeJS.ProcessEnv={...process.env,SF_UI_QA_RUN_ID:runId,SF_UI_QA_COMPLETION:completion};delete env.ELECTRON_RUN_AS_NODE;
 const fd=fs.openSync(path.join(out,'launcher.log'),'w');let result;
 try{result=spawnSync(require('electron'),[path.resolve(__dirname,script),...(process.platform==='linux'&&process.env.CI?['--no-sandbox']:[])],{env,stdio:['ignore',fd,fd],windowsHide,timeout});}finally{fs.closeSync(fd);}
 if(result.error)throw result.error;
 require('./qa-completion.cts').verify(completion,runId,result.status);
 console.log(script+' completed; evidence: '+out);
};
