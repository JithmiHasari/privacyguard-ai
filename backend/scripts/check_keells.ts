import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  const pages = await prisma.page.findMany({
    include: { scan: { include: { website: true } } }
  });
  
  for (const pg of pages) {
    if (pg.scan.website.domain.includes('keells')) {
      const content = pg.content as any;
      console.log('URL:', pg.url);
      console.log('Title:', pg.title);
      console.log('Content length:', content?.textContent?.length);
      console.log('Includes retain:', content?.textContent?.toLowerCase().includes('retain'));
      console.log('Includes data:', content?.textContent?.toLowerCase().includes('data'));
    }
  }
  await prisma.$disconnect();
}

main().catch(console.error);
