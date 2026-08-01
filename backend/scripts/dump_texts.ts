import { PrismaClient } from '@prisma/client';
import fs from 'fs';

async function main() {
  const prisma = new PrismaClient();
  const sites = await prisma.website.findMany();
  let dump = '';
  
  for (const site of sites) {
    dump += `\n\n=================================\n`;
    dump += `SITE: ${site.domain}\n`;
    dump += `=================================\n\n`;
    
    // Use prisma.page instead of prisma.discoveredPage based on schema.prisma
    const policies = await prisma.page.findMany({
      where: { scan: { websiteId: site.id } }
    });
    
    for (const policy of policies) {
      if (policy.content) {
        const content = policy.content as any;
        dump += `[PAGE: ${policy.url}]\n`;
        dump += `${content.textContent}\n\n`;
      }
    }
  }
  
  fs.writeFileSync('C:/Users/Jithmi/.gemini/antigravity/brain/311f7c30-7217-45e0-bfbe-0f581b64ddc5/scratch/all_policies.txt', dump);
  console.log('Done dumping to scratch/all_policies.txt');
  await prisma.$disconnect();
}

main().catch(console.error);
