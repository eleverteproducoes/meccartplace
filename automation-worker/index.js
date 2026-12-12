import { tick } from '../lib/jobs.js';
import { tickTeam } from '../lib/ai-team.js';

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      await tick(env);
      await tickTeam(env);
    })());
  },
};
