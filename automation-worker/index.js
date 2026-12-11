import { tick } from '../lib/jobs.js';
export default {async scheduled(event,env,ctx){ctx.waitUntil(tick(env));}};
