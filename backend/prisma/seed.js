// Seeds the built-in test library. User data is never seeded: new accounts start empty.
import { syncLibrary } from '../src/services/librarySync.js';
import { prisma } from '../src/db.js';

await syncLibrary();
await prisma.$disconnect();
console.log('Seed complete');
