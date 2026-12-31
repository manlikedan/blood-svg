// Guard source-only repository boundaries. This is a narrow secret-pattern
// check, not a substitute for a dedicated secret scanner or human review.
import {execFileSync} from 'node:child_process';
import {lstatSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const files=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
assert(files.length>0,'No tracked source files');
const deny=/(^|\/)(?:\.tools|\.qa|\.vercel|node_modules|bin|dist|work|results|viewer|examples|\.idea|\.vscode|\.env(?:\..*)?)(?:\/|$)|\.(?:zip|tar\.gz|dylib|so|exe|key|p12|pem|svg|png|jpe?g|webp|gif|ico|wasm)$/i;
const signatures=[
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{15,}\b/,
  /(?:https?:\/\/)[^\s/]+:[^\s/]+@[^\s/]+/i,
  /\b(?:\/Users\/[^/\s]+\/|\/home\/[^/\s]+\/)(?:Sites\/|Documents\/|\.ssh\/|\.aws\/)/
];
const issues=[];
for(const file of files){
  if(deny.test(file)){issues.push(`${file}: prohibited generated/private path`);continue;}
  const info=lstatSync(file);
  if(!info.isFile()||info.isSymbolicLink()||info.size>512*1024){issues.push(`${file}: nonregular or oversize tracked file`);continue;}
  const text=readFileSync(file,'utf8');
  if(text.includes('\0')||text.includes('\uFFFD'))issues.push(`${file}: binary or invalid UTF-8`);
  if(file!=='scripts/check-release.mjs'&&signatures.some(p=>p.test(text)))issues.push(`${file}: potential credential or local path`);
}
if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
else console.log(`Release source boundary: ${files.length} tracked text files, no prohibited paths or matched secret patterns.`);
