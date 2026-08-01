import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  const pages = await prisma.page.findMany({
    include: { scan: { include: { website: true } } }
  });
  
  for (const pg of pages) {
    if (pg.scan.website.domain.includes('spaceylon')) {
      const content = pg.content as any;
      console.log('URL:', pg.url);
      console.log('Text Content:', content?.textContent?.slice(0, 1500));
      console.log('----------------------------------------------------');
    }
  }
  await prisma.$disconnect();
}

main().catch(console.error);
