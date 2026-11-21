import { PrismaClient, Role, Priority, ComplaintStatus } from '@prisma/client';
import { DEFAULT_TBD_SETTINGS } from '../src/config/settings.js';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding municipal civic platform database...');

  // 1. Tenant
  const tenant = await prisma.tenant.upsert({
    where: { code: 'MUMBAI_CORP' },
    update: {},
    create: {
      id: 'tenant_default_mumbai',
      code: 'MUMBAI_CORP',
      name: 'Mumbai Municipal Corporation'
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
      name: 'Brihanmumbai Headquarters',
      type: 'CORPORATION',
      path: '/CORP'
    }
  });

  const zone1 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-1' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-1',
      name: 'South Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-1'
    }
  });

  const zone2 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-2' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-2',
      name: 'Central Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-2'
    }
  });

  const zone3 = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'ZONE-3' } },
    update: {},
    create: {
      tenantId,
      code: 'ZONE-3',
      name: 'North Zone',
      type: 'ZONE',
      parentId: corpNode.id,
      path: '/CORP/ZONE-3'
    }
  });

  const wardA = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-A' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-A',
      name: 'Ward A (Colaba)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-1/WARD-A'
    }
  });

  const wardB = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-B' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-B',
      name: 'Ward B (Marine Lines)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-1/WARD-B'
    }
  });

  const wardC = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-C' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-C',
      name: 'Ward C (Malabar Hill)',
      type: 'WARD',
      parentId: zone1.id,
      path: '/CORP/ZONE-1/WARD-C'
    }
  });

  const wardD = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-D' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-D',
      name: 'Ward D (Byculla)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-2/WARD-D'
    }
  });

  const wardE = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-E' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-E',
      name: 'Ward E (Dadar)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-2/WARD-E'
    }
  });

  const wardF = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-F' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-F',
      name: 'Ward F (Bandra)',
      type: 'WARD',
      parentId: zone2.id,
      path: '/CORP/ZONE-2/WARD-F'
    }
  });

  const wardG = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-G' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-G',
      name: 'Ward G (Andheri)',
      type: 'WARD',
      parentId: zone3.id,
      path: '/CORP/ZONE-3/WARD-G'
    }
  });

  const wardH = await prisma.orgNode.upsert({
    where: { tenantId_code: { tenantId, code: 'WARD-H' } },
    update: {},
    create: {
      tenantId,
      code: 'WARD-H',
      name: 'Ward H (Borivali)',
      type: 'WARD',
      parentId: zone3.id,
      path: '/CORP/ZONE-3/WARD-H'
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
    await prisma.configSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      update: { value: String(val) },
      create: {
        tenantId,
        key,
        value: String(val),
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

  // 7. Users & Assignments
  const superAdmin = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919800000001' } },
    update: {},
    create: {
      tenantId,
      phone: '+919800000001',
      name: 'Super Admin',
      language: 'en'
    }
  });
  await prisma.userAssignment.create({
    data: {
      tenantId,
      userId: superAdmin.id,
      role: Role.SUPER_ADMIN,
      orgNodeId: corpNode.id
    }
  });

  const commissioner = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919800000002' } },
    update: {},
    create: {
      tenantId,
      phone: '+919800000002',
      name: 'Municipal Commissioner',
      language: 'en'
    }
  });
  await prisma.userAssignment.create({
    data: {
      tenantId,
      userId: commissioner.id,
      role: Role.COMMISSIONER,
      orgNodeId: corpNode.id
    }
  });

  const wardOfficerA = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919800000101' } },
    update: {},
    create: {
      tenantId,
      phone: '+919800000101',
      name: 'Ward Officer Colaba (Ward A)',
      language: 'mr'
    }
  });
  await prisma.userAssignment.create({
    data: {
      tenantId,
      userId: wardOfficerA.id,
      role: Role.WARD_OFFICER,
      orgNodeId: wardA.id
    }
  });

  const fieldOfficerA1 = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919800000201' } },
    update: {},
    create: {
      tenantId,
      phone: '+919800000201',
      name: 'Field Officer Vijay Patil (Ward A)',
      language: 'mr'
    }
  });
  await prisma.userAssignment.create({
    data: {
      tenantId,
      userId: fieldOfficerA1.id,
      role: Role.FIELD_OFFICER,
      orgNodeId: wardA.id
    }
  });

  const wardOfficerB = await prisma.user.upsert({
    where: { tenantId_phone: { tenantId, phone: '+919800000102' } },
    update: {},
    create: {
      tenantId,
      phone: '+919800000102',
      name: 'Ward Officer Marine Lines (Ward B)',
      language: 'mr'
    }
  });
  await prisma.userAssignment.create({
    data: {
      tenantId,
      userId: wardOfficerB.id,
      role: Role.WARD_OFFICER,
      orgNodeId: wardB.id
    }
  });

  // 8. Device for Field Officer A1
  await prisma.device.upsert({
    where: { tenantId_fingerprint: { tenantId, fingerprint: 'DEVICE_FINGERPRINT_PATIL_01' } },
    update: { status: 'APPROVED' },
    create: {
      tenantId,
      userId: fieldOfficerA1.id,
      fingerprint: 'DEVICE_FINGERPRINT_PATIL_01',
      model: 'Samsung Galaxy A14',
      status: 'APPROVED',
      integrityVerdict: 'MEETS_BASIC_INTEGRITY'
    }
  });

  // 9. Sample Complaints in Ward A
  await prisma.complaint.upsert({
    where: { tenantId_number: { tenantId, number: 'CMP-2026-0001' } },
    update: {},
    create: {
      tenantId,
      number: 'CMP-2026-0001',
      citizenReference: 'CIT-9820-001',
      citizenPhoneMasked: '+91 ****** 1234',
      citizenPhoneEncrypted: 'enc_9820123456',
      categoryId: catSanitation.id,
      subtypeId: subtypeGarbage.id,
      departmentId: deptSwm.id,
      wardNodeId: wardA.id,
      description: 'Garbage not cleared near Colaba post office for 2 days',
      addressText: 'Near Post Office, Colaba Causeway, Mumbai',
      landmark: 'Opposite Cafe Mondegar',
      latitude: 18.922,
      longitude: 72.8317,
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
      citizenReference: 'CIT-9820-002',
      citizenPhoneMasked: '+91 ****** 5678',
      citizenPhoneEncrypted: 'enc_9820567890',
      categoryId: catRoads.id,
      subtypeId: subtypePothole.id,
      departmentId: deptRoads.id,
      wardNodeId: wardA.id,
      description: 'Dangerous deep pothole on main road causing bike skids',
      addressText: 'Shahid Bhagat Singh Road, Colaba, Mumbai',
      landmark: 'Near Regal Cinema',
      latitude: 18.925,
      longitude: 72.8325,
      accuracy: 6.0,
      currentStatus: ComplaintStatus.ASSIGNED,
      currentOwnerId: fieldOfficerA1.id,
      priority: Priority.CRITICAL
    }
  });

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
