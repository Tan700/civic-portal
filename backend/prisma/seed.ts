import { PrismaClient, Role, Priority, ComplaintStatus } from '@prisma/client';
import { DEFAULT_TBD_SETTINGS } from '../src/config/settings.js';
import { env } from '../src/config/env.js';
import { seedStatusTransitionsForTenant } from '../src/services/transitionValidator.js';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding municipal civic platform database...');

  // 1. Tenant (Invented Corporation)
  const tenant = await prisma.tenant.upsert({
    where: { code: 'NEELANCHAL_CORP' },
    update: {},
    create: {
      id: env.DEFAULT_TENANT_ID,
      code: 'NEELANCHAL_CORP',
      name: 'Neelanchal Municipal Corporation'
    }
  });

  const tenantId = tenant.id;

  // 2. Org Nodes Tree (5+ level structure: CORP -> ZONE -> WARD)
  const corpNode = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'CORP' } },
    update: {},
    create: {
      tenantId,
      code: 'CORP',
      name: 'Neelanchal Mahanagar Bhavan',
      type: 'CORPORATION',
      path: '/CORP'
    }
  });

  const zone1 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-AMBER' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-AMBER',
      name: 'Amber Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-AMBER'
    }
  });

  const zone2 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-CRYSTAL' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-CRYSTAL',
      name: 'Crystal Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-CRYSTAL'
    }
  });

  const zone3 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-EMERALD' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-EMERALD',
      name: 'Emerald Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-EMERALD'
    }
  });

  // 8 Invented Wards
  const ward101 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-101' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-101',
      name: 'Ward 101 (Neelam Nagar)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-AMBER/WARD-101'
    }
  });

  const ward102 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-102' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-102',
      name: 'Ward 102 (Mayur Vihar)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-AMBER/WARD-102'
    }
  });

  const ward103 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-103' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-103',
      name: 'Ward 103 (Kasturi Hills)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-AMBER/WARD-103'
    }
  });

  const ward201 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-201' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-201',
      name: 'Ward 201 (Kadamba Circle)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-CRYSTAL/WARD-201'
    }
  });

  const ward202 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-202' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-202',
      name: 'Ward 202 (Parijat Enclave)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-CRYSTAL/WARD-202'
    }
  });

  const ward203 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-203' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-203',
      name: 'Ward 203 (Malhar Meadows)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-CRYSTAL/WARD-203'
    }
  });

  const ward301 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-301' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-301',
      name: 'Ward 301 (Varun Baug)',
      type: 'WARD',
      parentId: zone3.id,
      path: '/CORP/ZONE-EMERALD/WARD-301'
    }
  });

  const ward302 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-302' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-302',
      name: 'Ward 302 (Ananya Valley)',
      type: 'WARD',
      parentId: zone3.id,
      path: '/CORP/ZONE-EMERALD/WARD-302'
    }
  });

  // 3. Departments
  const deptSwm = await prisma.department.upsert({
    where: { tenantId_code: { tenantId, code: 'SWM' } },
    update: {},
    create: {
      tenantId,
      code: 'SWM',
      name: 'Solid Waste Management'
    }
  });

  const deptRoads = await prisma.department.upsert({
    where: { tenantId_code: { tenantId, code: 'ROADS' } },
    update: {},
    create: {
      tenantId,
      code: 'ROADS',
      name: 'Roads & Traffic'
    }
  });

  const deptWater = await prisma.department.upsert({
    where: { tenantId_code: { tenantId, code: 'WATER' } },
    update: {},
    create: {
      tenantId,
      code: 'WATER',
      name: 'Hydraulic Engineering / Water Supply'
    }
  });

  // 4. Categories & Subtypes
  const catSanitation = await prisma.category.upsert({
    where: { tenantId_code: { tenantId, code: 'SANITATION' } },
    update: {},
    create: {
      tenantId,
      code: 'SANITATION',
      nameEn: 'Sanitation & Cleanliness',
      nameMr: 'स्वच्छता आणि आरोग्य'
    }
  });

  const catRoads = await prisma.category.upsert({
    where: { tenantId_code: { tenantId, code: 'ROADS_MAINT' } },
    update: {},
    create: {
      tenantId,
      code: 'ROADS_MAINT',
      nameEn: 'Roads & Maintenance',
      nameMr: 'रस्ते आणि देखभाल'
    }
  });

  const subtypeGarbage = await prisma.subtype.upsert({
    where: { tenantId_code: { tenantId, code: 'GARBAGE_DUMP' } },
    update: {},
    create: {
      tenantId,
      categoryId: catSanitation.id,
      departmentId: deptSwm.id,
      code: 'GARBAGE_DUMP',
      nameEn: 'Garbage Dump / Overflowing Bin',
      nameMr: 'कचऱ्याचे ढीग / कचराकुंडी ओसंडून वाहणे',
      priority: Priority.HIGH
    }
  });

  const subtypePothole = await prisma.subtype.upsert({
    where: { tenantId_code: { tenantId, code: 'POTHOLE' } },
    update: {},
    create: {
      tenantId,
      categoryId: catRoads.id,
      departmentId: deptRoads.id,
      code: 'POTHOLE',
      nameEn: 'Pothole on Road',
      nameMr: 'रस्त्यावरील खड्डा',
      priority: Priority.CRITICAL
    }
  });

  // 5. Config Settings (Store all TBD values)
  for (const [key, val] of Object.entries(DEFAULT_TBD_SETTINGS)) {
    const stringVal = typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val);
    await prisma.configSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      update: { value: stringVal },
      create: {
        tenantId,
        key,
        value: stringVal,
        description: `System setting for ${key}`
      }
    });
  }

  // 6. SLA Policy
  await prisma.slaPolicy.upsert({
    where: {
      tenantId_subtypeId_priority: {
        tenantId,
        subtypeId: subtypeGarbage.id,
        priority: Priority.HIGH
      }
    },
    update: {},
    create: {
      tenantId,
      subtypeId: subtypeGarbage.id,
      priority: Priority.HIGH,
      acknowledgeTimeHours: 2,
      resolveTimeHours: 12,
      clockStartTrigger: 'SUBMISSION',
      pauseDuringHold: true,
      calendarMode: '24x7'
    }
  });

  // 7. Users & Assignments (Clearly Fictional Phone Numbers)
  async function ensureUserAssignment(userId: string, role: Role, orgNodeId: string) {
    const existing = await prisma.userAssignment.findFirst({
      where: {
        tenantId,
        userId,
        role,
        orgNodeId
      }
    });
    if (!existing) {
      await prisma.userAssignment.create({
        data: {
          tenantId,
          userId,
          role,
          orgNodeId
        }
      });
    }
  }

  const superAdmin = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919000000001' } },
    update: {},
    create: {
      tenantId,
      phone: '+919000000001',
      name: 'Super Admin',
      language: 'en'
    }
  });
  await ensureUserAssignment(superAdmin.id, Role.SUPER_ADMIN, corpNode.id);

  const commissioner = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919000000002' } },
    update: {},
    create: {
      tenantId,
      phone: '+919000000002',
      name: 'Dr. Vikramaditya Rao (Municipal Commissioner)',
      language: 'en'
    }
  });
  await ensureUserAssignment(commissioner.id, Role.COMMISSIONER, corpNode.id);

  const wardOfficerA = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919000000101' } },
    update: {},
    create: {
      tenantId,
      phone: '+919000000101',
      name: 'Ward Officer Sanjay Hegde (Ward 101)',
      language: 'mr'
    }
  });
  await ensureUserAssignment(wardOfficerA.id, Role.WARD_OFFICER, ward101.id);

  const fieldOfficerA1 = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919000000201' } },
    update: {},
    create: {
      tenantId,
      phone: '+919000000201',
      name: 'Field Officer Rohan Gaikwad (Ward 101)',
      language: 'mr'
    }
  });
  await ensureUserAssignment(fieldOfficerA1.id, Role.FIELD_OFFICER, ward101.id);

  const wardOfficerB = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919000000102' } },
    update: {},
    create: {
      tenantId,
      phone: '+919000000102',
      name: 'Ward Officer Pooja Manjrekar (Ward 201)',
      language: 'mr'
    }
  });
  await ensureUserAssignment(wardOfficerB.id, Role.WARD_OFFICER, ward201.id);

  // 8. Device for Field Officer A1
  await prisma.device.upsert({
    where: { tenantId_fingerprint: { tenantId, fingerprint: 'DEVICE_FINGERPRINT_ROHAN_01' } },
    update: { status: 'APPROVED' },
    create: {
      tenantId,
      userId: fieldOfficerA1.id,
      fingerprint: 'DEVICE_FINGERPRINT_ROHAN_01',
      model: 'Invented CivicPhone Model-X',
      status: 'APPROVED',
      integrityVerdict: 'MEETS_BASIC_INTEGRITY'
    }
  });

  // 9. Sample Complaints in Ward 101 (Invented Landmarks & Addresses)
  await prisma.complaint.upsert({
    where: { tenantId_number: { tenantId, number: 'CMP-2026-0001' } },
    update: {},
    create: {
      tenantId,
      number: 'CMP-2026-0001',
      citizenReference: 'CIT-9000-001',
      citizenPhoneMasked: '+91 ****** 0301',
      citizenPhoneEncrypted: 'enc_9000000301',
      categoryId: catSanitation.id,
      subtypeId: subtypeGarbage.id,
      departmentId: deptSwm.id,
      wardNodeId: ward101.id,
      description: 'Garbage dump overflowing near central garden gate for 2 days',
      addressText: 'Near Starling Circle, Silver Oak Avenue, Neelam Nagar, Neelanchal',
      landmark: 'Opposite Blue Lotus Fountain',
      latitude: 19.1201,
      longitude: 73.0101,
      accuracy: 8.5,
      currentStatus: ComplaintStatus.SUBMITTED,
      priority: Priority.HIGH
    }
  });

  await prisma.complaint.upsert({
    where: { tenantId_number: { tenantId, number: 'CMP-2026-0002' } },
    update: {},
    create: {
      tenantId,
      number: 'CMP-2026-0002',
      citizenReference: 'CIT-9000-002',
      citizenPhoneMasked: '+91 ****** 0302',
      citizenPhoneEncrypted: 'enc_9000000302',
      categoryId: catRoads.id,
      subtypeId: subtypePothole.id,
      departmentId: deptRoads.id,
      wardNodeId: ward101.id,
      description: 'Dangerous pothole on internal ring road causing bike skids',
      addressText: 'Kadamba Ring Road, Sector 4, Neelam Nagar, Neelanchal',
      landmark: 'Beside Whispering Pines Arcade',
      latitude: 19.1225,
      longitude: 73.0125,
      accuracy: 6.0,
      currentStatus: ComplaintStatus.ASSIGNED,
      currentOwnerId: fieldOfficerA1.id,
      priority: Priority.CRITICAL
    }
  });

  // 10. Lifecycle Status Transitions
  await seedStatusTransitionsForTenant(prisma, tenantId);

  console.log('Database successfully seeded with realistic municipal civic data!');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
