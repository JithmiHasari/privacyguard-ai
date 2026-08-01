import { PrismaClient } from '@prisma/client';

async function main() {
  const prisma = new PrismaClient();
  const pages = await prisma.page.findMany({
    include: { scan: { include: { website: true } } }
  });
  
  for (const pg of pages) {
    if (pg.scan.website.domain.includes('temu')) {
      const content = pg.content as any;
      console.log('URL:', pg.url);
      console.log('Text Content Length:', content?.textContent?.length);
      console.log('Includes personal data:', content?.textContent?.toLowerCase().includes('personal data'));
    }
  }
  await prisma.$disconnect();
}

main().catch(console.error);
