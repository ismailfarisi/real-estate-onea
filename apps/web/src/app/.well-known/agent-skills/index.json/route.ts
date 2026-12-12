import { sha256, SKILL_NAME, skillMd } from '@/lib/agents';
import { getSite } from '@/lib/api';

export const dynamic = 'force-dynamic';

/** Agent skills discovery (agentskills.io): the skill documents this site publishes, with their digests. */
export async function GET() {
  const site = await getSite();
  const name = site?.name ?? 'Real estate';
  const body = {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: SKILL_NAME,
        type: 'skill-md',
        description: `Find homes for sale, for rent and off-plan on ${name}'s website and read their details.`,
        url: `/.well-known/agent-skills/${SKILL_NAME}/SKILL.md`,
        digest: sha256(skillMd(name)),
      },
    ],
  };
  return Response.json(body, { headers: { 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
