import {makeWorker} from "./worker.mjs";
Deno.serve(makeWorker({env:(name:string)=>Deno.env.get(name)}));
