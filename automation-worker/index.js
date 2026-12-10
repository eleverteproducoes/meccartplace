import {run} from '../lib/automation.js';
export default {async scheduled(event,env,ctx){ctx.waitUntil(run(env));}};
