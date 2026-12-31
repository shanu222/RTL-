import { olderOnes } from "../one.mjs"; import assert from "node:assert";
const P=(id,parent,name,cmd,at)=>({id,parent,name,cmd,at});
const N='"C:\\Program Files\\nodejs\\node.exe" ', L=[P(1,0,"explorer.exe","explorer",1),
P(10,1,"cmd.exe",'cmd.exe /c ""D:\\PC Runner\\Start RTL Runner.bat" "',10),            // finished, waits for a key
P(20,99,"cmd.exe","cmd  /k node runner.mjs",20),P(21,20,"node.exe","node  runner.mjs",21),P(22,21,"chrome.exe","chrome",22),P(23,22,"chrome.exe","r",23),
P(30,1,"node.exe",N+"server.js",5),P(31,1,"node.exe",N+"C:\\x\\other-runner.mjs",5),P(32,1,"cmd.exe","cmd.exe",5),
P(40,21,"cmd.exe","cmd /k node runner.mjs --takeover",40),P(41,40,"node.exe","node runner.mjs --takeover",41), // me, started by the old one
P(50,1,"cmd.exe","cmd /k node runner.mjs",50),P(51,50,"node.exe","node runner.mjs",51)];
assert.deepEqual(olderOnes(L,41).sort((a,b)=>a-b),[10,20,21,22,23]);
assert.deepEqual(olderOnes(L,51).sort((a,b)=>a-b),[10,20,21,22,23,40,41]); assert.deepEqual(olderOnes(L,999),[]); console.log("select ok");
