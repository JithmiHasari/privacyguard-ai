import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';

const prisma = new PrismaClient();

async function main() {
  const sites = [
    'amazon.com',
    'daraz.lk',
    'ikman.lk',
    'keellssuper.com',
    'pinterest.com',
    'spaceylon.com',
    'talas.lk',
    'temu.com',
    'voguejewellers.com',
    'wishque.com'
  ];

  const results = {};

  for (const domain of sites) {
    // findFirst allows finding using partial match if domain is slightly different, but let's try exact first
    const website = await prisma.website.findFirst({
      where: { domain: { contains: domain } },
      include: {
        scans: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            trackers: true
          }
        }
      }
    });

    if (website && website.scans.length > 0) {
      results[domain] = website.scans[0].trackers.map(t => ({ name: t.name, domain: t.domain, type: t.type }));
    } else {
      results[domain] = [];
    }
  }

  const outPath = path.join(__dirname, '..', '..', 'module1-eval-kit', 'eval', 'trackers_from_db.json');
  fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
  console.log(`Saved tracker data to ${outPath}`);
}

main()
  .catch(e => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
