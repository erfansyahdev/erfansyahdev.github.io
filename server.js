/**
 * Solution Creator AI Studio - Multi-Tenant SaaS Backend API
 * Stack: Node.js + Express (Siap dihubungkan ke PostgreSQL / Redis Queue)
 *
 * Cara menjalankan:
 * 1. npm init -y
 * 2. npm install express cors helmet express-rate-limit dotenv
 * 3. node server.js
 */

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 4000;

/* =========================================================
   1. MIDDLEWARE KEAMANAN BERLAPIS
   ========================================================= */
app.use(helmet());
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));
app.use(express.json({ limit: '10mb' }));

// Rate limiting per IP / Tenant
const apiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 menit
  max: 60, // maksimal 60 request / menit
  message: { success: false, message: 'Terlalu banyak permintaan. Coba lagi nanti.' }
});
app.use('/api/', apiLimiter);

/* =========================================================
   2. IN-MEMORY DATA STORE (Ganti dengan PostgreSQL di produksi)
   ========================================================= */
const db = {
  settings: {
    defaultLanguage: 'ID',
    adsApprovedByAdmin: true,
    adMaxDurationSeconds: 15,
    rateLimitPerMinute: 60
  },
  rolePackages: [
    {
      id: 'basic',
      name: 'Basic',
      duration: '15d–1m',
      price: 'Rp 99.000 / bln',
      type: 'Tier Paket',
      features: {
        'Video Generator': true,
        'Image Generator': true,
        'Film Studio (12 Tahap)': false,
        'Studio Buat Musik': false,
        'Auto Cover & Revisi': true,
        'Upload Sosmed Terintegrasi': true,
        'White-Label Branding': false,
        'Bypass Limit Durasi': false
      }
    },
    {
      id: 'premium',
      name: 'Premium',
      duration: '15d–10m',
      price: 'Rp 299.000 / bln',
      type: 'Tier Paket',
      features: {
        'Video Generator': true,
        'Image Generator': true,
        'Film Studio (12 Tahap)': true,
        'Studio Buat Musik': true,
        'Auto Cover & Revisi': true,
        'Upload Sosmed Terintegrasi': true,
        'White-Label Branding': false,
        'Bypass Limit Durasi': false
      }
    },
    {
      id: 'pro',
      name: 'Pro',
      duration: '15d–1j 30m',
      price: 'Rp 799.000 / bln',
      type: 'Tier Paket',
      features: {
        'Video Generator': true,
        'Image Generator': true,
        'Film Studio (12 Tahap)': true,
        'Studio Buat Musik': true,
        'Auto Cover & Revisi': true,
        'Upload Sosmed Terintegrasi': true,
        'White-Label Branding': true,
        'Bypass Limit Durasi': false
      }
    }
  ],
  users: [
    {
      id: 'USR-001',
      tenantId: 'TNT-001',
      name: 'Creator Demo',
      email: 'user@solutioncreator.ai',
      role: 'USER',
      planId: 'basic',
      tokens: 1250,
      referralCode: 'SC-USER01',
      referralBalance: 14950,
      bankName: 'BCA',
      accountNumber: '1234567890'
    }
  ],
  queue: [
    { id: 'JOB-901', tenantId: 'TNT-001', name: 'Trailer Kerajaan Nusantara (1m)', type: 'Video Generator', status: 'Processing', progress: 64 },
    { id: 'JOB-902', tenantId: 'TNT-001', name: 'Podcast Bisnis AI Episode 4', type: 'Film Studio', status: 'Completed', progress: 100 }
  ],
  projects: [],
  auditLogs: []
};

/* =========================================================
   3. AUTH & RBAC MIDDLEWARE
   Gunakan API Key / JWT di produksi
   ========================================================= */
function authenticate(req, res, next) {
  const apiKey = req.headers['x-api-key'];
  const tenantId = req.headers['x-tenant-id'] || 'TNT-001';
  const role = req.headers['x-user-role'] || 'USER';

  // Di produksi, validasi apiKey / JWT signature secara ketat
  if (!apiKey && process.env.NODE_ENV === 'production') {
    return res.status(401).json({ success: false, message: 'Unauthorized: x-api-key wajib diisi.' });
  }

  req.ctx = { tenantId, role: role.toUpperCase() };
  next();
}

function requireSuperAdmin(req, res, next) {
  if (req.ctx.role !== 'SUPER_ADMIN') {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Akses khusus Super Admin.'
    });
  }
  next();
}

function logAudit(action, ctx, detail) {
  db.auditLogs.unshift({
    timestamp: new Date().toISOString(),
    action,
    tenantId: ctx.tenantId,
    role: ctx.role,
    detail
  });
}

/* =========================================================
   4. HEALTH CHECK
   ========================================================= */
app.get('/api/v1/health', (req, res) => {
  res.json({
    success: true,
    service: 'Solution Creator AI Studio API',
    version: '1.0.0',
    status: 'OK',
    timestamp: new Date().toISOString()
  });
});

/* =========================================================
   5. ROLE MANAGEMENT & TIER PAKET (SUPER ADMIN)
   ========================================================= */
// Ambil semua role & paket (Publik / Authenticated untuk Billing & UI)
app.get('/api/v1/roles', authenticate, (req, res) => {
  res.json({ success: true, data: db.rolePackages });
});

// Tambah role / tier paket baru (Super Admin)
app.post('/api/v1/roles', authenticate, requireSuperAdmin, (req, res) => {
  const { name, duration, price, type, features } = req.body;
  if (!name) {
    return res.status(400).json({ success: false, message: 'Field name wajib diisi.' });
  }
  const newRole = {
    id: `custom-${Date.now()}`,
    name,
    duration: duration || '15d–5m',
    price: price || 'Rp 199.000 / bln',
    type: type || 'Tier Paket',
    features: features || {
      'Video Generator': true,
      'Image Generator': true,
      'Film Studio (12 Tahap)': false,
      'Studio Buat Musik': false,
      'Auto Cover & Revisi': true,
      'Upload Sosmed Terintegrasi': true,
      'White-Label Branding': false,
      'Bypass Limit Durasi': false
    }
  };
  db.rolePackages.push(newRole);
  logAudit('ROLE_CREATED', req.ctx, { roleId: newRole.id, name: newRole.name });
  res.status(201).json({ success: true, message: 'Role/Paket berhasil ditambahkan.', data: newRole });
});

// Edit metadata atau izin akses fitur role/paket (Super Admin)
app.put('/api/v1/roles/:id', authenticate, requireSuperAdmin, (req, res) => {
  const role = db.rolePackages.find(r => r.id === req.params.id);
  if (!role) {
    return res.status(404).json({ success: false, message: 'Role/Paket tidak ditemukan.' });
  }
  const { name, duration, price, type, features } = req.body;
  if (name !== undefined) role.name = name;
  if (duration !== undefined) role.duration = duration;
  if (price !== undefined) role.price = price;
  if (type !== undefined) role.type = type;
  if (features && typeof features === 'object') {
    role.features = { ...role.features, ...features };
  }
  logAudit('ROLE_UPDATED', req.ctx, { roleId: role.id, name: role.name });
  res.json({ success: true, message: 'Role/Paket berhasil diperbarui.', data: role });
});

// Hapus role / paket (Super Admin)
app.delete('/api/v1/roles/:id', authenticate, requireSuperAdmin, (req, res) => {
  const idx = db.rolePackages.findIndex(r => r.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'Role/Paket tidak ditemukan.' });
  }
  const removed = db.rolePackages.splice(idx, 1)[0];
  logAudit('ROLE_DELETED', req.ctx, { roleId: removed.id, name: removed.name });
  res.json({ success: true, message: 'Role/Paket berhasil dihapus.', data: removed });
});

/* =========================================================
   6. PENGATURAN SISTEM & IKLAN (SUPER ADMIN)
   ========================================================= */
app.get('/api/v1/settings', authenticate, (req, res) => {
  res.json({ success: true, data: db.settings });
});

app.patch('/api/v1/settings', authenticate, requireSuperAdmin, (req, res) => {
  const { defaultLanguage, adsApprovedByAdmin, adMaxDurationSeconds, rateLimitPerMinute } = req.body;
  if (defaultLanguage) db.settings.defaultLanguage = defaultLanguage;
  if (typeof adsApprovedByAdmin === 'boolean') db.settings.adsApprovedByAdmin = adsApprovedByAdmin;
  if (typeof adMaxDurationSeconds === 'number') db.settings.adMaxDurationSeconds = Math.min(15, adMaxDurationSeconds);
  if (typeof rateLimitPerMinute === 'number') db.settings.rateLimitPerMinute = rateLimitPerMinute;
  logAudit('SETTINGS_UPDATED', req.ctx, db.settings);
  res.json({ success: true, message: 'Pengaturan sistem diperbarui.', data: db.settings });
});

/* =========================================================
   7. GENERATION QUEUE (VIDEO, IMAGE, FILM STUDIO, MUSIK)
   ========================================================= */
app.get('/api/v1/queue', authenticate, (req, res) => {
  const list = req.ctx.role === 'SUPER_ADMIN'
    ? db.queue
    : db.queue.filter(j => j.tenantId === req.ctx.tenantId);
  res.json({ success: true, data: list });
});

app.post('/api/v1/queue', authenticate, (req, res) => {
  const { name, type, metadata } = req.body;
  if (!name || !type) {
    return res.status(400).json({ success: false, message: 'Field name dan type wajib diisi.' });
  }
  const job = {
    id: `JOB-${Math.floor(Math.random() * 900 + 100)}`,
    tenantId: req.ctx.tenantId,
    name,
    type,
    metadata: metadata || {},
    status: 'Waiting',
    progress: 0,
    createdAt: new Date().toISOString()
  };
  db.queue.unshift(job);
  logAudit('JOB_QUEUED', req.ctx, { jobId: job.id, type: job.type });
  res.status(201).json({ success: true, message: 'Job ditambahkan ke Generation Queue.', data: job });
});

app.patch('/api/v1/queue/:id/cancel', authenticate, (req, res) => {
  const job = db.queue.find(j => j.id === req.params.id && (req.ctx.role === 'SUPER_ADMIN' || j.tenantId === req.ctx.tenantId));
  if (!job) {
    return res.status(404).json({ success: false, message: 'Job tidak ditemukan.' });
  }
  job.status = 'Cancelled';
  job.progress = 0;
  res.json({ success: true, message: 'Job dibatalkan.', data: job });
});

/* =========================================================
   8. WEBHOOK PAYMENT GATEWAY & REFERRAL 5%
   ========================================================= */
app.post('/api/v1/webhooks/payment', (req, res) => {
  const { userId, planId, amount, status } = req.body;
  if (status !== 'PAID') {
    return res.json({ success: true, message: 'Status bukan PAID, tidak ada perubahan.' });
  }
  const user = db.users.find(u => u.id === userId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'User tidak ditemukan.' });
  }
  user.planId = planId;
  // Hitung komisi referral 5% jika ada
  const commission = Math.round((Number(amount) || 0) * 0.05);
  user.referralBalance += commission;
  res.json({
    success: true,
    message: 'Webhook diproses. Tier paket & komisi referral 5% diperbarui.',
    data: { userId: user.id, newPlanId: user.planId, commissionAdded: commission }
  });
});

/* =========================================================
   9. AUDIT LOGS (SUPER ADMIN)
   ========================================================= */
app.get('/api/v1/audit-logs', authenticate, requireSuperAdmin, (req, res) => {
  res.json({ success: true, data: db.auditLogs });
});

/* =========================================================
   10. START SERVER
   ========================================================= */
app.listen(PORT, () => {
  console.log(`Solution Creator AI Studio API berjalan di http://localhost:${PORT}`);
});
