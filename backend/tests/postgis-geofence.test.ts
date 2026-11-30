import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db/client.js';
import { generateAccessToken } from '../src/security/auth.js';
import { Role, ComplaintStatus } from '@prisma/client';
import { env } from '../src/config/env.js';
import { calculateDistanceMeters } from '../src/utils/geo.js';
import { getSetting } from '../src/config/settings.js';

const app = createApp();

describe('Part 1: PostGIS Geography & Spatial Query Decisions', () => {
  let tenantId: string;
  let wardAId: string;
  let wardOfficerToken: string;
  let fieldOfficerToken: string;
  let fieldOfficerId: string;
  let categoryId: string;
  let subtypeId: string;
  let departmentId: string;

  beforeAll(async () => {
    tenantId = env.DEFAULT_TENANT_ID;
    const wardA = await prisma.orgNode.findFirstOrThrow({ where: { tenantId, code: 'WARD-101' } });
    wardAId = wardA.id;

    const wardOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000101' } });
    wardOfficerToken = generateAccessToken({
      userId: wardOfficer.id,
      tenantId,
      clientType: 'PORTAL',
      roles: [Role.WARD_OFFICER]
    });

    const fieldOfficer = await prisma.user.findFirstOrThrow({ where: { tenantId, phone: '+919000000201' } });
    fieldOfficerId = fieldOfficer.id;
    fieldOfficerToken = generateAccessToken({
      userId: fieldOfficer.id,
      tenantId,
      clientType: 'MOBILE_APP',
      roles: [Role.FIELD_OFFICER]
    });

    const cat = await prisma.category.findFirstOrThrow({ where: { tenantId, code: 'SANITATION' } });
    const sub = await prisma.subtype.findFirstOrThrow({ where: { tenantId, categoryId: cat.id } });
    categoryId = cat.id;
    subtypeId = sub.id;
    departmentId = sub.departmentId;
  });

  describe('7.1 Known coordinate pairs distance tolerance check', () => {
    it('PostGIS ST_Distance matches known coordinate pairs and cross-checks with JS Haversine within small tolerance', async () => {
      // Gateway of India (lat: 18.922000, lon: 72.834700)
      // Chhatrapati Shivaji Maharaj Terminus (lat: 18.940000, lon: 72.835300)
      const lat1 = 18.922;
      const lon1 = 72.8347;
      const lat2 = 18.94;
      const lon2 = 72.8353;

      const [postgisResult] = await prisma.$queryRaw<Array<{ distance_meters: number }>>`
        SELECT ST_Distance(
          ST_SetSRID(ST_MakePoint(${lon1}, ${lat1}), 4326)::geography,
          ST_SetSRID(ST_MakePoint(${lon2}, ${lat2}), 4326)::geography
        ) AS distance_meters
      `;

      const postgisDistance = Math.round(postgisResult.distance_meters);
      const jsDistance = calculateDistanceMeters(lat1, lon1, lat2, lon2);

      // PostGIS ellipsoidal WGS-84 distance is approx 1993-2003 meters
      expect(postgisDistance).toBeGreaterThan(1980);
      expect(postgisDistance).toBeLessThan(2015);

      // The difference between PostGIS ellipsoidal and JS spherical Haversine must be small (< 15 meters)
      const diff = Math.abs(postgisDistance - jsDistance);
      expect(diff).toBeLessThan(15);
    });
  });

  describe('7.2 Longitude-first order verification', () => {
    it('Stored generated column location is point(lon, lat) and reversing order causes severe distance error', async () => {
      const lat = 19.1201;
      const lon = 73.0101;

      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-GEO-ORDER-${Date.now()}`,
          citizenReference: 'CIT-GEO-01',
          citizenPhoneMasked: '+91 ****** 0301',
          citizenPhoneEncrypted: 'enc_9000000301',
          categoryId,
          subtypeId,
          departmentId,
          wardNodeId: wardAId,
          description: 'Testing longitude-first order in PostGIS',
          addressText: 'Order test location',
          latitude: lat,
          longitude: lon,
          currentStatus: ComplaintStatus.SUBMITTED
        }
      });

      // Query raw geometry coordinates: ST_X is longitude, ST_Y is latitude
      const [pointCoords] = await prisma.$queryRaw<Array<{ x: number; y: number }>>`
        SELECT 
          ST_X(location::geometry) AS x,
          ST_Y(location::geometry) AS y
        FROM complaints
        WHERE id = ${complaint.id}
      `;

      expect(pointCoords).toBeDefined();
      expect(Math.abs(pointCoords.x - lon)).toBeLessThan(0.0001);
      expect(Math.abs(pointCoords.y - lat)).toBeLessThan(0.0001);

      // If latitude and longitude are mistakenly swapped in ST_MakePoint(lat, lon):
      const [swappedResult] = await prisma.$queryRaw<Array<{ dist: number }>>`
        SELECT ST_Distance(
          location,
          ST_SetSRID(ST_MakePoint(${lat}, ${lon}), 4326)::geography
        ) AS dist
        FROM complaints
        WHERE id = ${complaint.id}
      `;

      // Swapping lat and lon places the point over 6,000 km away!
      expect(swappedResult.dist).toBeGreaterThan(6000000);
    });
  });

  describe('7.3 Check-in geofence decisions: inside vs outside radius', () => {
    it('Check-in exactly inside geofence radius succeeds and transitions complaint to IN_PROGRESS', async () => {
      const geofenceRadius = await getSetting(prisma, tenantId, 'geofence_radius_meters');
      const baseLat = 19.1201;
      const baseLon = 73.0101;

      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-GEO-INSIDE-${Date.now()}`,
          citizenReference: 'CIT-GEO-IN',
          citizenPhoneMasked: '+91 ****** 0301',
          citizenPhoneEncrypted: 'enc_9000000301',
          categoryId,
          subtypeId,
          departmentId,
          wardNodeId: wardAId,
          currentOwnerId: fieldOfficerId,
          description: 'Geofence inside test',
          addressText: 'Inside geofence test',
          latitude: baseLat,
          longitude: baseLon,
          currentStatus: ComplaintStatus.ASSIGNED
        }
      });

      // Point inside geofence: at approx (geofenceRadius - 20) meters
      // 1 deg lat ~ 110,695m
      const deltaMeters = Math.max(10, geofenceRadius - 20);
      const insideLat = baseLat + (deltaMeters / 110695);
      const insideLon = baseLon;

      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/checkin`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .send({
          latitude: insideLat,
          longitude: insideLon,
          accuracy: 5
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('IN_PROGRESS');

      const updated = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(updated?.currentStatus).toBe(ComplaintStatus.IN_PROGRESS);
    });

    it('Check-in just outside geofence radius fails with GEOFENCE_BREACH (400)', async () => {
      const geofenceRadius = await getSetting(prisma, tenantId, 'geofence_radius_meters');
      const baseLat = 19.1201;
      const baseLon = 73.0101;

      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-GEO-OUTSIDE-${Date.now()}`,
          citizenReference: 'CIT-GEO-OUT',
          citizenPhoneMasked: '+91 ****** 0301',
          citizenPhoneEncrypted: 'enc_9000000301',
          categoryId,
          subtypeId,
          departmentId,
          wardNodeId: wardAId,
          currentOwnerId: fieldOfficerId,
          description: 'Geofence outside test',
          addressText: 'Outside geofence test',
          latitude: baseLat,
          longitude: baseLon,
          currentStatus: ComplaintStatus.ASSIGNED
        }
      });

      // Point outside geofence: at approx (geofenceRadius + 30) meters
      const deltaMeters = geofenceRadius + 30;
      const outsideLat = baseLat + (deltaMeters / 110695);
      const outsideLon = baseLon;

      const res = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/checkin`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .send({
          latitude: outsideLat,
          longitude: outsideLon,
          accuracy: 5
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('GEOFENCE_BREACH');

      const updated = await prisma.complaint.findUnique({ where: { id: complaint.id } });
      expect(updated?.currentStatus).toBe(ComplaintStatus.ASSIGNED);
    });
  });

  describe('7.4 Resolution photo geofence decision using PostGIS', () => {
    it('Resolution succeeds when AFTER photo is inside geofence radius and fails when outside', async () => {
      const geofenceRadius = await getSetting(prisma, tenantId, 'geofence_radius_meters');
      const baseLat = 19.1201;
      const baseLon = 73.0101;

      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-RES-GEO-${Date.now()}`,
          citizenReference: 'CIT-RES-01',
          citizenPhoneMasked: '+91 ****** 0301',
          citizenPhoneEncrypted: 'enc_9000000301',
          categoryId,
          subtypeId,
          departmentId,
          wardNodeId: wardAId,
          currentOwnerId: fieldOfficerId,
          description: 'Resolution geofence test',
          addressText: 'Resolution test site',
          latitude: baseLat,
          longitude: baseLon,
          currentStatus: ComplaintStatus.IN_PROGRESS
        }
      });

      const beforePhoto = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'BEFORE_PHOTO',
          storageKey: 'before_res_test.jpg',
          sha256: 'sha256_before_res_test',
          latitude: baseLat,
          longitude: baseLon,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });

      // 1. After photo outside geofence (geofenceRadius + 40m)
      const outsideDelta = geofenceRadius + 40;
      const afterPhotoOutside = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'AFTER_PHOTO',
          storageKey: 'after_res_outside.jpg',
          sha256: 'sha256_after_outside',
          latitude: baseLat + (outsideDelta / 110695),
          longitude: baseLon,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });

      const breachRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resolve`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .send({
          beforeAttachmentId: beforePhoto.id,
          afterAttachmentId: afterPhotoOutside.id,
          resolutionNote: 'Attempted resolution outside geofence'
        });

      expect(breachRes.status).toBe(400);
      expect(breachRes.body.code).toBe('GEOFENCE_BREACH');

      // 2. After photo inside geofence (approx 30m away)
      const afterPhotoInside = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'AFTER_PHOTO',
          storageKey: 'after_res_inside.jpg',
          sha256: 'sha256_after_inside',
          latitude: baseLat + (30 / 110695),
          longitude: baseLon,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });

      const successRes = await request(app)
        .post(`/api/v1/complaints/${complaint.id}/resolve`)
        .set('Authorization', `Bearer ${fieldOfficerToken}`)
        .set('x-assigned-wards', wardAId)
        .send({
          beforeAttachmentId: beforePhoto.id,
          afterAttachmentId: afterPhotoInside.id,
          resolutionNote: 'Completed resolution inside geofence'
        });

      expect(successRes.status).toBe(200);
      expect(successRes.body.status).toBe('RESOLVED_PENDING_APPROVAL');
    });
  });

  describe('7.5 Bot duplicate complaint detection with PostGIS ST_DWithin', () => {
    it('Auto-links complaints within 50m radius as CLOSED_DUPLICATE and keeps complaints outside 50m as SUBMITTED', async () => {
      // Use unique randomized coordinates isolated from any previous test runs
      const baseLat = 21.0000 + ((Date.now() % 10000) * 0.01) + Math.random() * 0.05;
      const baseLon = 75.0000 + ((Date.now() % 10000) * 0.01) + Math.random() * 0.05;

      // 1. First complaint submitted at base location
      const firstRes = await request(app)
        .post('/api/v1/integrations/bot/complaints')
        .send({
          citizenPhone: '+919000000991',
          categoryCode: 'SANITATION',
          subtypeCode: 'GARBAGE_DUMP',
          description: 'Initial garbage mound at isolated point',
          addressText: 'Base point, Ward 101',
          latitude: baseLat,
          longitude: baseLon,
          wardNodeId: wardAId
        });

      expect(firstRes.status).toBe(201);
      expect(firstRes.body.status).toBe('SUBMITTED');

      // 2. Second complaint submitted within 22 meters (inside 50m duplicate radius)
      // +0.000200 deg lat is ~22m away
      const dupRes = await request(app)
        .post('/api/v1/integrations/bot/complaints')
        .send({
          citizenPhone: '+919000000992',
          categoryCode: 'SANITATION',
          subtypeCode: 'GARBAGE_DUMP',
          description: 'Same garbage mound reported by another resident',
          addressText: 'Near base point, Ward 101',
          latitude: baseLat + 0.00020,
          longitude: baseLon,
          wardNodeId: wardAId
        });

      expect(dupRes.status).toBe(201);
      expect(dupRes.body.status).toBe('CLOSED_DUPLICATE');

      // Verify complaint event recorded the auto-link duplicate reason
      const dupEvent = await prisma.complaintEvent.findFirst({
        where: { complaintId: dupRes.body.id, action: 'SUBMITTED' }
      });
      expect(dupEvent?.reason).toContain(firstRes.body.id);

      // 3. Third complaint submitted 110 meters away (outside 50m duplicate radius)
      // +0.001000 deg lat is ~110m away
      const farRes = await request(app)
        .post('/api/v1/integrations/bot/complaints')
        .send({
          citizenPhone: '+919000000993',
          categoryCode: 'SANITATION',
          subtypeCode: 'GARBAGE_DUMP',
          description: 'Different garbage dump on another street',
          addressText: 'Distant point, Ward 101',
          latitude: baseLat + 0.00100,
          longitude: baseLon,
          wardNodeId: wardAId
        });

      expect(farRes.status).toBe(201);
      expect(farRes.body.status).toBe('SUBMITTED');

      // Resolve the test complaints so they don't act as duplicate seeds for subsequent test runs
      await prisma.complaint.updateMany({
        where: {
          id: { in: [firstRes.body.id, dupRes.body.id, farRes.body.id] }
        },
        data: { currentStatus: ComplaintStatus.RESOLVED }
      });
    });
  });

  describe('7.6 GPS distance shown to reviewers on evidence endpoint using PostGIS ST_Distance', () => {
    it('GET /complaints/:id/evidence returns accurate distanceMeters calculated by PostGIS', async () => {
      const baseLat = 19.1201;
      const baseLon = 73.0101;

      const complaint = await prisma.complaint.create({
        data: {
          tenantId,
          number: `CMP-EVID-DIST-${Date.now()}`,
          citizenReference: 'CIT-EVID-01',
          citizenPhoneMasked: '+91 ****** 0301',
          citizenPhoneEncrypted: 'enc_9000000301',
          categoryId,
          subtypeId,
          departmentId,
          wardNodeId: wardAId,
          description: 'Evidence distance test',
          addressText: 'Evidence distance site',
          latitude: baseLat,
          longitude: baseLon,
          currentStatus: ComplaintStatus.SUBMITTED
        }
      });

      // Attachment approx 44 meters away (+0.00040 deg lat)
      const attachLat = baseLat + 0.00040;
      const attachLon = baseLon;

      const attachment = await prisma.complaintAttachment.create({
        data: {
          tenantId,
          complaintId: complaint.id,
          kind: 'CITIZEN_PHOTO',
          storageKey: 'citizen_dist_photo.jpg',
          sha256: 'sha256_dist_photo',
          latitude: attachLat,
          longitude: attachLon,
          capturedAtDevice: new Date(),
          receivedAtServer: new Date()
        }
      });

      const res = await request(app)
        .get(`/api/v1/complaints/${complaint.id}/evidence`)
        .set('Authorization', `Bearer ${wardOfficerToken}`)
        .set('x-assigned-wards', wardAId);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const found = res.body.find((a: any) => a.id === attachment.id);
      expect(found).toBeDefined();
      expect(found.distanceMeters).toBeDefined();
      expect(typeof found.distanceMeters).toBe('number');
      // Should be approx 44 meters
      expect(found.distanceMeters).toBeGreaterThan(40);
      expect(found.distanceMeters).toBeLessThan(50);
    });
  });
});
