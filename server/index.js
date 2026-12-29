require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { connectDb, query } = require('./config/db');
const { 
  calculateTenderBookletPrice, 
  calculateAwardDeductions, 
  generateAccountingJournalEntry,
  getApprovalAuthority,
  tafqeetCurrency 
} = require('./utils/calculations');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || crypto.createHash('sha256').update(process.cwd() + '_procurement_2026').digest('hex');

// Security Middleware
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'same-site' }
}));
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (allowedOrigins.length > 0) {
      return allowedOrigins.includes(origin) ? cb(null, true) : cb(new Error('Not allowed by CORS'));
    }
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      return cb(null, true);
    }
    return cb(new Error('Origin not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Safe base64 upload helper (prevents arbitrary extensions & path traversal)
const ALLOWED_UPLOAD_EXTS = new Set(['.pdf', '.doc', '.docx', '.xls', '.xlsx', '.png', '.jpg', '.jpeg']);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
function saveSafeBase64Upload(subDir, prefix, originalFileName, fileData) {
  const safeSubDir = String(subDir).replace(/[^a-zA-Z0-9_-]/g, '');
  const safePrefix = String(prefix).replace(/[^a-zA-Z0-9_-]/g, '');
  const rawExt = path.extname(String(originalFileName || 'document.pdf')).toLowerCase();
  if (!ALLOWED_UPLOAD_EXTS.has(rawExt)) {
    throw new Error(`نوع الملف غير مسموح به (${rawExt || 'غير معروف'}). المسموح: PDF, Word, Excel, JPG, PNG`);
  }
  let base64Content = String(fileData || '');
  if (base64Content.includes(';base64,')) {
    base64Content = base64Content.split(';base64,')[1];
  }
  const buffer = Buffer.from(base64Content, 'base64');
  if (!buffer || buffer.length === 0) {
    throw new Error('محتوى الملف فارغ أو غير صالح');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('حجم الملف يتجاوز الحد الأقصى المسموح به (15 ميجابايت)');
  }
  const uploadsDir = path.join(__dirname, 'uploads', safeSubDir);
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
  const uniqueName = `${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${rawExt}`;
  const targetPath = path.join(uploadsDir, uniqueName);
  fs.writeFileSync(targetPath, buffer);
  return {
    uniqueName,
    publicUrl: `/uploads/${safeSubDir}/${uniqueName}`,
    size: buffer.length,
    originalName: path.basename(String(originalFileName || uniqueName))
  };
}

function resolveSafeUploadPath(relPath) {
  const uploadsRoot = path.resolve(__dirname, 'uploads');
  const cleaned = String(relPath || '').replace(/^\/+/, '');
  const resolved = path.resolve(__dirname, cleaned);
  if (!resolved.startsWith(uploadsRoot + path.sep)) {
    return null;
  }
  return resolved;
}

// Login brute-force rate limiter (sliding 15-minute window)
const loginAttempts = new Map();
function loginRateLimiter(req, res, next) {
  const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
  const username = String(req.body?.username || '').trim().toLowerCase();
  const key = `${ip}:${username}`;
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = loginAttempts.get(key);
  if (entry && now - entry.firstAt < windowMs && entry.count >= 10) {
    return res.status(429).json({
      error: 'تم تجاوز الحد المسموح لمحاولات تسجيل الدخول. يرجى المحاولة بعد 15 دقيقة.'
    });
  }
  res.on('finish', () => {
    if (res.statusCode === 401) {
      const cur = loginAttempts.get(key);
      if (!cur || now - cur.firstAt >= windowMs) {
        loginAttempts.set(key, { count: 1, firstAt: now });
      } else {
        cur.count += 1;
      }
    } else if (res.statusCode === 200) {
      loginAttempts.delete(key);
    }
  });
  next();
}

const { sanitizeMojibake } = require('./scripts/fix_mojibake');
// Global response sanitizer: automatically decodes any mojibake in outgoing JSON
app.use((req, res, next) => {
  const originalJson = res.json;
  res.json = function(data) {
    return originalJson.call(this, sanitizeMojibake(data));
  };
  next();
});

// Helper: Egyptian Fiscal Year (starts July 1 -> July 1, 2026 to June 30, 2027 is FY 2027 / "2026/2027")
function getCurrentFiscalYear(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const startYear = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
  return `${startYear}/${startYear + 1}`;
}

// Helper: Audit Logger
async function logAudit(req, action, entityName, entityId, details) {
  try {
    const user = req.user || { UserId: 1, Username: 'sa', Role: 'Admin' };
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
    
    await query(`
      INSERT INTO AuditLogs (UserId, Username, UserRole, Action, EntityName, EntityId, Details, IpAddress)
      VALUES (@userId, @username, @userRole, @action, @entityName, @entityId, @details, @ipAddress)
    `, {
      userId: user.UserId || 1,
      username: user.Username || 'sa',
      userRole: user.Role || 'Admin',
      action,
      entityName,
      entityId: String(entityId || ''),
      details: typeof details === 'object' ? JSON.stringify(details) : String(details || ''),
      ipAddress: String(ip)
    });
  } catch (err) {
    console.error('Audit Logging Error:', err.message);
  }
}

// Authentication Middleware (strict JWT verification)
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'غير مصرح لك بالوصول — يرجى تسجيل الدخول أولاً' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err || !user) {
      return res.status(401).json({ error: 'انتهت صلاحية الجلسة أو رمز الدخول غير صالح — يرجى تسجيل الدخول مجدداً' });
    }
    req.user = user;
    next();
  });
};

const requireRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'غير مصرح لك بالوصول - يجب تسجيل الدخول' });
    }
    // IT has unrestricted access to everything in the system
    if (req.user.Role === 'IT') return next();
    // Admin (المشرف العام) has access to everything EXCEPT strictly IT-only routes
    const isItOnlyRoute = roles.length === 1 && roles[0] === 'IT';
    if (req.user.Role === 'Admin' && !isItOnlyRoute) return next();
    if (!roles.includes(req.user.Role)) {
      return res.status(403).json({ 
        error: isItOnlyRoute
          ? 'هذه الشاشة مخصصة لقسم تقنية المعلومات (IT) فقط.'
          : `ليس لديك صلاحية للقيام بهذا الإجراء. الصلاحيات المطلوبة: [${roles.join(', ')}]`
      });
    }
    next();
  };
};

// Protect /uploads and /api/registry after authenticateToken is defined
app.use('/uploads', authenticateToken, express.static(path.join(__dirname, 'uploads'), {
  dotfiles: 'deny',
  setHeaders: (res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'attachment');
  }
}));
app.use('/api/registry', authenticateToken, require('./config/registryRoutes'));

// ============================================================================
// 1. AUTHENTICATION & USERS
// ============================================================================

app.post('/api/auth/login', loginRateLimiter, async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'برجاء إدخال اسم المستخدم وكلمة المرور' });
    }

    const users = await query('SELECT * FROM Users WHERE Username = @username AND IsActive = 1', { username });
    if (!users || users.length === 0) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const user = users[0];
    const isMatch = await bcrypt.compare(password, user.PasswordHash);
    if (!isMatch) {
      return res.status(401).json({ error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
    }

    const token = jwt.sign(
      { UserId: user.UserId, Username: user.Username, Role: user.Role, FullName: user.FullName, Department: user.Department },
      JWT_SECRET,
      { expiresIn: '12h' }
    );

    await logAudit({ user }, 'تسجيل دخول ناجح', 'المستخدمين', user.UserId, `تسجيل الدخول للمستخدم ${user.FullName} كـ ${user.Role}`);

    res.json({
      token,
      user: {
        userId: user.UserId,
        username: user.Username,
        role: user.Role,
        fullName: user.FullName,
        department: user.Department
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  res.json({ user: req.user });
});

// Change own password (available to every authenticated user)
app.put('/api/auth/change-password', authenticateToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'برجاء إدخال كلمة المرور الحالية والجديدة' });
    }
    if (String(newPassword).length < 4) {
      return res.status(400).json({ error: 'يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل' });
    }

    const userId = req.user.UserId || req.user.userId;
    const rows = await query('SELECT UserId, Username, FullName, PasswordHash FROM Users WHERE UserId = @userId AND IsActive = 1', { userId });
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'المستخدم غير موجود' });
    }

    const dbUser = rows[0];
    const isMatch = await bcrypt.compare(String(currentPassword), dbUser.PasswordHash);
    if (!isMatch) {
      return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    }

    const newHash = await bcrypt.hash(String(newPassword), 10);
    await query('UPDATE Users SET PasswordHash = @newHash WHERE UserId = @userId', { newHash, userId });
    await logAudit(req, 'تغيير كلمة المرور', 'المستخدمين', userId, `قام المستخدم ${dbUser.Username} بتغيير كلمة المرور الخاصة به`);

    res.json({ success: true, message: 'تم تغيير كلمة المرور بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/users', authenticateToken, requireRoles('Admin'), async (req, res) => {
  try {
    const users = await query('SELECT UserId, Username, FullName, Role, Department, CreatedAt, IsActive FROM Users ORDER BY UserId ASC');
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users', authenticateToken, requireRoles('Admin'), async (req, res) => {
  try {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '').trim();
    const fullName = String(req.body?.fullName || '').trim();
    const role = String(req.body?.role || '').trim();
    const department = String(req.body?.department || 'الإدارة العامة للعقود والمشتريات').trim();

    const VALID_ROLES = ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'];
    if (!username || username.length < 2) {
      return res.status(400).json({ error: 'اسم المستخدم مطلوب ويجب أن يكون حرفين على الأقل' });
    }
    if (!fullName) {
      return res.status(400).json({ error: 'الاسم الكامل مطلوب' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'الدور الوظيفي المحدد غير صالح' });
    }
    if (password && password.length < 4) {
      return res.status(400).json({ error: 'يجب أن تكون كلمة المرور 4 أحرف على الأقل' });
    }

    const existing = await query('SELECT UserId FROM Users WHERE LOWER(LTRIM(RTRIM(Username))) = LOWER(@username)', { username });
    if (existing && existing.length > 0) {
      return res.status(409).json({ error: 'اسم المستخدم مسجل مسبقاً — لا يمكن تكراره' });
    }

    const passwordHash = await bcrypt.hash(password || '1', 10);
    const result = await query(`
      INSERT INTO Users (Username, PasswordHash, FullName, Role, Department, IsActive)
      VALUES (@username, @passwordHash, @fullName, @role, @department, 1)
    `, {
      username, passwordHash, fullName, role, department
    });

    const newUserId = result.lastID;
    await logAudit(req, 'إنشاء مستخدم جديد', 'المستخدمين', newUserId, `تم إنشاء الحساب ${username} باسم ${fullName} بالصلاحية ${role}`);
    res.json({ message: 'تم إنشاء المستخدم بنجاح', userId: newUserId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin / IT: edit user profile, role, and active status
app.put('/api/users/:id', authenticateToken, requireRoles('Admin', 'IT'), async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (!targetId || isNaN(targetId)) {
      return res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    }

    const existing = await query('SELECT * FROM Users WHERE UserId = @targetId', { targetId });
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'المستخدم غير موجود' });
    }
    const target = existing[0];

    // Prevent non-IT from editing or promoting to IT
    const VALID_ROLES = ['IT', 'Admin', 'TenderOfficer', 'CommitteeMember', 'FinancialAuditor', 'VendorManager', 'Auditor'];
    const fullName = req.body?.fullName !== undefined ? String(req.body.fullName).trim() : target.FullName;
    const role = req.body?.role !== undefined ? String(req.body.role).trim() : target.Role;
    const department = req.body?.department !== undefined ? String(req.body.department).trim() : target.Department;
    const isActive = req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : (target.IsActive ? 1 : 0);

    if (!fullName) {
      return res.status(400).json({ error: 'الاسم الكامل مطلوب' });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: 'الدور الوظيفي المحدد غير صالح' });
    }
    if (req.user.Role !== 'IT' && (target.Role === 'IT' || role === 'IT')) {
      return res.status(403).json({ error: 'تعديل أو تعيين حسابات IT مسموح لقسم IT فقط' });
    }
    const currentUserId = req.user.UserId || req.user.userId;
    if (targetId === currentUserId && isActive === 0) {
      return res.status(400).json({ error: 'لا يمكنك تعطيل حسابك الحالي أثناء تسجيل الدخول' });
    }

    await query(`
      UPDATE Users
      SET FullName = @fullName, Role = @role, Department = @department, IsActive = @isActive
      WHERE UserId = @targetId
    `, { fullName, role, department, isActive, targetId });

    await logAudit(
      req,
      'تعديل بيانات مستخدم',
      'المستخدمين',
      targetId,
      `تحديث حساب ${target.Username}: الاسم=${fullName}، الدور=${role}، الحالة=${isActive ? 'نشط' : 'معطل'}`
    );

    res.json({ success: true, message: 'تم تحديث بيانات المستخدم بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin / IT: reset/change password for a user (non-IT cannot reset IT password)
app.put('/api/users/:id/password', authenticateToken, requireRoles('Admin', 'IT'), async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    const { newPassword } = req.body || {};
    if (!targetId || isNaN(targetId)) {
      return res.status(400).json({ error: 'معرف المستخدم غير صالح' });
    }
    if (!newPassword || String(newPassword).length < 4) {
      return res.status(400).json({ error: 'يجب أن تكون كلمة المرور الجديدة 4 أحرف على الأقل' });
    }

    const existing = await query('SELECT UserId, Username, FullName, Role FROM Users WHERE UserId = @targetId', { targetId });
    if (!existing || existing.length === 0) {
      return res.status(404).json({ error: 'المستخدم غير موجود' });
    }
    if (req.user.Role !== 'IT' && existing[0].Role === 'IT') {
      return res.status(403).json({ error: 'تغيير كلمة مرور حسابات IT مسموح لقسم IT فقط' });
    }

    const newHash = await bcrypt.hash(String(newPassword), 10);
    await query('UPDATE Users SET PasswordHash = @newHash WHERE UserId = @targetId', { newHash, targetId });
    await logAudit(req, 'إعادة تعيين كلمة مرور', 'المستخدمين', targetId, `قام ${req.user.Username} بإعادة تعيين كلمة المرور للمستخدم ${existing[0].Username}`);

    res.json({ success: true, message: `تم تحديث كلمة مرور (${existing[0].FullName}) بنجاح` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 2. AUDIT TRAIL & ARCHIVE (IT Only)
// ============================================================================

app.get('/api/audit-logs', authenticateToken, requireRoles('IT'), async (req, res) => {
  try {
    const { user, action } = req.query;
    let sqlQuery = 'SELECT TOP 300 * FROM AuditLogs WHERE 1=1';
    const params = {};
    if (user) {
      sqlQuery += ' AND Username = @user';
      params.user = user;
    }
    if (action) {
      sqlQuery += ' AND Action LIKE @action';
      params.action = `%${action}%`;
    }
    sqlQuery += ' ORDER BY LogId DESC';
    const logs = await query(sqlQuery, params);
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/archive', authenticateToken, requireRoles('IT'), async (req, res) => {
  try {
    const { entityType, status } = req.query;
    let sqlQuery = 'SELECT * FROM ArchivedItems WHERE 1=1';
    const params = {};
    if (entityType && entityType !== 'ALL') {
      sqlQuery += ' AND EntityType = @entityType';
      params.entityType = entityType;
    }
    if (status === 'ARCHIVED') {
      sqlQuery += ' AND IsRestored = 0';
    } else if (status === 'RESTORED') {
      sqlQuery += ' AND IsRestored = 1';
    }
    sqlQuery += ' ORDER BY ArchiveId DESC';
    const archives = await query(sqlQuery, params);
    res.json(archives);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/archive/restore', authenticateToken, requireRoles('IT'), async (req, res) => {
  try {
    const archiveId = parseInt(req.body?.archiveId, 10);
    if (!archiveId || isNaN(archiveId)) {
      return res.status(400).json({ error: 'معرف السجل المؤرشف غير صالح' });
    }

    const rows = await query('SELECT * FROM ArchivedItems WHERE ArchiveId = @archiveId', { archiveId });
    if (!rows || rows.length === 0) {
      return res.status(404).json({ error: 'العنصر غير موجود في الأرشيف' });
    }

    const item = rows[0];
    if (item.IsRestored) {
      return res.status(400).json({ error: 'تم استرجاع هذا العنصر مسبقاً' });
    }

    const entityId = parseInt(item.EntityId, 10);
    const restoredBy = req.user?.FullName || req.user?.Username || 'IT';

    if (item.EntityType === 'NeedsRequest' || item.EntityType === 'طلب احتياج') {
      await query("UPDATE NeedsRequests SET IsDeleted = 0, Status = CASE WHEN Status = N'مؤرشف' THEN N'نشط' ELSE Status END WHERE RequestId = @entityId", { entityId });
    } else if (item.EntityType === 'Tender' || item.EntityType === 'عملية مطروحة') {
      await query("UPDATE Tenders SET IsDeleted = 0 WHERE TenderId = @entityId", { entityId });
    } else if (item.EntityType === 'Vendor' || item.EntityType === 'مورد') {
      await query("UPDATE Vendors SET IsDeleted = 0 WHERE VendorId = @entityId", { entityId });
    }

    await query(`
      UPDATE ArchivedItems
      SET IsRestored = 1, RestoredBy = @restoredBy, RestoredAt = GETDATE()
      WHERE ArchiveId = @archiveId
    `, { restoredBy, archiveId });

    await logAudit(req, 'استرجاع من الأرشيف', item.EntityType, entityId, `تم استرجاع (${item.EntityName}) من الأرشيف بواسطة ${restoredBy}`);

    res.json({ success: true, message: `تم استرجاع (${item.EntityName}) بنجاح وإعادته للنظام` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 3. STEP 1: VENDORS REGISTRY & BLACKLIST
// ============================================================================

app.get('/api/vendors', authenticateToken, async (req, res) => {
  try {
    const { isBlacklisted, isRegistered, search, vendorType } = req.query;
    let sqlQuery = 'SELECT * FROM Vendors WHERE IsDeleted = 0';
    let params = {};

    if (isBlacklisted !== undefined) {
      sqlQuery += ' AND IsBlacklisted = @isBlacklisted';
      params.isBlacklisted = isBlacklisted === 'true' ? 1 : 0;
    }
    if (isRegistered !== undefined) {
      sqlQuery += ' AND IsRegistered = @isRegistered';
      params.isRegistered = isRegistered === 'true' ? 1 : 0;
    }
    if (vendorType) {
      sqlQuery += ' AND VendorType = @vendorType';
      params.vendorType = vendorType;
    }
    if (search) {
      sqlQuery += ' AND (CompanyName LIKE @search OR TaxCardNo LIKE @search OR CommercialRegisterNo LIKE @search)';
      params.search = `%${search}%`;
    }

    sqlQuery += ' ORDER BY VendorId DESC';
    const vendors = await query(sqlQuery, params);

    // Calculate Expiry Status Alerts
    const now = new Date();
    const enriched = vendors.map(v => {
      let taxDays = null;
      let taxAlert = 'سارية';
      if (v.TaxCardExpiry) {
        const exp = new Date(v.TaxCardExpiry);
        taxDays = Math.ceil((exp - now) / (1000 * 60 * 60 * 24));
        if (taxDays < 0) taxAlert = 'منتهية';
        else if (taxDays <= 30) taxAlert = 'توشك على الانتهاء (أقل من 30 يوماً)';
        else if (taxDays <= 60) taxAlert = 'قاربت على الانتهاء (أقل من 60 يوماً)';
      }

      let crDays = null;
      let crAlert = 'سارٍ';
      if (v.CommercialRegisterExpiry) {
        const exp = new Date(v.CommercialRegisterExpiry);
        crDays = Math.ceil((exp - now) / (1000 * 60 * 60 * 24));
        if (crDays < 0) crAlert = 'منتهي';
        else if (crDays <= 30) crAlert = 'يوشك على الانتهاء (أقل من 30 يوماً)';
        else if (crDays <= 60) crAlert = 'قارب على الانتهاء (أقل من 60 يوماً)';
      }

      return {
        ...v,
        TaxCardDaysRemaining: taxDays,
        TaxCardAlertStatus: taxAlert,
        CommercialRegisterDaysRemaining: crDays,
        CommercialRegisterAlertStatus: crAlert,
        HasExpiringDocuments: (taxDays !== null && taxDays <= 60) || (crDays !== null && crDays <= 60)
      };
    });

    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/vendors', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const {
      companyName, vendorType, legalEntity, companyType, address, phone, fax, email, 
      taxCardNo, taxCardExpiry, commercialRegisterNo, commercialRegisterExpiry, 
      categoryGroup, constructionGrade, constructionBranch, isRegistered, hasPreviousWorks
    } = req.body;

    const cleanCompanyName = String(companyName || '').trim();
    const cleanTaxCardNo = String(taxCardNo || '').trim();
    const cleanCR = commercialRegisterNo ? String(commercialRegisterNo).trim() : null;
    const cleanEmail = email ? String(email).trim() : null;

    if (!cleanCompanyName || !cleanTaxCardNo) {
      return res.status(400).json({ error: 'اسم الشركة ورقم البطاقة الضريبية حقول إجبارية' });
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'صيغة البريد الإلكتروني غير صحيحة' });
    }

    // Unique Constraints Check (CompanyName, TaxCardNo, CommercialRegisterNo)
    const existingName = await query('SELECT VendorId FROM Vendors WHERE LOWER(LTRIM(RTRIM(CompanyName))) = LOWER(@cleanCompanyName) AND IsDeleted = 0', { cleanCompanyName });
    if (existingName && existingName.length > 0) {
      return res.status(409).json({ error: `اسم الشركة (${cleanCompanyName}) مسجل مسبقاً في النظام — لا يمكن تكراره.` });
    }

    const existingTax = await query('SELECT VendorId FROM Vendors WHERE LTRIM(RTRIM(TaxCardNo)) = @cleanTaxCardNo AND IsDeleted = 0', { cleanTaxCardNo });
    if (existingTax && existingTax.length > 0) {
      return res.status(409).json({ error: `رقم البطاقة الضريبية (${cleanTaxCardNo}) مسجل مسبقاً لشركة أخرى في النظام.` });
    }

    if (cleanCR) {
      const existingCR = await query('SELECT VendorId FROM Vendors WHERE LTRIM(RTRIM(CommercialRegisterNo)) = @cleanCR AND IsDeleted = 0', { cleanCR });
      if (existingCR && existingCR.length > 0) {
        return res.status(409).json({ error: `رقم السجل التجاري (${cleanCR}) مسجل مسبقاً لشركة أخرى في النظام.` });
      }
    }

    const finalLegalEntity = legalEntity || companyType || 'أفراد';
    const finalVendorType = vendorType || (constructionGrade && constructionGrade !== 'غير مجدول' ? 'مقاول' : 'مورد');

    const result = await query(`
      INSERT INTO Vendors (
        CompanyName, VendorType, LegalEntity, CompanyType, Address, Phone, Fax, Email, 
        TaxCardNo, TaxCardExpiry, CommercialRegisterNo, CommercialRegisterExpiry, 
        CategoryGroup, ConstructionGrade, ConstructionBranch,
        IsRegistered, HasPreviousWorks, IsBlacklisted, IsDeleted
      ) VALUES (
        @companyName, @vendorType, @legalEntity, @companyType, @address, @phone, @fax, @email,
        @taxCardNo, @taxCardExpiry, @commercialRegisterNo, @commercialRegisterExpiry,
        @categoryGroup, @constructionGrade, @constructionBranch,
        @isRegistered, @hasPreviousWorks, 0, 0
      )
    `, {
      companyName,
      vendorType: finalVendorType,
      legalEntity: finalLegalEntity,
      companyType: finalLegalEntity,
      address: address || null,
      phone: phone || null,
      fax: fax || null,
      email: email || null,
      taxCardNo,
      taxCardExpiry: taxCardExpiry || null,
      commercialRegisterNo: commercialRegisterNo || null,
      commercialRegisterExpiry: commercialRegisterExpiry || null,
      categoryGroup: categoryGroup || null,
      constructionGrade: constructionGrade || 'غير مجدول',
      constructionBranch: constructionBranch || null,
      isRegistered: isRegistered !== undefined ? (isRegistered ? 1 : 0) : 1,
      hasPreviousWorks: hasPreviousWorks !== undefined ? (hasPreviousWorks ? 1 : 0) : 1
    });

    const vendorId = result.lastID;
    await logAudit(req, 'تسجيل شركة/مورد', 'سجل الموردين', vendorId, `تم تسجيل ${companyName} كـ ${finalVendorType} (بطاقة: ${taxCardNo} - سجل: ${commercialRegisterNo || 'غير مدخل'})`);

    res.json({ message: 'تم تسجيل الشركة بنجاح بسجل الموردين والمقاولين', vendorId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Blacklist Vendor
app.post('/api/vendors/:id/blacklist', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { blacklistReason, blacklistAuthority, blacklistDate } = req.body;

    if (!blacklistReason) {
      return res.status(400).json({ error: 'برجاء توضيح سبب الشطب والإدراج بالقائمة السوداء' });
    }

    await query(`
      UPDATE Vendors
      SET IsBlacklisted = 1,
          BlacklistReason = @blacklistReason,
          BlacklistAuthority = @blacklistAuthority,
          BlacklistDate = @blacklistDate
      WHERE VendorId = @vendorId
    `, {
      vendorId,
      blacklistReason,
      blacklistAuthority: blacklistAuthority || 'مجلس الإدارة / السلطة المختصة',
      blacklistDate: blacklistDate || new Date().toISOString().split('T')[0]
    });

    await logAudit(req, 'إدراج بسجل الشطب ⛔', 'سجل الشطب', vendorId, `تم إدراج الشركة بسجل الشطب والممنوعين من التعامل. السبب: ${blacklistReason}`);
    res.json({ message: 'تم إضافة الشركة إلى سجل الشطب والممنوعين من التعامل بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Unblacklist Vendor (زر إلغاء الشطب لإحياء السجل مع تسجيل السبب والتاريخ)
app.post('/api/vendors/:id/unblacklist', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const vendorId = req.params.id;
    const { unblacklistedReason, unblacklistedAuthority, unblacklistedDate } = req.body;

    if (!unblacklistedReason) {
      return res.status(400).json({ error: 'برجاء تسجيل مسوغات وقرار إلغاء الشطب لإحياء السجل' });
    }

    await query(`
      UPDATE Vendors
      SET IsBlacklisted = 0,
          UnblacklistedReason = @unblacklistedReason,
          UnblacklistedAuthority = @unblacklistedAuthority,
          UnblacklistedDate = @unblacklistedDate
      WHERE VendorId = @vendorId
    `, {
      vendorId,
      unblacklistedReason,
      unblacklistedAuthority: unblacklistedAuthority || 'مجلس الإدارة',
      unblacklistedDate: unblacklistedDate || new Date().toISOString().split('T')[0]
    });

    await logAudit(req, 'إلغاء الشطب وإعادة قيد الشركة ✅', 'سجل الشطب', vendorId, `تم إلغاء الشطب وإعادة قيد الشركة بالسجل. المسوغات: ${unblacklistedReason}`);
    res.json({ message: 'تم إلغاء الشطب وإعادة قيد الشركة بنجاح في سجل الموردين والمقاولين' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/supply-categories', async (req, res) => {
  try {
    const categories = await query('SELECT * FROM SupplyCategories ORDER BY CategoryId ASC');
    res.json(categories);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 4. STEP 2: TENDERS MASTER & TENDER ITEMS (الطرح والاحتياجات)
// ============================================================================

app.get('/api/needs-requests', authenticateToken, async (req, res) => {
  try {
    const requests = await query('SELECT * FROM NeedsRequests WHERE IsDeleted = 0 ORDER BY RequestId DESC');
    res.json(requests);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/needs-requests', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const {
      operationName, operationType, estimatedValue, requestingDepartment, budgetHoldReference,
      executionDuration, fiscalYear, reservationType, initialReservation,
      approvalAuthorityDate, submittalType, warehouseBalance, constructionBranch, requiredGrade
    } = req.body;

    const cleanOpName = String(operationName || '').trim();
    const cleanDept = String(requestingDepartment || '').trim();
    const cleanFy = fiscalYear || getCurrentFiscalYear();

    if (!cleanOpName || !operationType || !cleanDept) {
      return res.status(400).json({ error: 'اسم العملية ونوعها والجهة الطالبة حقول إجبارية' });
    }
    if (estimatedValue !== undefined && estimatedValue !== null && estimatedValue !== '' && Number(estimatedValue) < 0) {
      return res.status(400).json({ error: 'القيمة التقديرية لا يمكن أن تكون بالسالب' });
    }

    const dupNeed = await query(
      `SELECT RequestId FROM NeedsRequests
       WHERE LOWER(LTRIM(RTRIM(OperationName))) = LOWER(@cleanOpName)
         AND FiscalYear = @cleanFy
         AND IsDeleted = 0
         AND ISNULL(WorkflowStatus, N'') <> N'مرفوض'
         AND ISNULL(AuthorityApprovalStatus, N'') <> N'مرفوض'`,
      { cleanOpName, cleanFy }
    );
    if (dupNeed && dupNeed.length > 0) {
      return res.status(409).json({
        error: `يوجد طلب احتياج مسجل بنفس الاسم (${cleanOpName}) في العام المالي (${cleanFy}) — لا يمكن تكراره.`
      });
    }

    const result = await query(`
      INSERT INTO NeedsRequests (
        OperationName, OperationType, EstimatedValue, RequestingDepartment, BudgetHoldReference, ExecutionDuration,
        FiscalYear, ReservationType, InitialReservation, ApprovalAuthorityDate, SubmittalType,
        WarehouseBalance, ConstructionBranch, RequiredGrade, Status, IsDeleted
      ) VALUES (
        @operationName, @operationType, @estimatedValue, @requestingDepartment, @budgetHoldReference, @executionDuration,
        @fiscalYear, @reservationType, @initialReservation, @approvalAuthorityDate, @submittalType,
        @warehouseBalance, @constructionBranch, @requiredGrade, N'معلق', 0
      )
    `, {
      operationName, operationType, estimatedValue, requestingDepartment, 
      budgetHoldReference: budgetHoldReference || null,
      executionDuration: executionDuration || null,
      fiscalYear: fiscalYear || getCurrentFiscalYear(), reservationType: reservationType || 'موازنة الشركة', 
      initialReservation: initialReservation || estimatedValue,
      approvalAuthorityDate: approvalAuthorityDate || null, submittalType: submittalType || 'مظروفيين',
      warehouseBalance: warehouseBalance || 'لا يوجد رصيد بالمخازن', constructionBranch: constructionBranch || null, 
      requiredGrade: requiredGrade || null
    });

    const requestId = result.lastID;
    await logAudit(req, 'إضافة طلب احتياج', 'طلبات الاحتياج', requestId, `تم إنشاء طلب احتياج لعملية: ${operationName} بمذكرة حجز رقم ${budgetHoldReference || 'بدون'} بقيمة تقديرية ${estimatedValue} ج.م`);

    res.json({ message: 'تم إضافة طلب الاحتياج بنجاح', requestId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function generateTenderNumber(operationType, tenderMethod, fiscalYear) {
  let symbol = 'هـ';
  if (operationType === 'تعاقدات') {
    if (tenderMethod === 'مناقصة عامة') symbol = 'هـ';
    else if (tenderMethod === 'مناقصة محدودة') symbol = 'هـ م';
    else if (tenderMethod === 'ممارسة عامة') symbol = 'م ع';
    else if (tenderMethod === 'ممارسة محدودة') symbol = 'م ح';
    else if (tenderMethod === 'ممارسة محلية') symbol = 'م م';
    else if (tenderMethod === 'أمر مباشر') symbol = 'ا م';
  } else if (operationType === 'توريدات') {
    if (tenderMethod === 'مناقصة عامة') symbol = 'ت';
    else if (tenderMethod === 'مناقصة محدودة') symbol = 'ت م';
    else if (tenderMethod === 'ممارسة عامة') symbol = 'م ت';
    else if (tenderMethod === 'ممارسة محلية') symbol = 'م';
    else if (tenderMethod === 'أمر مباشر') symbol = 'أ';
  } else if (operationType === 'مزادات') {
    if (tenderMethod === 'مزايدة عامة') symbol = 'ز';
    else if (tenderMethod === 'مزايدة محدودة') symbol = 'ز م';
    else if (tenderMethod === 'أمر مباشر') symbol = 'ز أ';
  }

  const existing = await query(
    'SELECT COUNT(*) as count FROM Tenders WHERE TenderSymbol = @symbol AND FiscalYear = @fiscalYear',
    { symbol, fiscalYear }
  );

  const count = (existing && existing[0] && existing[0].count ? existing[0].count : 0) + 1;
  return {
    tenderNumber: `${count}/${fiscalYear}-${symbol}`,
    tenderSymbol: symbol
  };
}

app.get('/api/tenders', authenticateToken, async (req, res) => {
  try {
    const tenders = await query(`
      SELECT T.*, 
             ISNULL(T.TenderName, N.OperationName) AS OperationName,
             CASE
               WHEN ISNULL(T.OperationType, N.OperationType) LIKE N'%توريدات%' THEN N'توريدات'
               WHEN ISNULL(T.OperationType, N.OperationType) LIKE N'%تعاقدات%' THEN N'تعاقدات'
               WHEN ISNULL(T.OperationType, N.OperationType) LIKE N'%مقاولات%' THEN N'مقاولات'
               WHEN ISNULL(T.OperationType, N.OperationType) LIKE N'%مزادات%' THEN N'مزادات'
               ELSE ISNULL(T.OperationType, N.OperationType)
             END AS OperationType,
             ISNULL(T.EstimatedValue, N.EstimatedValue) AS EstimatedValue,
             ISNULL(T.RequestingDepartment, N.RequestingDepartment) AS RequestingDepartment,
             N.BudgetHoldReference as ReqBudgetRef,
             ISNULL(T.SubmittalType, ISNULL(N.SubmittalType, N'مظروف واحد')) AS SubmittalType,
             ISNULL(T.TechnicalEvaluationMethod, ISNULL(N.TechnicalEvaluationMethod, N'مطابق أو غير مطابق')) AS TechnicalEvaluationMethod,
             ISNULL(T.MinPassingScore, ISNULL(N.MinPassingScore, 70)) AS MinPassingScore,
             ISNULL(T.TotalEvaluationScore, ISNULL(N.TotalEvaluationScore, 100)) AS TotalEvaluationScore,
             ISNULL(T.AllowSplitAwarding, ISNULL(N.AllowSplitAwarding, 0)) AS AllowSplitAwarding,
             ISNULL(T.OpeningSessionType, N'فني') AS OpeningSessionType,
             (SELECT COUNT(*) FROM BidSubmissions BS WHERE BS.TenderId = T.TenderId AND BS.IsDeleted = 0) AS SubmissionsCount,
             N.OperationItems
      FROM Tenders T
      LEFT JOIN NeedsRequests N ON T.RequestId = N.RequestId
      WHERE T.IsDeleted = 0
      ORDER BY T.TenderId DESC
    `);
    // node-mssql returns an array when SELECT T.* shadows a column name with an alias
    const normalized = tenders.map(row => {
      const out = { ...row };
      for (const k of Object.keys(out)) {
        if (Array.isArray(out[k])) {
          const nonNull = out[k].filter(v => v !== null && v !== undefined && v !== '');
          out[k] = nonNull.length > 0 ? nonNull[nonNull.length - 1] : out[k][0];
        }
      }
      return out;
    });
    res.json(normalized);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tenders/:tenderId/items', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.params;
    let items = await query('SELECT * FROM TenderItems WHERE TenderId = @tenderId ORDER BY ItemNumber ASC', { tenderId });
    
    // Auto-populate from NeedsRequests if TenderItems is empty
    if (!items || items.length === 0) {
      const tRow = await query('SELECT RequestId, TechnicalEvaluationMethod, MinPassingScore FROM Tenders WHERE TenderId = @tenderId', { tenderId });
      if (tRow.length > 0 && tRow[0].RequestId) {
        const reqRow = await query('SELECT OperationItems, OperationName, TechnicalEvaluationMethod, MinPassingScore FROM NeedsRequests WHERE RequestId = @reqId', { reqId: tRow[0].RequestId });
        if (reqRow.length > 0 && reqRow[0].OperationItems) {
          try {
            const opItems = typeof reqRow[0].OperationItems === 'string' ? JSON.parse(reqRow[0].OperationItems) : reqRow[0].OperationItems;
            if (Array.isArray(opItems) && opItems.length > 0) {
              for (let i = 0; i < opItems.length; i++) {
                const oi = opItems[i];
                const qty = parseFloat(oi.quantity || 1);
                const price = parseFloat(oi.unitPrice || 0);
                await query(`
                  INSERT INTO TenderItems (
                    TenderId, ItemNumber, ItemDescription, Unit, EstimatedQuantity, EstimatedUnitPrice, Notes,
                    ItemSpecs, ItemMaxScore, ItemMinPassingScore, ItemCriteria, AllowSplit
                  ) VALUES (
                    @tId, @num, @desc, @unit, @qty, @price, @notes, @specs, @maxScore, @minScore, @crit, @split
                  )
                `, {
                  tId: tenderId,
                  num: i + 1,
                  desc: oi.description || oi.name || oi.itemDescription || 'بند رقم ' + (i + 1),
                  unit: oi.unit || 'عدد',
                  qty: qty,
                  price: price,
                  notes: oi.notes || null,
                  specs: oi.specs || null,
                  maxScore: parseFloat(oi.itemMaxScore) || 100,
                  minScore: parseFloat(oi.itemMinPassingScore) || parseFloat(reqRow[0].MinPassingScore) || 70,
                  crit: (oi.criteriaList && oi.criteriaList.length > 0) ? JSON.stringify(oi.criteriaList) : (typeof oi.itemCriteria === 'object' ? JSON.stringify(oi.itemCriteria) : (oi.itemCriteria || null)),
                  split: oi.allowSplit ? 1 : 0
                });
              }
              items = await query('SELECT * FROM TenderItems WHERE TenderId = @tenderId ORDER BY ItemNumber ASC', { tenderId });
            }
          } catch (e) {
            console.warn('Error syncing TenderItems from OperationItems:', e.message);
          }
        }
      }
    }

    const parsed = (items || []).map(it => {
      let criteriaList = [];
      if (it.ItemCriteria) {
        try {
          if (typeof it.ItemCriteria === 'object') {
            criteriaList = it.ItemCriteria;
          } else if (it.ItemCriteria.trim().startsWith('[') || it.ItemCriteria.trim().startsWith('{')) {
            criteriaList = JSON.parse(it.ItemCriteria);
          }
        } catch (e) {
          criteriaList = [];
        }
      }
      if (!criteriaList || criteriaList.length === 0) {
        criteriaList = [
          { name: 'مطابقة المواصفات الفنية وجودة الخامات', maxScore: 40 },
          { name: 'سابقة الأعمال والخبرة في مشروعات مماثلة', maxScore: 25 },
          { name: 'شهادات الجودة وفترات الضمان المعتمدة', maxScore: 20 },
          { name: 'البرنامج الزمني للتوريد وسرعة الاستجابة', maxScore: 15 }
        ];
      }
      return {
        ...it,
        criteriaList: Array.isArray(criteriaList) ? criteriaList : []
      };
    });
    res.json(parsed);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tenders/calculate-booklet', async (req, res) => {
  const { basePrice, isSupply } = req.body;
  const result = calculateTenderBookletPrice(basePrice, isSupply);
  res.json(result);
});

// Master Tender Creation with Master Items & Total Estimated Value Auto-Calculation & Synchronized NeedsRequest Fields
app.post('/api/tenders', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const {
      requestId, tenderName, operationName, operationType, requestingDepartment, tenderMethod, 
      baseBookletPrice, initialGuaranteeAmount, envelopeOpeningDate, budgetHoldReference, reservationType,
      fiscalYear, executionDuration, specsAndConditions, warehouseBalance, estimatedValue,
      adNewspaper1, adNewspaper2, adPublishDate, adDetails,
      evaluationMethod, technicalEvaluationMethod, passingScoreDecimal, minPassingScore,
      allowSplitAwarding, technicalCriteriaNotes, requiresSample, sampleDetails,
      constructionDivision, constructionCategory,
      financialApprovalObtained, financialApprovalDate, financialApprovalNotes,
      bookletFile, items, invitedVendors
    } = req.body;

    const requestData = requestId ? await query('SELECT * FROM NeedsRequests WHERE RequestId = @requestId', { requestId }) : [];
    let reqObj = null;
    let opType = operationType || 'توريدات';
    let fYear = fiscalYear || getCurrentFiscalYear();
    let finalBudgetRef = budgetHoldReference;

    if (requestData && requestData.length > 0) {
      reqObj = requestData[0];
      // Guard: Block rejected needs requests from ever being tendered
      if (reqObj.WorkflowStatus === 'مرفوض' || reqObj.AuthorityApprovalStatus === 'مرفوض') {
        return res.status(400).json({ 
          error: 'هذا الطلب مرفوض من قِبل السلطة المختصة ولا يمكن طرحه. يجب تقديم طلب احتياج جديد.' 
        });
      }
      // Guard: Block tendering the SAME NeedsRequest twice
      const alreadyTendered = await query(
        'SELECT TenderId, TenderNumber FROM Tenders WHERE RequestId = @requestId AND IsDeleted = 0',
        { requestId: parseInt(requestId, 10) }
      );
      if (alreadyTendered && alreadyTendered.length > 0) {
        return res.status(409).json({
          error: `تم طرح طلب الاحتياج رقم (${requestId}) مسبقاً كعملية رقم (${alreadyTendered[0].TenderNumber || alreadyTendered[0].TenderId}) — لا يمكن طرح نفس الطلب مرتين.`
        });
      }
      opType = operationType || reqObj.OperationType || 'توريدات';
      fYear = fiscalYear || reqObj.FiscalYear || getCurrentFiscalYear();
      finalBudgetRef = finalBudgetRef || reqObj.BudgetHoldReference || 'موازنة الشركة';
    } else if (tenderName || operationName) {
      const checkName = String(tenderName || operationName).trim();
      const dupTender = await query(
        'SELECT TenderId FROM Tenders WHERE LOWER(LTRIM(RTRIM(TenderName))) = LOWER(@checkName) AND FiscalYear = @fYear AND IsDeleted = 0',
        { checkName, fYear }
      );
      if (dupTender && dupTender.length > 0) {
        return res.status(409).json({
          error: `توجد عملية مطروحة بنفس الاسم (${checkName}) في العام المالي (${fYear}) — لا يمكن تكرارها.`
        });
      }
    }

    if (estimatedValue !== undefined && estimatedValue !== null && estimatedValue !== '' && Number(estimatedValue) < 0) {
      return res.status(400).json({ error: 'القيمة التقديرية لا يمكن أن تكون بالسالب' });
    }
    if (baseBookletPrice !== undefined && baseBookletPrice !== null && baseBookletPrice !== '' && Number(baseBookletPrice) < 0) {
      return res.status(400).json({ error: 'قيمة كراسة الشروط لا يمكن أن تكون بالسالب' });
    }

    const isSupply = opType === 'توريدات';
    const finalMethod = tenderMethod || (reqObj ? reqObj.TenderMethodSelected : 'مناقصة عامة') || 'مناقصة عامة';
    const { tenderNumber, tenderSymbol } = await generateTenderNumber(opType, finalMethod, fYear);
    const bookletCalc = calculateTenderBookletPrice(baseBookletPrice, isSupply);

    // Parse items from request body or fallback to NeedsRequest OperationItems
    let tenderItemsToSave = [];
    if (items && Array.isArray(items) && items.length > 0) {
      tenderItemsToSave = items;
    } else if (reqObj && reqObj.OperationItems) {
      try {
        const parsed = typeof reqObj.OperationItems === 'string' ? JSON.parse(reqObj.OperationItems) : reqObj.OperationItems;
        if (Array.isArray(parsed) && parsed.length > 0) {
          tenderItemsToSave = parsed;
        }
      } catch (e) {
        tenderItemsToSave = [];
      }
    }

    // Calculate Total Estimated Value from Tender Items or provided value
    let calculatedTotalEstimated = 0;
    if (tenderItemsToSave.length > 0) {
      calculatedTotalEstimated = tenderItemsToSave.reduce((sum, it) => sum + (parseFloat(it.estimatedQuantity || it.quantity || 0) * parseFloat(it.estimatedUnitPrice || it.unitPrice || 0)), 0);
    } else if (estimatedValue) {
      calculatedTotalEstimated = parseFloat(estimatedValue) || 0;
    } else if (reqObj) {
      calculatedTotalEstimated = reqObj.EstimatedValue;
    }

    const finalTenderName = tenderName || operationName || (reqObj ? reqObj.OperationName : 'عملية بدون عنوان');
    const finalDept = requestingDepartment || (reqObj ? reqObj.RequestingDepartment : 'الإدارة العامة للعقود والمشتريات');
    const finalExecDuration = executionDuration || (reqObj ? reqObj.ExecutionDuration : null);
    const finalSpecs = specsAndConditions || (reqObj ? reqObj.SpecsAndConditions : null);
    const finalWarehouse = warehouseBalance || (reqObj ? reqObj.WarehouseBalance : null);
    const finalReservationType = reservationType || (reqObj ? (reqObj.ReservationTypeNew || reqObj.ReservationType) : 'موازنة الشركة');
    const finalEvalMethod = evaluationMethod || technicalEvaluationMethod || (reqObj ? reqObj.TechnicalEvaluationMethod : 'تقرير فني') || 'تقرير فني';
    const finalMinScore = passingScoreDecimal || minPassingScore || (reqObj ? reqObj.MinPassingScore : 70) || 70;
    const finalAllowSplit = allowSplitAwarding !== undefined ? (allowSplitAwarding ? 1 : 0) : (reqObj ? (reqObj.AllowSplitAwarding || (isSupply ? 1 : 0)) : (isSupply ? 1 : 0));
    const finalCriteriaNotes = technicalCriteriaNotes || (reqObj ? reqObj.TechnicalCriteriaNotes : '');
    const finalConstructionDiv = constructionDivision || (reqObj ? (reqObj.ConstructionDivision || reqObj.ConstructionBranch) : null);
    const finalConstructionCat = constructionCategory || (reqObj ? (reqObj.ConstructionCategory || reqObj.RequiredGrade) : null);
    const finalFinApprObtained = financialApprovalObtained !== undefined ? (financialApprovalObtained ? 1 : 0) : (reqObj ? reqObj.FinancialApprovalObtained : 0);
    const finalFinApprDate = financialApprovalDate || (reqObj ? reqObj.FinancialApprovalDate : null);
    const finalFinApprNotes = financialApprovalNotes || (reqObj ? reqObj.FinancialApprovalNotes : null);

    // Handle optional booklet document file upload during tender creation
    let bookletFileName = null;
    let bookletFilePath = null;
    let bookletFileSize = 0;
    let bookletUploadedAt = null;

    if (bookletFile && bookletFile.fileData) {
      try {
        const saved = saveSafeBase64Upload('booklets', 'booklet', bookletFile.fileName || 'booklet.pdf', bookletFile.fileData);
        bookletFileName = saved.originalName;
        bookletFilePath = saved.publicUrl;
        bookletFileSize = saved.size;
        bookletUploadedAt = new Date().toISOString();
      } catch (uploadErr) {
        return res.status(400).json({ error: uploadErr.message });
      }
    }

    // Process Invited Vendors for limited tenders
    const invitedList = Array.isArray(invitedVendors) ? invitedVendors : [];
    const invitedVendorsCount = invitedList.length;
    const invitedVendorsJson = JSON.stringify(invitedList);

    const result = await query(`
      INSERT INTO Tenders (
        RequestId, TenderNumber, TenderSymbol, TenderName, TenderMethod, RequestingDepartment, BudgetHoldReference,
        FiscalYear, BaseBookletPrice, CalculatedBookletPrice, InitialGuaranteeAmount, EnvelopeOpeningDate, 
        AdNewspaper1, AdNewspaper2, AdPublishDate, AdDetails, EvaluationMethod, PassingScoreDecimal,
        RequiresSample, SampleDetails, BookletFileName, BookletFilePath, BookletFileSize, BookletUploadedAt,
        AllowSplitAwarding, TechnicalCriteriaNotes,
        OperationType, ExecutionDuration, WarehouseBalance, SpecsAndConditions, ReservationType, EstimatedValue,
        ConstructionDivision, ConstructionCategory, FinancialApprovalObtained, FinancialApprovalDate, FinancialApprovalNotes,
        InvitedVendorsCount, InvitedVendorsJson,
        Status, IsDeleted
      ) VALUES (
        @requestId, @tenderNumber, @tenderSymbol, @finalTenderName, @finalMethod, @finalDept, @finalBudgetRef,
        @fiscalYear, @baseBookletPrice, @calculatedBookletPrice, @initialGuaranteeAmount, @envelopeOpeningDate,
        @adNewspaper1, @adNewspaper2, @adPublishDate, @adDetails, @finalEvalMethod, @finalMinScore,
        @requiresSample, @sampleDetails, @bookletFileName, @bookletFilePath, @bookletFileSize, @bookletUploadedAt,
        @finalAllowSplit, @finalCriteriaNotes,
        @opType, @finalExecDuration, @finalWarehouse, @finalSpecs, @finalReservationType, @calculatedTotalEstimated,
        @finalConstructionDiv, @finalConstructionCat, @finalFinApprObtained, @finalFinApprDate, @finalFinApprNotes,
        @invitedVendorsCount, @invitedVendorsJson,
        N'نشط', 0
      )
    `, {
      requestId: requestId || null,
      tenderNumber,
      tenderSymbol,
      finalTenderName,
      finalMethod,
      finalDept,
      finalBudgetRef: finalBudgetRef || 'موازنة الشركة',
      fiscalYear: fYear,
      baseBookletPrice,
      calculatedBookletPrice: bookletCalc.finalPrice,
      initialGuaranteeAmount: initialGuaranteeAmount || (calculatedTotalEstimated * 0.015), // standard ~1.5%
      envelopeOpeningDate,
      adNewspaper1: adNewspaper1 || 'الأهرام',
      adNewspaper2: adNewspaper2 || 'الأخبار',
      adPublishDate: adPublishDate || null,
      adDetails: adDetails || null,
      finalEvalMethod,
      finalMinScore,
      requiresSample: requiresSample ? 1 : 0,
      sampleDetails: sampleDetails || null,
      bookletFileName,
      bookletFilePath,
      bookletFileSize,
      bookletUploadedAt,
      finalAllowSplit,
      finalCriteriaNotes,
      opType,
      finalExecDuration,
      finalWarehouse,
      finalSpecs,
      finalReservationType,
      calculatedTotalEstimated,
      finalConstructionDiv,
      finalConstructionCat,
      finalFinApprObtained,
      finalFinApprDate,
      finalFinApprNotes,
      invitedVendorsCount,
      invitedVendorsJson
    });

    const tenderId = result.lastID;

    // Save Master Tender Items
    if (tenderItemsToSave.length > 0) {
      for (let i = 0; i < tenderItemsToSave.length; i++) {
        const it = tenderItemsToSave[i];
        const qty = parseFloat(it.estimatedQuantity || it.quantity || 0);
        const price = parseFloat(it.estimatedUnitPrice || it.unitPrice || 0);
        const total = qty * price;
        await query(`
          INSERT INTO TenderItems (
            TenderId, ItemNumber, ItemDescription, Unit, EstimatedQuantity, EstimatedUnitPrice, EstimatedTotalPrice, Notes,
            ItemSpecs, ItemMaxScore, ItemMinPassingScore, ItemCriteria, AllowSplit
          )
          VALUES (
            @tenderId, @itemNumber, @itemDescription, @unit, @estimatedQuantity, @estimatedUnitPrice, @estimatedTotalPrice, @notes,
            @itemSpecs, @itemMaxScore, @itemMinPassingScore, @itemCriteria, @allowSplit
          )
        `, {
          tenderId,
          itemNumber: i + 1,
          itemDescription: it.itemDescription || it.description || it.name || 'بند غير مسمى',
          unit: it.unit || 'عدد',
          estimatedQuantity: qty,
          estimatedUnitPrice: price,
          estimatedTotalPrice: total,
          notes: it.notes || null,
          itemSpecs: it.specs || it.itemSpecs || null,
          itemMaxScore: parseFloat(it.itemMaxScore) || 100,
          itemMinPassingScore: parseFloat(it.itemMinPassingScore) || 70,
          itemCriteria: (it.criteriaList && Array.isArray(it.criteriaList) && it.criteriaList.length > 0)
            ? JSON.stringify(it.criteriaList)
            : (typeof it.itemCriteria === 'object' ? JSON.stringify(it.itemCriteria) : (it.itemCriteria || null)),
          allowSplit: it.allowSplit !== undefined ? (it.allowSplit ? 1 : 0) : 1
        });
      }
    }

    // Save Invited Vendors into TenderInvitedVendors table
    if (invitedList.length > 0) {
      for (const iv of invitedList) {
        await query(`
          INSERT INTO TenderInvitedVendors (
            TenderId, VendorId, VendorName, TaxCardNo, CommercialRegisterNo, Phone, Email,
            InvitationMethod, InvitationLetterNo, InvitationDate, ResponseStatus, Notes
          ) VALUES (
            @tenderId, @vendorId, @vendorName, @taxCardNo, @commercialRegisterNo, @phone, @email,
            @invitationMethod, @invitationLetterNo, @invitationDate, @responseStatus, @notes
          )
        `, {
          tenderId,
          vendorId: iv.vendorId || iv.VendorId || null,
          vendorName: iv.vendorName || iv.VendorName || iv.companyName || iv.CompanyName || 'شركة غير محددة',
          taxCardNo: iv.taxCardNo || iv.TaxCardNo || null,
          commercialRegisterNo: iv.commercialRegisterNo || iv.CommercialRegisterNo || null,
          phone: iv.phone || iv.Phone || null,
          email: iv.email || iv.Email || null,
          invitationMethod: iv.invitationMethod || 'بريد مسجل بعلم الوصول',
          invitationLetterNo: iv.invitationLetterNo || null,
          invitationDate: iv.invitationDate || new Date().toISOString().split('T')[0],
          responseStatus: iv.responseStatus || 'تم توجيه الدعوة',
          notes: iv.notes || null
        });
      }
    }

    if (requestId) {
      await query("UPDATE NeedsRequests SET Status = N'مطروح' WHERE RequestId = @requestId", { requestId });
    }

    await logAudit(req, 'طرح عملية جديدة', 'شاشة الطرح', tenderId, `تم طرح العملية برقم ${tenderNumber} (${finalMethod}) بقيمة تقديرية ${calculatedTotalEstimated} ج.م ومذكرة حجز: ${finalBudgetRef}. مدعوين: ${invitedVendorsCount}`);

    res.json({ 
      message: 'تم طرح العملية بنجاح برقم: ' + tenderNumber, 
      tenderNumber, 
      tenderId,
      calculatedTotalEstimated,
      totalEstimatedTafqeet: tafqeetCurrency(calculatedTotalEstimated),
      invitedVendorsCount
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET: Tender Invited Vendors for Limited Tenders / Practices
app.get('/api/tenders/:tenderId/invited-vendors', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.params;
    const list = await query(
      'SELECT * FROM TenderInvitedVendors WHERE TenderId = @tenderId ORDER BY InvitedId ASC',
      { tenderId }
    );
    res.json(list || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST: Add Invited Vendor to a Tender
app.post('/api/tenders/:tenderId/invited-vendors', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const {
      vendorId, vendorName, taxCardNo, commercialRegisterNo, phone, email,
      invitationMethod, invitationLetterNo, invitationDate, responseStatus, notes
    } = req.body;

    const cleanVendorName = String(vendorName || '').trim();
    if (!cleanVendorName) {
      return res.status(400).json({ error: 'اسم المورد أو المقاول حقل إجباري' });
    }

    // Prevent inviting the same vendor twice to the same tender
    const dupInvite = await query(
      `SELECT InvitedId FROM TenderInvitedVendors
       WHERE TenderId = @tenderId
         AND ((@vendorId IS NOT NULL AND VendorId = @vendorId) OR LOWER(LTRIM(RTRIM(VendorName))) = LOWER(@cleanVendorName))`,
      { tenderId: parseInt(tenderId, 10), vendorId: vendorId ? parseInt(vendorId, 10) : null, cleanVendorName }
    );
    if (dupInvite && dupInvite.length > 0) {
      return res.status(409).json({ error: `تمت دعوة (${cleanVendorName}) لهذه العملية مسبقاً — لا يمكن تكرار الدعوة.` });
    }

    const insRes = await query(`
      INSERT INTO TenderInvitedVendors (
        TenderId, VendorId, VendorName, TaxCardNo, CommercialRegisterNo, Phone, Email,
        InvitationMethod, InvitationLetterNo, InvitationDate, ResponseStatus, Notes
      ) VALUES (
        @tenderId, @vendorId, @vendorName, @taxCardNo, @commercialRegisterNo, @phone, @email,
        @invitationMethod, @invitationLetterNo, @invitationDate, @responseStatus, @notes
      )
    `, {
      tenderId,
      vendorId: vendorId || null,
      vendorName,
      taxCardNo: taxCardNo || null,
      commercialRegisterNo: commercialRegisterNo || null,
      phone: phone || null,
      email: email || null,
      invitationMethod: invitationMethod || 'بريد مسجل بعلم الوصول',
      invitationLetterNo: invitationLetterNo || null,
      invitationDate: invitationDate || new Date().toISOString().split('T')[0],
      responseStatus: responseStatus || 'تم توجيه الدعوة',
      notes: notes || null
    });

    // Update count in Tenders table
    const countRes = await query('SELECT COUNT(*) as cnt FROM TenderInvitedVendors WHERE TenderId = @tenderId', { tenderId });
    const cnt = countRes[0]?.cnt || 1;
    await query('UPDATE Tenders SET InvitedVendorsCount = @cnt WHERE TenderId = @tenderId', { cnt, tenderId });

    res.json({ message: 'تم إضافة المورد/المقاول لقائمة المدعوين بنجاح', invitedId: insRes.lastID, count: cnt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE: Remove Invited Vendor
app.delete('/api/tenders/:tenderId/invited-vendors/:invitedId', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId, invitedId } = req.params;
    await query('DELETE FROM TenderInvitedVendors WHERE InvitedId = @invitedId AND TenderId = @tenderId', { invitedId, tenderId });
    const countRes = await query('SELECT COUNT(*) as cnt FROM TenderInvitedVendors WHERE TenderId = @tenderId', { tenderId });
    const cnt = countRes[0]?.cnt || 0;
    await query('UPDATE Tenders SET InvitedVendorsCount = @cnt WHERE TenderId = @tenderId', { cnt, tenderId });

    res.json({ message: 'تم حذف المورد من قائمة المدعوين', count: cnt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Upload/Attach Booklet document to an existing tender
app.post('/api/tenders/:id/booklet', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id || isNaN(id)) return res.status(400).json({ error: 'معرف العملية غير صالح' });
    const { fileName, fileData } = req.body;
    if (!fileData) {
      return res.status(400).json({ error: 'لم يتم إرسال ملف كراسة الشروط' });
    }

    let saved;
    try {
      saved = saveSafeBase64Upload('booklets', `booklet-tender-${id}`, fileName || `booklet_${id}.pdf`, fileData);
    } catch (uploadErr) {
      return res.status(400).json({ error: uploadErr.message });
    }

    const originalName = saved.originalName;
    const publicUrl = saved.publicUrl;
    const calculatedSize = saved.size;
    const uploadTime = new Date().toISOString();

    await query(`
      UPDATE Tenders SET
        BookletFileName = @originalName,
        BookletFilePath = @publicUrl,
        BookletFileSize = @calculatedSize,
        BookletUploadedAt = @uploadTime
      WHERE TenderId = @id
    `, { originalName, publicUrl, calculatedSize, uploadTime, id });

    await logAudit(req, 'رفع كراسة الشروط', 'Tenders', id, `تم رفع مستند كراسة الشروط: ${originalName} بحجم ${calculatedSize} بايت`);

    res.json({
      success: true,
      message: 'تم رفع وحفظ مستند كراسة الشروط بنجاح',
      booklet: {
        fileName: originalName,
        filePath: publicUrl,
        fileSize: calculatedSize,
        uploadedAt: uploadTime
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Remove Booklet document from a tender
app.delete('/api/tenders/:id/booklet', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id || isNaN(id)) return res.status(400).json({ error: 'معرف العملية غير صالح' });
    const tenders = await query('SELECT * FROM Tenders WHERE TenderId = @id', { id });
    if (tenders && tenders.length > 0 && tenders[0].BookletFilePath) {
      const fullPath = resolveSafeUploadPath(tenders[0].BookletFilePath);
      if (fullPath && fs.existsSync(fullPath)) {
        try { fs.unlinkSync(fullPath); } catch (e) {}
      }
    }

    await query(`
      UPDATE Tenders SET
        BookletFileName = NULL,
        BookletFilePath = NULL,
        BookletFileSize = 0,
        BookletUploadedAt = NULL
      WHERE TenderId = @id
    `, { id });

    await logAudit(req, 'حذف كراسة الشروط', 'Tenders', id, `تم حذف مستند كراسة الشروط للعملية رقم ${id}`);
    res.json({ success: true, message: 'تم حذف مستند كراسة الشروط' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Download Booklet document
app.get('/api/tenders/:id/booklet/download', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const tenders = await query('SELECT * FROM Tenders WHERE TenderId = @id', { id });
    if (!tenders || tenders.length === 0 || !tenders[0].BookletFilePath) {
      return res.status(404).json({ error: 'ملف كراسة الشروط غير متوفر لهذه العملية' });
    }
    const t = tenders[0];
    const fullPath = resolveSafeUploadPath(t.BookletFilePath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'الملف غير موجود على الخادم' });
    }
    res.download(fullPath, t.BookletFileName || path.basename(fullPath));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 5. STEP 3: ENVELOPE OPENING & COMPARATIVE BID EVALUATION
// ============================================================================

app.get('/api/tenders/:tenderId/submissions', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.params;
    const submissions = await query(`
      SELECT S.*, V.CompanyName, V.VendorType, V.TaxCardNo, V.CommercialRegisterNo, V.IsRegistered, V.HasPreviousWorks, V.IsBlacklisted, V.BlacklistReason
      FROM BidSubmissions S
      JOIN Vendors V ON S.VendorId = V.VendorId
      WHERE S.TenderId = @tenderId AND S.IsDeleted = 0
      ORDER BY S.SubmissionId ASC
    `, { tenderId });

    const tenderItems = await query('SELECT * FROM TenderItems WHERE TenderId = @tenderId ORDER BY ItemNumber ASC', { tenderId });

    for (let sub of submissions) {
      let itms = await query('SELECT * FROM BidItems WHERE SubmissionId = @submissionId', { submissionId: sub.SubmissionId });
      // Auto-populate BidItems from TenderItems if submission has none yet
      if ((!itms || itms.length === 0) && tenderItems && tenderItems.length > 0) {
        for (const ti of tenderItems) {
          await query(`
            INSERT INTO BidItems (
              SubmissionId, TenderItemId, ItemName, UnitType, Quantity,
              UnitPrice, TotalPrice, QuotedUnitPrice, TotalItemPrice,
              TechnicalEvaluation, TechnicalStatus, Notes
            ) VALUES (
              @submissionId, @tenderItemId, @itemName, @unitType, @qty,
              0, 0, 0, 0,
              N'تحت التقييم', N'تحت التقييم', @notes
            )
          `, {
            submissionId: sub.SubmissionId,
            tenderItemId: ti.ItemId,
            itemName: ti.ItemDescription,
            unitType: ti.Unit || 'عدد',
            qty: parseFloat(ti.EstimatedQuantity) || 1,
            notes: null
          });
        }
        itms = await query('SELECT * FROM BidItems WHERE SubmissionId = @submissionId', { submissionId: sub.SubmissionId });
      }
      sub.items = (itms || []).map(bi => {
        let critScores = [];
        if (bi.CriteriaScores) {
          try {
            critScores = typeof bi.CriteriaScores === 'string' ? JSON.parse(bi.CriteriaScores) : bi.CriteriaScores;
          } catch (e) {
            critScores = [];
          }
        }
        return {
          ...bi,
          criteriaScores: Array.isArray(critScores) ? critScores : []
        };
      });
    }

    res.json(submissions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Advance/Update Opening Session Type (فني / مالي / مكتمل)
app.put('/api/tenders/:tenderId/opening-session', authenticateToken, requireRoles('Admin', 'CommitteeMember', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const { sessionType } = req.body;
    await query('UPDATE Tenders SET OpeningSessionType = @s WHERE TenderId = @id', { s: sessionType || 'فني', id: tenderId });
    res.json({ success: true, sessionType });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Submissions with System Validation against Blacklisted Vendors & Auto Price Calculation
app.post('/api/submissions', authenticateToken, requireRoles('Admin', 'CommitteeMember'), async (req, res) => {
  try {
    const {
      tenderId, vendorId, initialInsuranceAmount, guaranteePaymentMethod, initialInsuranceStatus,
      receiptNumber, receiptDate, checkNumber, bankName, checkDate, guaranteeLetterNo, 
      guaranteeLetterIssueDate, guaranteeLetterExpiryDate, deductionNoteNo, deductionNoteDate, deductionEntity,
      hasCommercialRegister, commercialRegisterNo, commercialRegisterValidUntil,
      hasTaxCard, taxCardNo, taxCardValidUntil, hasFederationCert, federationGrade,
      hasEInvoiceModel, hasAdvancePaymentCert, hasPreviousWorks, hasVATCert, hasCatalog,
      hasCert14S, hasCert4S, hasApprovalCert, sampleSubmitted, sampleNumber, sampleDeliveryDate, sampleNotes,
      envelopeStage, financialEnvelopeOpened, technicalStatus, technicalScore, technicalNotes, financialNotes,
      items
    } = req.body;

    // SYSTEM VALIDATION: Blacklist Enforcement
    const vendorData = await query('SELECT * FROM Vendors WHERE VendorId = @vendorId', { vendorId });
    if (!vendorData || vendorData.length === 0) {
      return res.status(404).json({ error: 'المورد أو الشركة غير موجودة بالنظام' });
    }

    if (vendorData[0].IsBlacklisted) {
      await logAudit(req, 'محاولة تسجيل عطاء محظور', 'فض المظاريف', vendorId, `تم منع محاولة تسجيل عطاء للشركة المشطوبة: ${vendorData[0].CompanyName}`);
      return res.status(400).json({
        error: `لا يمكن تسجيل العطاء لأن الشركة (${vendorData[0].CompanyName}) مدرجة بالقائمة السوداء وسجل الشطب. السبب: ${vendorData[0].BlacklistReason || 'قرار سلطة مختصة'}`
      });
    }

    // Prevent duplicate bid submission from the same vendor on the same tender
    const dupSub = await query(
      'SELECT SubmissionId FROM BidSubmissions WHERE TenderId = @tenderId AND VendorId = @vendorId AND IsDeleted = 0',
      { tenderId: parseInt(tenderId, 10), vendorId: parseInt(vendorId, 10) }
    );
    if (dupSub && dupSub.length > 0) {
      return res.status(409).json({
        error: `الشركة (${vendorData[0].CompanyName}) لديها عطاء مسجل بالفعل في هذه العملية — لا يمكن تسجيل عطاء مكرر.`
      });
    }

    if (initialInsuranceAmount !== undefined && initialInsuranceAmount !== null && initialInsuranceAmount !== '' && Number(initialInsuranceAmount) < 0) {
      return res.status(400).json({ error: 'مبلغ التأمين الابتدائي لا يمكن أن يكون بالسالب' });
    }

    const existing = await query('SELECT COUNT(*) as count FROM BidSubmissions WHERE TenderId = @tenderId', { tenderId });
    const count = (existing && existing[0] && existing[0].count ? existing[0].count : 0) + 1;
    const bidFractionSerial = `${count}/${count}`;

    // Item pricing calculation: Quoted_Unit_Price * Estimated_Quantity
    let financialTotal = 0;
    if (items && Array.isArray(items)) {
      financialTotal = items.reduce((sum, item) => sum + (parseFloat(item.quantity || 0) * parseFloat(item.unitPrice || 0)), 0);
    }

    const result = await query(`
      INSERT INTO BidSubmissions (
        TenderId, VendorId, BidFractionSerial, InitialInsuranceAmount, GuaranteePaymentMethod, InitialInsuranceStatus,
        ReceiptNumber, ReceiptDate, CheckNumber, BankName, CheckDate, GuaranteeLetterNo, GuaranteeLetterIssueDate, GuaranteeLetterExpiryDate,
        DeductionNoteNo, DeductionNoteDate, DeductionEntity, HasCommercialRegister, CommercialRegisterNo,
        CommercialRegisterValidUntil, HasTaxCard, TaxCardNo, TaxCardValidUntil, HasFederationCert, FederationGrade,
        HasEInvoiceModel, HasAdvancePaymentCert, HasPreviousWorks, HasVATCert, HasCatalog, HasCert14S, HasCert4S,
        HasApprovalCert, SampleSubmitted, SampleNumber, SampleDeliveryDate, SampleNotes, TechnicalStatus, TechnicalScore,
        EnvelopeStage, FinancialEnvelopeOpened, TechnicalNotes, FinancialNotes, FinancialTotalAmount, IsDeleted
      ) VALUES (
        @tenderId, @vendorId, @bidFractionSerial, @initialInsuranceAmount, @guaranteePaymentMethod, @initialInsuranceStatus,
        @receiptNumber, @receiptDate, @checkNumber, @bankName, @checkDate, @guaranteeLetterNo, @guaranteeLetterIssueDate, @guaranteeLetterExpiryDate,
        @deductionNoteNo, @deductionNoteDate, @deductionEntity, @hasCommercialRegister, @commercialRegisterNo,
        @commercialRegisterValidUntil, @hasTaxCard, @taxCardNo, @taxCardValidUntil, @hasFederationCert, @federationGrade,
        @hasEInvoiceModel, @hasAdvancePaymentCert, @hasPreviousWorks, @hasVATCert, @hasCatalog, @hasCert14S, @hasCert4S,
        @hasApprovalCert, @sampleSubmitted, @sampleNumber, @sampleDeliveryDate, @sampleNotes, @technicalStatus, @technicalScore,
        @envelopeStage, @financialEnvelopeOpened, @technicalNotes, @financialNotes, @financialTotal, 0
      )
    `, {
      tenderId, vendorId, bidFractionSerial,
      initialInsuranceAmount: initialInsuranceAmount || 0,
      guaranteePaymentMethod: guaranteePaymentMethod || 'نقداً',
      initialInsuranceStatus: initialInsuranceStatus || 'ساري',
      receiptNumber: receiptNumber || null, receiptDate: receiptDate || null,
      checkNumber: checkNumber || null, bankName: bankName || null, checkDate: checkDate || null,
      guaranteeLetterNo: guaranteeLetterNo || null, guaranteeLetterIssueDate: guaranteeLetterIssueDate || null, guaranteeLetterExpiryDate: guaranteeLetterExpiryDate || null,
      deductionNoteNo: deductionNoteNo || null, deductionNoteDate: deductionNoteDate || null, deductionEntity: deductionEntity || null,
      hasCommercialRegister: hasCommercialRegister ? 1 : 0, commercialRegisterNo: commercialRegisterNo || null, commercialRegisterValidUntil: commercialRegisterValidUntil || null,
      hasTaxCard: hasTaxCard ? 1 : 0, taxCardNo: taxCardNo || null, taxCardValidUntil: taxCardValidUntil || null,
      hasFederationCert: hasFederationCert ? 1 : 0, federationGrade: federationGrade || null,
      hasEInvoiceModel: hasEInvoiceModel ? 1 : 0, hasAdvancePaymentCert: hasAdvancePaymentCert ? 1 : 0,
      hasPreviousWorks: hasPreviousWorks ? 1 : 0, hasVATCert: hasVATCert ? 1 : 0, hasCatalog: hasCatalog ? 1 : 0,
      hasCert14S: hasCert14S ? 1 : 0, hasCert4S: hasCert4S ? 1 : 0, hasApprovalCert: hasApprovalCert ? 1 : 0,
      sampleSubmitted: sampleSubmitted ? 1 : 0, sampleNumber: sampleNumber || null, sampleDeliveryDate: sampleDeliveryDate || null, sampleNotes: sampleNotes || null,
      technicalStatus: technicalStatus || 'تحت التقييم',
      technicalScore: parseFloat(technicalScore) || 0,
      envelopeStage: envelopeStage || 'فني',
      financialEnvelopeOpened: financialEnvelopeOpened ? 1 : 0,
      technicalNotes: technicalNotes || null,
      financialNotes: financialNotes || null,
      financialTotal
    });

    const submissionId = result.lastID || count;

    if (items && Array.isArray(items)) {
      for (let item of items) {
        const qty = parseFloat(item.quantity || 0);
        const price = parseFloat(item.unitPrice || 0);
        const critScores = item.criteriaScores ? (typeof item.criteriaScores === 'string' ? item.criteriaScores : JSON.stringify(item.criteriaScores)) : null;
        await query(`
          INSERT INTO BidItems (
            SubmissionId, TenderItemId, ItemName, UnitType, Quantity, UnitPrice, TotalPrice, 
            TechnicalEvaluation, TechnicalStatus, ItemScore, CriteriaScores, FinancialDiscountPercent, FinancialNotes, Notes
          )
          VALUES (
            @submissionId, @tenderItemId, @itemName, @unitType, @quantity, @unitPrice, @totalPrice, 
            @technicalEvaluation, @technicalStatus, @itemScore, @criteriaScores, @financialDiscountPercent, @financialNotes, @notes
          )
        `, {
          submissionId,
          tenderItemId: item.tenderItemId || null,
          itemName: item.itemName,
          unitType: item.unitType || 'عدد',
          quantity: qty,
          unitPrice: price,
          totalPrice: qty * price,
          technicalEvaluation: item.technicalEvaluation || item.technicalStatus || 'مقبول أساسي',
          technicalStatus: item.technicalStatus || 'مطابق',
          itemScore: parseFloat(item.itemScore) || 0,
          criteriaScores: critScores,
          financialDiscountPercent: parseFloat(item.financialDiscountPercent) || 0,
          financialNotes: item.financialNotes || null,
          notes: item.notes || null
        });
      }
    }

    await logAudit(req, 'تفريغ عطاء جديد', 'فض المظاريف', submissionId, `تم تفريغ عطاء ${vendorData[0].CompanyName} بالكسر ${bidFractionSerial} وإجمالي ${financialTotal} ج.م`);

    res.json({ message: 'تم إدخال وتفريغ العطاء بنجاح', submissionId, bidFractionSerial, financialTotal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Update Existing Bid Submission (تحديث تفاصيل العطاء أو فض المظروف المالي)
app.put('/api/submissions/:id', authenticateToken, requireRoles('Admin', 'CommitteeMember'), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      initialInsuranceAmount, guaranteePaymentMethod, initialInsuranceStatus,
      receiptNumber, receiptDate, checkNumber, bankName, checkDate, guaranteeLetterNo, 
      guaranteeLetterIssueDate, guaranteeLetterExpiryDate, deductionNoteNo, deductionNoteDate, deductionEntity,
      hasCommercialRegister, hasTaxCard, hasFederationCert, hasEInvoiceModel, hasVATCert, sampleSubmitted,
      envelopeStage, financialEnvelopeOpened, technicalStatus, technicalScore, technicalNotes, financialNotes,
      items
    } = req.body;

    let financialTotal = 0;
    if (items && Array.isArray(items)) {
      financialTotal = items.reduce((sum, item) => sum + (parseFloat(item.quantity || 0) * parseFloat(item.unitPrice || 0)), 0);
    }

    await query(`
      UPDATE BidSubmissions SET
        InitialInsuranceAmount = @initialInsuranceAmount,
        GuaranteePaymentMethod = @guaranteePaymentMethod,
        InitialInsuranceStatus = @initialInsuranceStatus,
        ReceiptNumber = @receiptNumber,
        ReceiptDate = @receiptDate,
        CheckNumber = @checkNumber,
        BankName = @bankName,
        CheckDate = @checkDate,
        GuaranteeLetterNo = @guaranteeLetterNo,
        GuaranteeLetterIssueDate = @guaranteeLetterIssueDate,
        GuaranteeLetterExpiryDate = @guaranteeLetterExpiryDate,
        DeductionNoteNo = @deductionNoteNo,
        DeductionNoteDate = @deductionNoteDate,
        DeductionEntity = @deductionEntity,
        HasCommercialRegister = @hasCommercialRegister,
        HasTaxCard = @hasTaxCard,
        HasFederationCert = @hasFederationCert,
        HasEInvoiceModel = @hasEInvoiceModel,
        HasVATCert = @hasVATCert,
        SampleSubmitted = @sampleSubmitted,
        TechnicalStatus = @technicalStatus,
        TechnicalScore = @technicalScore,
        EnvelopeStage = @envelopeStage,
        FinancialEnvelopeOpened = @financialEnvelopeOpened,
        TechnicalNotes = @technicalNotes,
        FinancialNotes = @financialNotes,
        FinancialTotalAmount = @financialTotal
      WHERE SubmissionId = @id
    `, {
      id,
      initialInsuranceAmount: initialInsuranceAmount || 0,
      guaranteePaymentMethod: guaranteePaymentMethod || 'نقداً',
      initialInsuranceStatus: initialInsuranceStatus || 'ساري',
      receiptNumber: receiptNumber || null, receiptDate: receiptDate || null,
      checkNumber: checkNumber || null, bankName: bankName || null, checkDate: checkDate || null,
      guaranteeLetterNo: guaranteeLetterNo || null, guaranteeLetterIssueDate: guaranteeLetterIssueDate || null, guaranteeLetterExpiryDate: guaranteeLetterExpiryDate || null,
      deductionNoteNo: deductionNoteNo || null, deductionNoteDate: deductionNoteDate || null, deductionEntity: deductionEntity || null,
      hasCommercialRegister: hasCommercialRegister ? 1 : 0,
      hasTaxCard: hasTaxCard ? 1 : 0,
      hasFederationCert: hasFederationCert ? 1 : 0,
      hasEInvoiceModel: hasEInvoiceModel ? 1 : 0,
      hasVATCert: hasVATCert ? 1 : 0,
      sampleSubmitted: sampleSubmitted ? 1 : 0,
      technicalStatus: technicalStatus || 'تحت التقييم',
      technicalScore: parseFloat(technicalScore) || 0,
      envelopeStage: envelopeStage || 'فني',
      financialEnvelopeOpened: financialEnvelopeOpened ? 1 : 0,
      technicalNotes: technicalNotes || null,
      financialNotes: financialNotes || null,
      financialTotal
    });

    // Update or insert items
    if (items && Array.isArray(items)) {
      await query('DELETE FROM BidItems WHERE SubmissionId = @id', { id });
      for (let item of items) {
        const qty = parseFloat(item.quantity || 0);
        const price = parseFloat(item.unitPrice || 0);
        const critScores = item.criteriaScores ? (typeof item.criteriaScores === 'string' ? item.criteriaScores : JSON.stringify(item.criteriaScores)) : null;
        await query(`
          INSERT INTO BidItems (
            SubmissionId, TenderItemId, ItemName, UnitType, Quantity, UnitPrice, TotalPrice, 
            TechnicalEvaluation, TechnicalStatus, ItemScore, CriteriaScores, FinancialDiscountPercent, FinancialNotes, Notes
          )
          VALUES (
            @submissionId, @tenderItemId, @itemName, @unitType, @quantity, @unitPrice, @totalPrice, 
            @technicalEvaluation, @technicalStatus, @itemScore, @criteriaScores, @financialDiscountPercent, @financialNotes, @notes
          )
        `, {
          submissionId: id,
          tenderItemId: item.tenderItemId || null,
          itemName: item.itemName,
          unitType: item.unitType || 'عدد',
          quantity: qty,
          unitPrice: price,
          totalPrice: qty * price,
          technicalEvaluation: item.technicalEvaluation || item.technicalStatus || 'مقبول أساسي',
          technicalStatus: item.technicalStatus || 'مطابق',
          itemScore: parseFloat(item.itemScore) || 0,
          criteriaScores: critScores,
          financialDiscountPercent: parseFloat(item.financialDiscountPercent) || 0,
          financialNotes: item.financialNotes || null,
          notes: item.notes || null
        });
      }
    }

    await logAudit(req, 'تحديث بيانات العطاء', 'فض المظاريف', id, `تم تحديث تفريغ العطاء رقم ${id} وإجمالي مالي ${financialTotal} ج.م`);
    res.json({ success: true, message: 'تم تحديث بيانات العطاء بنجاح', financialTotal });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auto-Sorting Logic: كشف التفريغ المقارن وجدول مقارنة الأسعار للعطاءات المقبولة فنياً
app.get('/api/tenders/:tenderId/comparative-analysis', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.params;
    const submissions = await query(`
      SELECT S.*, V.CompanyName, V.VendorType, V.TaxCardNo, V.CommercialRegisterNo, V.ConstructionGrade
      FROM BidSubmissions S
      JOIN Vendors V ON S.VendorId = V.VendorId
      WHERE S.TenderId = @tenderId AND S.IsDeleted = 0
    `, { tenderId });

    // Separate Technically Accepted vs Rejected
    const acceptedBids = submissions
      .filter(s => s.TechnicalStatus === 'مقبول')
      .sort((a, b) => parseFloat(a.FinancialTotalAmount || 0) - parseFloat(b.FinancialTotalAmount || 0));

    // Assign ASC Financial Rank
    acceptedBids.forEach((bid, idx) => {
      bid.FinancialRank = idx + 1;
      bid.IsLowestPrice = idx === 0;
      bid.FinancialTotalTafqeet = tafqeetCurrency(bid.FinancialTotalAmount);
    });

    const rejectedBids = submissions.filter(s => s.TechnicalStatus === 'مرفوض');
    const underReviewBids = submissions.filter(s => s.TechnicalStatus === 'تحت التقييم');

    res.json({
      tenderId,
      totalBids: submissions.length,
      acceptedCount: acceptedBids.length,
      rejectedCount: rejectedBids.length,
      comparativeRanking: acceptedBids,
      rejectedBids,
      underReviewBids,
      lowestBidder: acceptedBids.length > 0 ? acceptedBids[0] : null
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Evaluate Bids (Comprehensive: Supplies, Contracts, Point System, Practices, Split Awarding, Recommendation)
app.post('/api/tenders/:tenderId/evaluate', authenticateToken, requireRoles('Admin', 'CommitteeMember'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const {
      evaluations,
      committeeRecommendation,
      winnerSubmissionId,
      evaluationPhase,
      customRejectionReasons,
      technicalCommitteeChair,
      technicalCommitteeMembers,
      practiceApplied,
      practiceDate,
      itemAwards,
      finalize
    } = req.body;

    if (evaluations && Array.isArray(evaluations)) {
      for (let ev of evaluations) {
        await query(`
          UPDATE BidSubmissions
          SET TechnicalStatus = @technicalStatus,
              TechnicalScore = @technicalScore,
              RawTechnicalScore = @rawTechnicalScore,
              TechnicalScoreResult = @technicalScoreResult,
              FinancialToTechnicalRatio = @financialToTechnicalRatio,
              CountryOfOrigin = @countryOfOrigin,
              PracticeTotalAmount = @practiceTotalAmount,
              AcceptedItemsCount = @acceptedItemsCount,
              TotalItemsCount = @totalItemsCount,
              TechnicalAcceptancePercent = @technicalAcceptancePercent,
              RejectionReason = @rejectionReason,
              TechnicalNotes = @technicalNotes,
              FinancialNotes = @financialNotes,
              FinancialRank = @financialRank,
              FinalRank = @finalRank
          WHERE SubmissionId = @submissionId
        `, {
          submissionId: ev.submissionId,
          technicalStatus: ev.technicalStatus || 'تحت التقييم',
          technicalScore: ev.technicalScore !== undefined && ev.technicalScore !== null && ev.technicalScore !== '' ? parseFloat(ev.technicalScore) : null,
          rawTechnicalScore: ev.rawTechnicalScore !== undefined && ev.rawTechnicalScore !== null && ev.rawTechnicalScore !== '' ? parseFloat(ev.rawTechnicalScore) : null,
          technicalScoreResult: ev.technicalScoreResult !== undefined && ev.technicalScoreResult !== null && ev.technicalScoreResult !== '' ? parseFloat(ev.technicalScoreResult) : null,
          financialToTechnicalRatio: ev.financialToTechnicalRatio !== undefined && ev.financialToTechnicalRatio !== null && ev.financialToTechnicalRatio !== '' ? parseFloat(ev.financialToTechnicalRatio) : null,
          countryOfOrigin: ev.countryOfOrigin || null,
          practiceTotalAmount: ev.practiceTotalAmount !== undefined && ev.practiceTotalAmount !== null && ev.practiceTotalAmount !== '' ? parseFloat(ev.practiceTotalAmount) : null,
          acceptedItemsCount: ev.acceptedItemsCount !== undefined ? parseInt(ev.acceptedItemsCount, 10) : null,
          totalItemsCount: ev.totalItemsCount !== undefined ? parseInt(ev.totalItemsCount, 10) : null,
          technicalAcceptancePercent: ev.technicalAcceptancePercent !== undefined && ev.technicalAcceptancePercent !== null ? parseFloat(ev.technicalAcceptancePercent) : null,
          rejectionReason: ev.rejectionReason || null,
          technicalNotes: ev.technicalNotes || null,
          financialNotes: ev.financialNotes || null,
          financialRank: ev.financialRank !== undefined && ev.financialRank !== null ? parseInt(ev.financialRank, 10) : null,
          finalRank: ev.finalRank !== undefined && ev.finalRank !== null ? parseInt(ev.finalRank, 10) : null
        });

        // Update item evaluations if sent
        if (ev.items && Array.isArray(ev.items)) {
          for (let itm of ev.items) {
            const bidItemId = itm.BidItemId || itm.bidItemId;
            if (!bidItemId) continue;
            const critScores = itm.criteriaScores ? (typeof itm.criteriaScores === 'string' ? itm.criteriaScores : JSON.stringify(itm.criteriaScores)) : null;
            const practiceUnit = itm.PracticeUnitPrice !== undefined && itm.PracticeUnitPrice !== null && itm.PracticeUnitPrice !== '' ? parseFloat(itm.PracticeUnitPrice) : null;
            const qty = parseFloat(itm.Quantity || 0);
            const practiceTotal = practiceUnit !== null ? Math.round(practiceUnit * qty * 100) / 100 : null;
            await query(`
              UPDATE BidItems
              SET TechnicalStatus = @techStatus,
                  TechnicalEvaluation = @techEval,
                  ItemScore = @itemScore,
                  CriteriaScores = @criteriaScores,
                  CountryOfOrigin = @countryOfOrigin,
                  RejectionReason = @rejectionReason,
                  PracticeUnitPrice = @practiceUnitPrice,
                  PracticeTotalPrice = @practiceTotalPrice,
                  IsCancelled = @isCancelled,
                  IsAwarded = @isAwarded,
                  Notes = @notes
              WHERE BidItemId = @bidItemId
            `, {
              bidItemId,
              techStatus: itm.technicalStatus || itm.TechnicalStatus || 'تحت التقييم',
              techEval: itm.TechnicalEvaluation || itm.technicalEvaluation || itm.TechnicalStatus || itm.technicalStatus || 'تحت التقييم',
              itemScore: parseFloat(itm.itemScore ?? itm.ItemScore) || 0,
              criteriaScores: critScores,
              countryOfOrigin: itm.CountryOfOrigin || itm.countryOfOrigin || null,
              rejectionReason: itm.RejectionReason || itm.rejectionReason || null,
              practiceUnitPrice: practiceUnit,
              practiceTotalPrice: practiceTotal,
              isCancelled: itm.IsCancelled ? 1 : 0,
              isAwarded: itm.IsAwarded ? 1 : 0,
              notes: itm.notes || itm.Notes || null
            });
          }
        }
      }
    }

    // Update split-awarding item winners in TenderItems if provided
    if (itemAwards && Array.isArray(itemAwards)) {
      for (let ia of itemAwards) {
        if (!ia.itemId) continue;
        await query(`
          UPDATE TenderItems
          SET AwardedSubmissionId = @subId,
              AwardedUnitPrice = @unitPrice,
              AwardedTotalPrice = @totalPrice
          WHERE ItemId = @itemId AND TenderId = @tenderId
        `, {
          itemId: ia.itemId,
          tenderId,
          subId: ia.submissionId || null,
          unitPrice: ia.unitPrice !== undefined && ia.unitPrice !== null ? parseFloat(ia.unitPrice) : null,
          totalPrice: ia.totalPrice !== undefined && ia.totalPrice !== null ? parseFloat(ia.totalPrice) : null
        });
      }
    }

    const phaseToSave = finalize ? 'مبتوت' : (evaluationPhase || 'البت الفني');
    const customReasonsJson = customRejectionReasons
      ? (typeof customRejectionReasons === 'string' ? customRejectionReasons : JSON.stringify(customRejectionReasons))
      : null;

    await query(`
      UPDATE Tenders
      SET Status = @status,
          EvaluationPhase = @phase,
          CommitteeRecommendation = @rec,
          WinnerSubmissionId = @winnerId,
          CustomRejectionReasons = COALESCE(@customReasons, CustomRejectionReasons),
          TechnicalCommitteeChair = COALESCE(@chair, TechnicalCommitteeChair),
          TechnicalCommitteeMembers = COALESCE(@members, TechnicalCommitteeMembers),
          PracticeApplied = @practiceApplied,
          PracticeDate = @practiceDate
      WHERE TenderId = @tenderId
    `, {
      tenderId,
      status: finalize ? 'مبتوت' : (evaluationPhase === 'البت المالي' ? 'تحت البت المالي' : 'تحت البت الفني'),
      phase: phaseToSave,
      rec: committeeRecommendation !== undefined ? committeeRecommendation : null,
      winnerId: winnerSubmissionId || null,
      customReasons: customReasonsJson,
      chair: technicalCommitteeChair || null,
      members: technicalCommitteeMembers || null,
      practiceApplied: practiceApplied ? 1 : 0,
      practiceDate: practiceDate || null
    });

    await logAudit(req, finalize ? 'اعتماد محضر البت' : 'حفظ بيانات البت', 'شاشة البت', tenderId, `تم ${finalize ? 'اعتماد' : 'حفظ'} تقييم البت الفني والمالي للعملية رقم ${tenderId}`);

    res.json({ message: finalize ? 'تم اعتماد محضر البت والتوصية بنجاح' : 'تم حفظ بيانات التقييم بنجاح', winnerSubmissionId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save custom rejection/acceptance reasons immediately
app.put('/api/tenders/:tenderId/custom-reasons', authenticateToken, requireRoles('Admin', 'CommitteeMember', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const { reasons } = req.body;
    const list = Array.isArray(reasons) ? reasons.filter(Boolean) : [];
    await query('UPDATE Tenders SET CustomRejectionReasons = @reasons WHERE TenderId = @tenderId', {
      reasons: JSON.stringify(list),
      tenderId
    });
    res.json({ success: true, reasons: list });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Save Estimated Cost Table (المقايسة التثمينية) for a tender
app.put('/api/tenders/:tenderId/estimated-items', authenticateToken, requireRoles('Admin', 'CommitteeMember', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const { items } = req.body;
    let totalEstimated = 0;

    if (items && Array.isArray(items)) {
      for (const item of items) {
        const unitPrice = parseFloat(item.estimatedUnitPrice ?? item.EstimatedUnitPrice) || 0;
        const qty = parseFloat(item.estimatedQuantity ?? item.EstimatedQuantity) || 0;
        if (!item.IsCancelled) {
          totalEstimated += unitPrice * qty;
        }
        await query(`
          UPDATE TenderItems
          SET EstimatedUnitPrice = @unitPrice
          WHERE ItemId = @itemId AND TenderId = @tenderId
        `, {
          unitPrice,
          itemId: item.itemId || item.ItemId,
          tenderId
        });
      }
    }

    totalEstimated = Math.round(totalEstimated * 100) / 100;
    await query('UPDATE Tenders SET EstimatedValue = @total WHERE TenderId = @tenderId', {
      total: totalEstimated,
      tenderId
    });

    await logAudit(req, 'تحديث المقايسة التثمينية', 'شاشة البت', tenderId, `تم تحديث أسعار المقايسة التثمينية بإجمالي ${totalEstimated}`);
    res.json({ success: true, totalEstimated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Cancel whole contract tender OR selected supply items and return to NeedsRequests (مطلب البداية مرة أخرى)
app.post('/api/tenders/:tenderId/cancel-return', authenticateToken, requireRoles('Admin', 'CommitteeMember', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const { mode, itemIds, reason } = req.body; // mode: 'whole' (تعاقدات) | 'items' (توريدات)
    const cancelReason = reason || 'إلغاء وإعادة للاحتياج من شاشة البت';

    const tRows = await query('SELECT * FROM Tenders WHERE TenderId = @tenderId', { tenderId });
    if (!tRows || tRows.length === 0) {
      return res.status(404).json({ error: 'العملية غير موجودة' });
    }
    const tender = tRows[0];

    if (mode === 'whole') {
      await query(`
        UPDATE Tenders
        SET Status = N'ملغاة - معادة للاحتياج',
            EvaluationPhase = N'ملغاة',
            CancellationReason = @reason,
            CancelledAt = GETDATE()
        WHERE TenderId = @tenderId
      `, { tenderId, reason: cancelReason });

      if (tender.RequestId) {
        await query(`
          UPDATE NeedsRequests
          SET Status = N'معلق',
              WorkflowStatus = N'طلب جديد',
              IsReturnedFromEvaluation = 1,
              ReturnedFromTenderId = @tenderId,
              ReturnedReason = @reason
          WHERE RequestId = @reqId
        `, { reqId: tender.RequestId, tenderId, reason: cancelReason });
      }

      await logAudit(req, 'إلغاء عملية وإعادتها للاحتياج', 'شاشة البت', tenderId, `تم إلغاء العملية (${tender.TenderNumber}) وإعادتها لشاشة طلب الاحتياج كمطلب بداية. السبب: ${cancelReason}`);
      return res.json({ success: true, mode: 'whole', message: 'تم إلغاء العملية وإعادتها إلى شاشة طلب الاحتياج كمطلب البداية مرة أخرى.' });
    }

    if (mode === 'items' && Array.isArray(itemIds) && itemIds.length > 0) {
      const cancelledItems = [];
      for (const id of itemIds) {
        const itRows = await query('SELECT * FROM TenderItems WHERE ItemId = @id AND TenderId = @tenderId', { id, tenderId });
        if (itRows.length > 0) {
          const it = itRows[0];
          await query('UPDATE TenderItems SET IsCancelled = 1, CancelReason = @reason WHERE ItemId = @id AND TenderId = @tenderId', { id, tenderId, reason: cancelReason });
          cancelledItems.push({
            itemName: it.ItemDescription,
            description: it.ItemDescription,
            unit: it.Unit,
            quantity: it.EstimatedQuantity,
            unitPrice: it.EstimatedUnitPrice || 0,
            notes: `بند معاد من عملية ${tender.TenderNumber} - ${cancelReason}`
          });
        }
      }

      if (cancelledItems.length > 0) {
        const estSum = cancelledItems.reduce((s, x) => s + (parseFloat(x.unitPrice || 0) * parseFloat(x.quantity || 1)), 0);
        const insRes = await query(`
          INSERT INTO NeedsRequests (
            OperationName, OperationType, EstimatedValue, RequestingDepartment, FiscalYear,
            ReservationType, SubmittalType, Status, WorkflowStatus, IsDeleted,
            OperationItems, IsReturnedFromEvaluation, ReturnedFromTenderId, ReturnedReason, TechnicalEvaluationMethod
          ) VALUES (
            @opName, N'توريدات', @estVal, @dept, @fy,
            @resType, @subType, N'معلق', N'طلب جديد', 0,
            @opItems, 1, @tenderId, @reason, N'مطابق أو غير مطابق'
          )
        `, {
          opName: `بنود معادة من عملية (${tender.TenderNumber}) - ${tender.TenderName || ''}`,
          estVal: estSum,
          dept: tender.RequestingDepartment || 'الإدارة الطالبة',
          fy: tender.FiscalYear || getCurrentFiscalYear(),
          resType: tender.ReservationType || 'موازنة الشركة',
          subType: tender.SubmittalType || 'مظروفيين',
          opItems: JSON.stringify(cancelledItems),
          tenderId,
          reason: cancelReason
        });

        await logAudit(req, 'إلغاء بنود وإعادتها للاحتياج', 'شاشة البت', tenderId, `تم إلغاء (${cancelledItems.length}) بنود من العملية (${tender.TenderNumber}) وإعادتها إلى طلب الاحتياج رقم ${insRes.lastID}`);
        return res.json({
          success: true,
          mode: 'items',
          returnedCount: cancelledItems.length,
          newRequestId: insRes.lastID,
          message: `تم إلغاء (${cancelledItems.length}) بنود وإعادتها إلى شاشة طلب الاحتياج كمطلب البداية مرة أخرى.`
        });
      }
    }

    res.status(400).json({ error: 'بيانات الإلغاء غير مكتملة' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PDF Report 1: Operations count in Technical vs Financial Evaluation
app.get('/api/reports/evaluation-summary', authenticateToken, async (req, res) => {
  try {
    const rows = await query(`
      SELECT T.TenderId, T.TenderNumber, ISNULL(T.TenderName, N.OperationName) AS OperationName,
             ISNULL(T.OperationType, N.OperationType) AS OperationType,
             T.Status, T.EvaluationPhase, T.FiscalYear, T.EnvelopeOpeningDate,
             (SELECT COUNT(*) FROM BidSubmissions BS WHERE BS.TenderId = T.TenderId AND BS.IsDeleted = 0) AS SubmissionsCount,
             (SELECT COUNT(*) FROM BidSubmissions BS WHERE BS.TenderId = T.TenderId AND BS.IsDeleted = 0 AND BS.TechnicalStatus LIKE N'مقبول%') AS AcceptedCount,
             (SELECT COUNT(*) FROM BidSubmissions BS WHERE BS.TenderId = T.TenderId AND BS.IsDeleted = 0 AND BS.TechnicalStatus = N'تحت التقييم') AS UnderTechCount
      FROM Tenders T
      LEFT JOIN NeedsRequests N ON T.RequestId = N.RequestId
      WHERE T.IsDeleted = 0
      ORDER BY T.TenderId DESC
    `);

    const summary = rows.map(r => {
      const isCancelled = (r.Status || '').includes('ملغاة');
      const isAwarded = ['مبتوت', 'مسند', 'مكتمل التوريد والتسليم'].includes(r.Status);
      const underTech = !isCancelled && !isAwarded && (r.EvaluationPhase === 'البت الفني' || r.UnderTechCount > 0 || !r.EvaluationPhase);
      const underFin = !isCancelled && !isAwarded && !underTech && r.EvaluationPhase === 'البت المالي';
      return {
        ...r,
        isUnderTechnical: underTech,
        isUnderFinancial: underFin
      };
    });

    res.json({
      rows: summary,
      totals: {
        underTechnical: summary.filter(x => x.isUnderTechnical).length,
        underFinancial: summary.filter(x => x.isUnderFinancial).length,
        total: summary.length
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 6. STEP 4: AWARDING, ORDERS, 5% FINAL GUARANTEE & 10 DAYS DEADLINE
// ============================================================================

app.post('/api/awardings/calculate-deductions', async (req, res) => {
  const { awardedAmount, isSupply, numOfPages, awardDate } = req.body;
  const result = calculateAwardDeductions(awardedAmount, isSupply, numOfPages, awardDate || new Date());
  res.json(result);
});

app.post('/api/awardings', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const {
      tenderId, winnerSubmissionId, awardedAmount, authorityApprovalDate,
      reservationConfirmDate, budgetSource, finalGuaranteePaymentMethod, numOfPages, awardDate,
      finalGuaranteePaymentDate, finalGuaranteeReceiptNo, finalGuaranteeCheckNo,
      finalGuaranteeBankName, finalGuaranteeLetterNo, finalGuaranteeLetterIssueDate,
      finalGuaranteeLetterExpiryDate, finalGuaranteeLetterDuration, deductionNoteSource,
      instaPayRef, initialToFinalDiff
    } = req.body;

    const tenderObj = await query(`
      SELECT T.*,
             ISNULL(T.OperationType, N.OperationType) AS ResolvedOperationType,
             ISNULL(T.FiscalYear, N.FiscalYear) AS ResolvedFiscalYear,
             ISNULL(T.TenderName, N.OperationName) AS ResolvedOperationName
      FROM Tenders T
      LEFT JOIN NeedsRequests N ON T.RequestId = N.RequestId
      WHERE T.TenderId = @tenderId
    `, { tenderId: parseInt(tenderId, 10) });

    if (!tenderObj || tenderObj.length === 0) {
      return res.status(404).json({ error: 'العملية غير موجودة' });
    }

    // Prevent issuing a duplicate awarding for the same tender
    const dupAward = await query(
      'SELECT AwardId FROM Awardings WHERE TenderId = @tenderId',
      { tenderId: parseInt(tenderId, 10) }
    );
    if (dupAward && dupAward.length > 0) {
      return res.status(409).json({ error: 'تم إصدار أمر إسناد لهذه العملية بالفعل — لا يمكن تكرار الإسناد.' });
    }
    if (!awardedAmount || Number(awardedAmount) <= 0) {
      return res.status(400).json({ error: 'قيمة الإسناد يجب أن تكون أكبر من صفر' });
    }

    const tData = tenderObj[0];
    const resolvedOpType = Array.isArray(tData.ResolvedOperationType) ? tData.ResolvedOperationType.find(Boolean) : tData.ResolvedOperationType;
    const resolvedFiscalYear = (Array.isArray(tData.ResolvedFiscalYear) ? tData.ResolvedFiscalYear.find(Boolean) : tData.ResolvedFiscalYear) || getCurrentFiscalYear();

    const subObj = await query(`
      SELECT S.*, V.CompanyName
      FROM BidSubmissions S
      JOIN Vendors V ON S.VendorId = V.VendorId
      WHERE S.SubmissionId = @winnerSubmissionId
    `, { winnerSubmissionId: parseInt(winnerSubmissionId, 10) });
    if (!subObj || subObj.length === 0) {
      return res.status(404).json({ error: 'عطاء الترسية غير موجود' });
    }
    const winnerVendor = subObj[0];
    const vendorIdInt = parseInt(Array.isArray(winnerVendor.VendorId) ? winnerVendor.VendorId[0] : winnerVendor.VendorId, 10);
    const tenderIdInt = parseInt(Array.isArray(tData.TenderId) ? tData.TenderId[0] : tenderId, 10);
    const winnerSubIdInt = parseInt(winnerSubmissionId, 10);

    const isSupply = String(resolvedOpType || '').includes('توريدات');
    const awardDateStr = awardDate || new Date().toISOString().split('T')[0];
    
    // Core Business Logic: 5% Insurance Rule & 10 Days Deadline & Tafqeet
    const deductions = calculateAwardDeductions(awardedAmount, isSupply, numOfPages || 10, awardDateStr);

    const poCount = (await query('SELECT COUNT(*) as count FROM Awardings'))[0].count + 1;
    const purchaseOrderNo = `PO-${poCount}/${resolvedFiscalYear}`;
    const journalDirectiveNo = `JD-${poCount}/${resolvedFiscalYear}`;

    await query(`
      INSERT INTO Awardings (
        TenderId, WinnerSubmissionId, VendorId, AwardDate, AwardedAmount, AwardedAmountTafqeet,
        AuthorityApprovalDate, ReservationConfirmDate, BudgetSource, FinalGuaranteeAmount,
        FinalGuaranteeTafqeet, FinalGuaranteeStatus, FinalGuaranteePaymentMethod, ContractSigningDeadline,
        EngineeringStamp, AppliedStamp, DevelopmentStamp, ExtensionStamp, FederationFee,
        ShaheedStamp, TahyaMisrFund, PostalTransferFee,
        PurchaseOrderNo, PurchaseOrderDate, JournalDirectiveNo, JournalDirectiveDate,
        FinalGuaranteePaymentDate, FinalGuaranteeReceiptNo, FinalGuaranteeCheckNo,
        FinalGuaranteeBankName, FinalGuaranteeLetterNo, FinalGuaranteeLetterIssueDate,
        FinalGuaranteeLetterExpiryDate, FinalGuaranteeLetterDuration, DeductionNoteSource,
        InstaPayRef, InitialToFinalDiff
      ) VALUES (
        @tenderId, @winnerSubmissionId, @vendorId, @awardDateStr, @awardedAmount, @awardedAmountTafqeet,
        @authorityApprovalDate, @reservationConfirmDate, @budgetSource, @finalGuaranteeAmount,
        @finalGuaranteeTafqeet, N'قيد السداد', @finalGuaranteePaymentMethod, @contractSigningDeadline,
        @engineeringStamp, @appliedStamp, @developmentStamp, @extensionStamp, @federationFee,
        @shaheedStamp, @tahyaMisrFund, @postalTransferFee,
        @purchaseOrderNo, @awardDateStr, @journalDirectiveNo, @awardDateStr,
        @fgPayDate, @fgReceiptNo, @fgCheckNo,
        @fgBankName, @fgLetterNo, @fgLetterIssueDate,
        @fgLetterExpiryDate, @fgLetterDuration, @dedNoteSource,
        @instaPayRef, @initToFinalDiff
      )
    `, {
      tenderId: tenderIdInt,
      winnerSubmissionId: winnerSubIdInt,
      vendorId: vendorIdInt,
      awardDateStr,
      awardedAmount: deductions.awardedAmount,
      awardedAmountTafqeet: deductions.awardedAmountTafqeet,
      authorityApprovalDate: authorityApprovalDate || awardDateStr,
      reservationConfirmDate: reservationConfirmDate || awardDateStr,
      budgetSource: budgetSource || 'موازنة الشركة',
      finalGuaranteeAmount: deductions.finalGuarantee,
      finalGuaranteeTafqeet: deductions.finalGuaranteeTafqeet,
      finalGuaranteePaymentMethod: finalGuaranteePaymentMethod || 'نقداً',
      contractSigningDeadline: deductions.contractSigningDeadline,
      engineeringStamp: deductions.engineeringStamp,
      appliedStamp: deductions.appliedStamp,
      developmentStamp: deductions.devStamp,
      extensionStamp: deductions.extensionStamp,
      federationFee: deductions.federationFee,
      shaheedStamp: deductions.shaheedStamp,
      tahyaMisrFund: deductions.tahyaMisrFund,
      postalTransferFee: deductions.postalTransferFee,
      purchaseOrderNo,
      journalDirectiveNo,
      fgPayDate: finalGuaranteePaymentDate || null,
      fgReceiptNo: finalGuaranteeReceiptNo || null,
      fgCheckNo: finalGuaranteeCheckNo || null,
      fgBankName: finalGuaranteeBankName || null,
      fgLetterNo: finalGuaranteeLetterNo || null,
      fgLetterIssueDate: finalGuaranteeLetterIssueDate || null,
      fgLetterExpiryDate: finalGuaranteeLetterExpiryDate || null,
      fgLetterDuration: finalGuaranteeLetterDuration || null,
      dedNoteSource: deductionNoteSource || null,
      instaPayRef: instaPayRef || null,
      initToFinalDiff: initialToFinalDiff !== undefined && initialToFinalDiff !== null ? parseFloat(initialToFinalDiff) : 0
    });

    // Automated Accounting Entries Generation (STEP 5 Integration)
    // 1. قيد تحويل التأمين الابتدائي لنهائي بموجب إذن التوجيه الحسابي
    const transferEntry = generateAccountingJournalEntry('INITIAL_TO_FINAL_TRANSFER', {
      amount: winnerVendor.InitialInsuranceAmount || deductions.finalGuarantee,
      vendorName: winnerVendor.CompanyName,
      journalDirectiveNo
    });

    await query(`
      INSERT INTO FinancialTransactions (
        TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName,
        CreditAccountCode, CreditAccountName, Amount, AmountTafqeet, VoucherNumber, TransactionDate, Notes
      ) VALUES (
        @tenderId, @vendorId, @type, @debitCode, @debitName,
        @creditCode, @creditName, @amount, @tafqeet, @voucher, @txDate, @notes
      )
    `, {
      tenderId: tenderIdInt,
      vendorId: vendorIdInt,
      type: transferEntry.type,
      debitCode: transferEntry.debitAccountCode,
      debitName: transferEntry.debitAccountName,
      creditCode: transferEntry.creditAccountCode,
      creditName: transferEntry.creditAccountName,
      amount: transferEntry.amount,
      tafqeet: transferEntry.amountTafqeet,
      voucher: journalDirectiveNo,
      txDate: awardDateStr,
      notes: transferEntry.description
    });

    // 2. قيد خصم الاستقطاعات والدمغات الرسمية
    const deductionsEntry = generateAccountingJournalEntry('AWARD_DEDUCTIONS', {
      amount: deductions.totalDeductions,
      purchaseOrderNo
    });

    await query(`
      INSERT INTO FinancialTransactions (
        TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName,
        CreditAccountCode, CreditAccountName, Amount, AmountTafqeet, VoucherNumber, TransactionDate, Notes
      ) VALUES (
        @tenderId, @vendorId, @type, @debitCode, @debitName,
        @creditCode, @creditName, @amount, @tafqeet, @voucher, @txDate, @notes
      )
    `, {
      tenderId: tenderIdInt,
      vendorId: vendorIdInt,
      type: deductionsEntry.type,
      debitCode: deductionsEntry.debitAccountCode,
      debitName: deductionsEntry.debitAccountName,
      creditCode: deductionsEntry.creditAccountCode,
      creditName: deductionsEntry.creditAccountName,
      amount: deductionsEntry.amount,
      tafqeet: deductionsEntry.amountTafqeet,
      voucher: purchaseOrderNo,
      txDate: awardDateStr,
      notes: deductionsEntry.description
    });

    await query("UPDATE Tenders SET Status = N'مسند' WHERE TenderId = @tenderId", { tenderId });
    if (tData.RequestId) {
      await query("UPDATE NeedsRequests SET Status = N'مسند' WHERE RequestId = @requestId", { requestId: tData.RequestId });
    }

    await logAudit(req, 'إصدار أمر إسناد وتوريد', 'شاشة الإسناد', tenderId, `تم إصدار أمر التوريد ${purchaseOrderNo} للشركة ${winnerVendor.CompanyName} بقيمة ${awardedAmount} ج.م مع قيد القيود المالية آلياً`);

    res.json({
      message: 'تم إسناد العملية وتوليد أمر التوريد وإذن التوجيه والقيود المحاسبية بنجاح',
      purchaseOrderNo,
      journalDirectiveNo,
      deductions,
      transferEntry,
      deductionsEntry
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 7. STEP 5: FINANCIAL TRANSACTIONS & JOURNAL ENTRIES (رد التأمين الابتدائي والتسويات)
// ============================================================================

app.get('/api/financial-transactions', authenticateToken, async (req, res) => {
  try {
    const { tenderId, vendorId } = req.query;
    let sqlQuery = `
      SELECT FT.*, V.CompanyName, T.TenderNumber
      FROM FinancialTransactions FT
      JOIN Vendors V ON FT.VendorId = V.VendorId
      JOIN Tenders T ON FT.TenderId = T.TenderId
      WHERE 1=1
    `;
    let params = {};
    if (tenderId) {
      sqlQuery += ' AND FT.TenderId = @tenderId';
      params.tenderId = tenderId;
    }
    if (vendorId) {
      sqlQuery += ' AND FT.VendorId = @vendorId';
      params.vendorId = vendorId;
    }
    sqlQuery += ' ORDER BY FT.TransactionId DESC';

    const transactions = await query(sqlQuery, params);
    res.json(transactions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Automated Accounting Entry for Initial Guarantee Refund (رد التأمين الابتدائي للمستبعدين)
app.post('/api/financial-transactions/refund-initial', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { submissionId, voucherNumber, notes } = req.body;
    const subObj = await query(`
      SELECT S.*, V.VendorId, V.CompanyName, T.TenderNumber
      FROM BidSubmissions S
      JOIN Vendors V ON S.VendorId = V.VendorId
      JOIN Tenders T ON S.TenderId = T.TenderId
      WHERE S.SubmissionId = @submissionId
    `, { submissionId });

    if (!subObj || subObj.length === 0) {
      return res.status(404).json({ error: 'العطاء غير موجود' });
    }

    const sub = subObj[0];
    const amount = parseFloat(sub.InitialInsuranceAmount || 0);

    if (amount <= 0) {
      return res.status(400).json({ error: 'لا يوجد مبلغ تأمين مسدد لرده لهذا المناقص' });
    }

    const finalVoucher = voucherNumber || `RV-${Date.now().toString().slice(-6)}`;
    const refundEntry = generateAccountingJournalEntry('INITIAL_GUARANTEE_REFUND', {
      amount,
      vendorName: sub.CompanyName,
      tenderNumber: sub.TenderNumber
    });

    const todayStr = new Date().toISOString().split('T')[0];

    const result = await query(`
      INSERT INTO FinancialTransactions (
        TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName,
        CreditAccountCode, CreditAccountName, Amount, AmountTafqeet, VoucherNumber, TransactionDate, Notes
      ) VALUES (
        @tenderId, @vendorId, @type, @debitCode, @debitName,
        @creditCode, @creditName, @amount, @tafqeet, @voucher, @todayStr, @notes
      )
    `, {
      tenderId: sub.TenderId,
      vendorId: sub.VendorId,
      type: refundEntry.type,
      debitCode: refundEntry.debitAccountCode,
      debitName: refundEntry.debitAccountName,
      creditCode: refundEntry.creditAccountCode,
      creditName: refundEntry.creditAccountName,
      amount: refundEntry.amount,
      tafqeet: refundEntry.amountTafqeet,
      voucher: finalVoucher,
      todayStr,
      notes: notes || refundEntry.description
    });

    await query("UPDATE BidSubmissions SET InitialInsuranceStatus = N'مردود للمناقص' WHERE SubmissionId = @submissionId", { submissionId });

    await logAudit(req, 'قيد رد تأمين ابتدائي', 'الشئون المالية', result.lastID, `تم قيد رد التأمين الابتدائي للشركة ${sub.CompanyName} بمبلغ ${amount} ج.م`);

    res.json({
      message: 'تم قيد رد التأمين الابتدائي وتوليد السند المحاسبي بنجاح',
      transactionId: result.lastID,
      refundEntry
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 8. STEP 6: SYSTEM DISTRIBUTION LOGIC (الملفات الفرعية وحوافظ التوزيع)
// ============================================================================

// Comprehensive Aggregation Pipeline for the Tender Dossier
app.get('/api/tenders/:tenderId/dossier', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.params;

    const tender = (await query(`
      SELECT T.*, N.OperationName, N.OperationType, N.EstimatedValue, N.RequestingDepartment as ReqDept, N.BudgetHoldReference as ReqBudgetRef
      FROM Tenders T
      LEFT JOIN NeedsRequests N ON T.RequestId = N.RequestId
      WHERE T.TenderId = @tenderId AND T.IsDeleted = 0
    `, { tenderId }))[0];

    if (!tender) return res.status(404).json({ error: 'العملية غير موجودة' });

    const items = await query('SELECT * FROM TenderItems WHERE TenderId = @tenderId', { tenderId });
    const submissions = await query(`
      SELECT S.*, V.CompanyName, V.VendorType, V.TaxCardNo, V.CommercialRegisterNo
      FROM BidSubmissions S
      JOIN Vendors V ON S.VendorId = V.VendorId
      WHERE S.TenderId = @tenderId AND S.IsDeleted = 0
    `, { tenderId });

    const awarding = (await query(`
      SELECT A.*, V.CompanyName as WinnerCompanyName, V.TaxCardNo as WinnerTaxCardNo, V.CommercialRegisterNo as WinnerCRNo, V.Address as WinnerAddress
      FROM Awardings A
      JOIN Vendors V ON A.VendorId = V.VendorId
      WHERE A.TenderId = @tenderId
    `, { tenderId }))[0] || null;

    const transactions = await query(`
      SELECT FT.*, V.CompanyName
      FROM FinancialTransactions FT
      JOIN Vendors V ON FT.VendorId = V.VendorId
      WHERE FT.TenderId = @tenderId
      ORDER BY FT.TransactionId ASC
    `, { tenderId });

    // Official 4 Target Distribution Entities
    const distributionDepartments = [
      {
        id: 'warehouses',
        name: 'الإدارة العامة للمخازن العامة',
        purpose: 'فحص واستلام التوريدات ومطابقتها بأمر التوريد وإصدار إذن الإضافة المخزنية (نموذج 1 مخازن)',
        documents: ['صورة أمر التوريد المعتمد', 'جدول المواصفات والكميات الفنية', 'محضر جلسة البت المالي'],
        status: awarding ? 'جاهز للتسليم' : 'معلق لحين الإسناد'
      },
      {
        id: 'projects',
        name: 'قطاع المشروعات',
        purpose: 'الإشراف الميداني واستلام مواقع المقاولات والتعاقدات ومتابعة المستخلصات التنفيذية',
        documents: ['عقد العملية والشروط العامة والخاصة', 'محاضر الفتح والبت الفني', 'برنامج التنفيذ الزمني'],
        status: tender.OperationType === 'تعاقدات' && awarding ? 'جاهز للتسليم' : (tender.OperationType === 'تعاقدات' ? 'معلق لحين الإسناد' : 'غير مطلوب (عملية توريدات)')
      },
      {
        id: 'finance',
        name: 'إدارة التنسيق الخارجي والتسويات المالية',
        purpose: 'متابعة سداد التأمين النهائي وفتح ملفات التأمينات والضرائب وإجراءات الخصم والإضافة',
        documents: ['إذن التوجيه الحسابي', 'إيصال سداد التأمين النهائي 5%', 'مذكرة حجز الموازنة', 'نماذج الضرائب والتأمينات'],
        status: awarding ? 'جاهز للتسليم' : 'معلق لحين الإسناد'
      },
      {
        id: 'inventory_control',
        name: 'إدارة الاحتياجات ومتابعة المخزون',
        purpose: 'تحديث أرصدة المنظومة وإسقاط الاحتياجات الموردة من سجل الاحتياج السنوي',
        documents: ['طلب الاحتياج الأصلي', 'كشف التفريغ المعتمد', 'صورة أمر التوريد'],
        status: awarding ? 'جاهز للتسليم' : 'معلق لحين الإسناد'
      }
    ];

    res.json({
      tender,
      items,
      submissionsCount: submissions.length,
      submissions,
      awarding,
      transactions,
      distributionDepartments
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Automated Triggers: Etmam el-Estekmal 3end edkhal el-edafa el-makhzeniyya aw esal el-ta'meen el-neha'y
app.post('/api/tenders/:tenderId/warehouse-receipt', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { tenderId } = req.params;
    const { receiptSlipNo, receiptDate, inspectorName, finalInsuranceReceiptNo } = req.body;

    await query(`
      UPDATE Tenders
      SET Status = N'مكتمل التوريد والتسليم'
      WHERE TenderId = @tenderId
    `, { tenderId });

    if (finalInsuranceReceiptNo) {
      await query(`
        UPDATE Awardings
        SET FinalGuaranteeStatus = N'مسدد'
        WHERE TenderId = @tenderId
      `, { tenderId });
    }

    await logAudit(req, 'إتمام استلام وتوريد العملية', 'المخازن والتسويات', tenderId, `تم إدخال إذن الإضافة المخزنية رقم ${receiptSlipNo || '---'} وإيصال التأمين النهائي ${finalInsuranceReceiptNo || '---'} وتحديث حالة العملية إلى مكتمل التوريد`);

    res.json({
      message: 'تم إثبات الإضافة المخزنية وإيصال التأمين النهائي بنجاح، وتحديث حالة العملية إلى: مكتمل التوريد والتسليم',
      status: 'مكتمل التوريد والتسليم'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// 9. STEP 7: GOVERNMENT REPORTS ENGINE DATA (المخاطبات الخارجية الرسمية)
// ============================================================================

app.get('/api/reports/official-letters/:tenderId', authenticateToken, async (req, res) => {
  try {
    const tenderIdInt = parseInt(req.params.tenderId, 10);
    const rows = await query(`
      SELECT TOP 1
        T.TenderId,
        T.TenderNumber,
        T.TenderMethod,
        ISNULL(T.FiscalYear, N.FiscalYear) AS FiscalYear,
        ISNULL(T.TenderName, N.OperationName) AS OperationName,
        ISNULL(T.OperationType, N.OperationType) AS OperationType,
        ISNULL(T.EstimatedValue, N.EstimatedValue) AS EstimatedValue,
        ISNULL(T.RequestingDepartment, N.RequestingDepartment) AS RequestingDepartment,
        ISNULL(T.ExecutionDuration, N.ExecutionDuration) AS ExecutionDuration,
        ISNULL(T.ReservationType, N.ReservationType) AS ReservationType,
        T.InitialGuaranteeAmount AS TenderInitialGuarantee,
        T.EnvelopeOpeningDate,
        T.WinnerSubmissionId AS TenderWinnerSubmissionId,
        A.AwardingId,
        A.WinnerSubmissionId,
        A.AwardDate,
        A.AwardedAmount,
        A.AwardedAmountTafqeet,
        A.PurchaseOrderNo,
        A.JournalDirectiveNo,
        A.FinalGuaranteeAmount,
        A.FinalGuaranteeTafqeet,
        A.FinalGuaranteePaymentMethod,
        A.FinalGuaranteeReceiptNo,
        A.FinalGuaranteeCheckNo,
        A.FinalGuaranteePaymentDate,
        A.InstaPayRef,
        A.EngineeringStamp,
        A.AppliedStamp,
        A.DevelopmentStamp,
        A.ExtensionStamp,
        A.ShaheedStamp,
        A.FederationFee,
        A.TahyaMisrFund,
        A.PostalTransferFee,
        V.CompanyName AS WinnerCompanyName,
        V.VendorType AS WinnerVendorType,
        V.LegalEntity AS WinnerLegalEntity,
        V.TaxCardNo AS WinnerTaxCardNo,
        V.CommercialRegisterNo AS WinnerCRNo,
        V.ConstructionGrade,
        V.Address AS WinnerAddress
      FROM Tenders T
      LEFT JOIN NeedsRequests N ON T.RequestId = N.RequestId
      LEFT JOIN Awardings A ON T.TenderId = A.TenderId
      LEFT JOIN Vendors V ON A.VendorId = V.VendorId
      WHERE T.TenderId = @tenderId
      ORDER BY A.AwardingId DESC
    `, { tenderId: tenderIdInt });

    const rawData = rows[0];
    if (!rawData) return res.status(404).json({ error: 'بيانات العملية غير موجودة' });

    const data = {};
    for (const k of Object.keys(rawData)) {
      data[k] = Array.isArray(rawData[k]) ? rawData[k].find(x => x !== null && x !== undefined) : rawData[k];
    }

    // Fallback to winning submission from evaluation if not yet formally awarded
    const subId = data.WinnerSubmissionId || data.TenderWinnerSubmissionId;
    let winnerSubmission = null;
    if (subId) {
      const sRows = await query(`
        SELECT TOP 1 S.*, V.CompanyName, V.Address, V.TaxCardNo, V.CommercialRegisterNo
        FROM BidSubmissions S
        LEFT JOIN Vendors V ON S.VendorId = V.VendorId
        WHERE S.SubmissionId = @subId
      `, { subId: parseInt(subId, 10) });
      if (sRows.length > 0) {
        winnerSubmission = sRows[0];
        if (!data.WinnerCompanyName) data.WinnerCompanyName = winnerSubmission.CompanyName;
        if (!data.WinnerAddress) data.WinnerAddress = winnerSubmission.Address;
        if (!data.WinnerTaxCardNo) data.WinnerTaxCardNo = winnerSubmission.TaxCardNo;
        if (!data.WinnerCRNo) data.WinnerCRNo = winnerSubmission.CommercialRegisterNo;
        if (!data.AwardedAmount) {
          data.AwardedAmount = winnerSubmission.PracticeTotalAmount ?? winnerSubmission.FinancialTotalAmount ?? 0;
        }
      }
    }

    // Load items (winner bid items if available, else tender items)
    let items = [];
    if (subId) {
      const bItems = await query('SELECT * FROM BidItems WHERE SubmissionId = @subId AND ISNULL(IsCancelled, 0) = 0 ORDER BY BidItemId ASC', { subId: parseInt(subId, 10) });
      items = (bItems || []).map((bi, idx) => {
        const unit = bi.PracticeUnitPrice !== null && bi.PracticeUnitPrice !== undefined && bi.PracticeUnitPrice !== ''
          ? parseFloat(bi.PracticeUnitPrice) || 0
          : parseFloat(bi.UnitPrice ?? bi.QuotedUnitPrice) || 0;
        const qty = parseFloat(bi.Quantity) || 0;
        return {
          index: idx + 1,
          name: bi.ItemName,
          unit: bi.UnitType || 'عدد',
          quantity: qty,
          unitPrice: unit,
          totalPrice: Math.round(unit * qty * 100) / 100,
          notes: bi.Notes || ''
        };
      });
    }
    if (items.length === 0) {
      const tItems = await query('SELECT * FROM TenderItems WHERE TenderId = @tenderId AND ISNULL(IsCancelled, 0) = 0 ORDER BY ItemNumber ASC', { tenderId: tenderIdInt });
      items = (tItems || []).map((ti, idx) => {
        const unit = parseFloat(ti.EstimatedUnitPrice) || 0;
        const qty = parseFloat(ti.EstimatedQuantity) || 0;
        return {
          index: idx + 1,
          name: ti.ItemDescription,
          unit: ti.Unit || 'عدد',
          quantity: qty,
          unitPrice: unit,
          totalPrice: Math.round(unit * qty * 100) / 100,
          notes: ti.Notes || ''
        };
      });
    }

    if (data.AwardedAmount && !data.AwardedAmountTafqeet) {
      data.AwardedAmountTafqeet = tafqeetCurrency(data.AwardedAmount);
    }

    const opStr = String(data.OperationType || 'توريدات');
    data.OperationType = opStr.includes('توريدات') ? 'توريدات' : opStr.includes('تعاقدات') ? 'تعاقدات' : opStr;

    res.json({
      ...data,
      initialGuarantee: winnerSubmission ? {
        amount: parseFloat(winnerSubmission.InitialInsuranceAmount) || 0,
        method: winnerSubmission.GuaranteePaymentMethod || '',
        receiptNo: winnerSubmission.ReceiptNumber || '',
        receiptDate: winnerSubmission.ReceiptDate || null,
        checkNo: winnerSubmission.CheckNumber || '',
        bankName: winnerSubmission.BankName || ''
      } : null,
      items,
      insuranceOffice: {
        name: 'مكتب تأمينات المنشية',
        address: '22 شارع السبع بنات – المنشية – محافظة الإسكندرية',
        department: 'قسم مقاولات وتوريدات قطاع الأعمال'
      },
      taxAuthority: {
        name: 'مصلحة الضرائب المصرية — منطقة ضرائب الإسكندرية',
        note: 'إخطار إسناد وعملية لإعمال أحكام الخصم والإضافة والفاتورة الإلكترونية'
      },
      manpowerDirectorate: {
        name: 'مديرية القوى العاملة بالإسكندرية — وحدة تشغيل ورعاية العمالة غير المنتظمة',
        address: 'شارع مصطفى كامل – خلف نقابة الأطباء – كليوباترا – الإسكندرية',
        companyAddress: '21 شارع محمد شفيق غربال - الشاطبي - الإسكندرية (الرقم البريدي 21525)'
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// WORKFLOW: NEEDS REQUESTS - NEW ENHANCED ENDPOINTS
// ============================================================================

// GET needs requests with workflow status filter
app.get('/api/needs-requests/workflow', authenticateToken, async (req, res) => {
  try {
    const { workflowStatus, pendingFor } = req.query;
    let whereClause = 'WHERE IsDeleted = 0';
    const params = {};
    if (workflowStatus) {
      whereClause += ' AND WorkflowStatus = @workflowStatus';
      params.workflowStatus = workflowStatus;
    }
    if (pendingFor === 'financial') {
      whereClause += ` AND WorkflowStatus = 'في انتظار المالية'`;
    }
    if (pendingFor === 'authority') {
      whereClause += ` AND WorkflowStatus = 'في انتظار السلطة'`;
    }
    if (pendingFor === 'tenders') {
      whereClause += ` AND WorkflowStatus = 'معتمد'`;
    }
    const requests = await query(`SELECT * FROM NeedsRequests ${whereClause} ORDER BY RequestId DESC`, params);
    res.json(requests);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET count of pending requests (for notification bell)
app.get('/api/needs-requests/pending-count', authenticateToken, async (req, res) => {
  try {
    const { role } = req.query;
    let status = '';
    if (role === 'FinancialAuditor') status = 'في انتظار المالية';
    else if (role === 'TenderOfficer') status = 'معتمد';
    else if (role === 'Authority') status = 'في انتظار السلطة';

    if (!status) return res.json({ count: 0 });

    const result = await query(
      `SELECT COUNT(*) as count FROM NeedsRequests WHERE WorkflowStatus = @status AND IsDeleted = 0`,
      { status }
    );
    res.json({ count: result[0]?.count || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST: Submit needs request (Comprehensive: Sections 1, 2, 3 all in one unified screen)
app.post('/api/needs-requests/submit', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const {
      // Section 1: Basic & Technical Specs
      operationName, operationType, requestingDepartment, executionDuration,
      specsAndConditions, requiresSample, sampleDetails, fiscalYear, warehouseBalance,
      technicalEvaluationMethod, minPassingScore, allowSplitAwarding, technicalCriteriaNotes,
      
      // Section 2: Financial Review & Items
      tenderMethodSelected, estimatedValue, preliminaryReservation, reservationTypeNew,
      budgetHoldReference, initialGuaranteePercent, initialGuaranteeAmount, submittalType, bookletPrice,
      operationTerms, operationItems, constructionDivision, constructionCategory, financialNotes,
      
      // Section 3: Paper Approvals & Authority
      financialApprovalObtained, financialApprovalDate, financialApprovalNotes,
      approvalAuthority, authorityApprovalStatus, authorityApprovalDate,
      authorityRejectionReason, reviewedBy
    } = req.body;

    const cleanOpName = String(operationName || '').trim();
    const cleanDept = String(requestingDepartment || '').trim();
    if (!cleanOpName || !operationType || !cleanDept) {
      return res.status(400).json({ error: 'برجاء تعبئة اسم العملية ونوعها والجهة الطالبة' });
    }

    const fy = fiscalYear || getCurrentFiscalYear();
    const estVal = parseFloat(estimatedValue) || 0;
    if (estVal < 0) {
      return res.status(400).json({ error: 'القيمة التقديرية لا يمكن أن تكون بالسالب' });
    }
    if (initialGuaranteePercent !== undefined && initialGuaranteePercent !== null && initialGuaranteePercent !== '') {
      const pct = Number(initialGuaranteePercent);
      if (isNaN(pct) || pct < 0 || pct > 100) {
        return res.status(400).json({ error: 'نسبة التأمين الابتدائي يجب أن تكون بين 0% و100%' });
      }
    }
    if (minPassingScore !== undefined && minPassingScore !== null && minPassingScore !== '') {
      const sc = Number(minPassingScore);
      if (isNaN(sc) || sc < 0 || sc > 100) {
        return res.status(400).json({ error: 'الحد الأدنى لدرجة القبول الفني يجب أن يكون بين 0 و100' });
      }
    }

    const dupSubmit = await query(
      `SELECT RequestId FROM NeedsRequests
       WHERE LOWER(LTRIM(RTRIM(OperationName))) = LOWER(@cleanOpName)
         AND FiscalYear = @fy
         AND IsDeleted = 0
         AND ISNULL(WorkflowStatus, N'') <> N'مرفوض'
         AND ISNULL(AuthorityApprovalStatus, N'') <> N'مرفوض'`,
      { cleanOpName, fy }
    );
    if (dupSubmit && dupSubmit.length > 0) {
      return res.status(409).json({
        error: `يوجد طلب احتياج مسجل بنفس الاسم (${cleanOpName}) في العام المالي (${fy}) — لا يمكن إدخال نفس الطلب مرتين.`
      });
    }

    // Compute approval authority
    const authority = approvalAuthority || (tenderMethodSelected && estVal > 0 ? getApprovalAuthority(tenderMethodSelected, estVal) : '');

    // Generate symbol
    let symbol = '';
    if (operationType === 'تعاقدات') {
      if (tenderMethodSelected === 'مناقصة عامة') symbol = 'هـ';
      else if (tenderMethodSelected === 'مناقصة محدودة') symbol = 'هـ م';
      else if (tenderMethodSelected === 'ممارسة عامة') symbol = 'م ع';
      else if (tenderMethodSelected === 'ممارسة محدودة') symbol = 'م ح';
      else if (tenderMethodSelected === 'ممارسة محلية') symbol = 'م م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'ا م';
    } else if (operationType === 'توريدات') {
      if (tenderMethodSelected === 'مناقصة عامة') symbol = 'ت';
      else if (tenderMethodSelected === 'مناقصة محدودة') symbol = 'ت م';
      else if (tenderMethodSelected === 'ممارسة عامة') symbol = 'م ت';
      else if (tenderMethodSelected === 'ممارسة محدودة') symbol = 'م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'أ';
    } else if (operationType === 'مزادات') {
      if (tenderMethodSelected === 'مزايدة عامة') symbol = 'ز';
      else if (tenderMethodSelected === 'مزايدة محدودة') symbol = 'ز م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'ز أ';
    }

    let operationNumber = '';
    if (symbol) {
      const countRes = await query(
        `SELECT COUNT(*) as cnt FROM NeedsRequests WHERE FinancialOperationSymbol = @symbol AND FiscalYear = @fy`,
        { symbol, fy }
      );
      const seq = (countRes[0]?.cnt || 0) + 1;
      operationNumber = `${seq}/${fy}/${symbol}`;
    }

    // Determine workflow & system status
    let workflowStatus = 'طلب جديد';
    let status = 'معلق';

    if (authorityApprovalStatus === 'معتمد') {
      workflowStatus = 'معتمد';
      status = 'معلق'; // ready for tendering
    } else if (authorityApprovalStatus === 'مرفوض') {
      workflowStatus = 'مرفوض';
      status = 'ملغى'; // cancelled / cannot be tendered
    } else if (tenderMethodSelected && estVal > 0) {
      workflowStatus = 'في انتظار السلطة';
      status = 'معلق';
    } else {
      workflowStatus = 'في انتظار المالية';
      status = 'معلق';
    }

    const itemsJson = operationItems ? (typeof operationItems === 'string' ? operationItems : JSON.stringify(operationItems)) : '[]';

    let finalSpecsFileName = req.body.specsFileName || null;
    let finalSpecsFilePath = req.body.specsFilePath || null;
    if (req.body.specsFileData) {
      try {
        const saved = saveSafeBase64Upload('specs', 'specs-req', req.body.specsFileName || 'document.pdf', req.body.specsFileData);
        finalSpecsFileName = saved.originalName;
        finalSpecsFilePath = saved.publicUrl;
      } catch (fileErr) {
        return res.status(400).json({ error: fileErr.message });
      }
    }

    const finalGuaranteeAmt = parseFloat(initialGuaranteeAmount) || (estVal > 0 ? Math.round((estVal * (parseFloat(initialGuaranteePercent) || 2)) / 100) : 0);
    const finalGuaranteePct = estVal > 0 && finalGuaranteeAmt > 0 ? parseFloat(((finalGuaranteeAmt / estVal) * 100).toFixed(2)) : (parseFloat(initialGuaranteePercent) || 2);

    const result = await query(`
      INSERT INTO NeedsRequests (
        OperationName, OperationType, RequestingDepartment, ExecutionDuration,
        SpecsAndConditions, RequiresSample, SampleDetails, WarehouseBalance,
        FiscalYear, EstimatedValue, TenderMethodSelected, PreliminaryReservation, InitialReservation,
        ReservationTypeNew, BudgetHoldReference, InitialGuaranteePercent, InitialGuaranteeAmount, SubmittalType, BookletPrice,
        OperationTerms, OperationItems, ConstructionDivision, ConstructionCategory, FinancialNotes,
        FinancialOperationNumber, FinancialOperationSymbol, ApprovalAuthority,
        FinancialApprovalObtained, FinancialApprovalDate, FinancialApprovalNotes,
        AuthorityApprovalStatus, AuthorityApprovalDate, AuthorityRejectionReason,
        AuthorityReviewedBy, AuthorityReviewedAt, FinancialReviewedAt, FinancialReviewedBy,
        TechnicalEvaluationMethod, MinPassingScore, AllowSplitAwarding, TechnicalCriteriaNotes,
        SpecsFileName, SpecsFilePath,
        WorkflowStatus, Status, IsDeleted
      ) VALUES (
        @operationName, @operationType, @requestingDepartment, @executionDuration,
        @specsAndConditions, @requiresSample, @sampleDetails, @warehouseBalance,
        @fiscalYear, @estimatedValue, @tenderMethodSelected, @preliminaryReservation, @initialReservation,
        @reservationTypeNew, @budgetHoldReference, @initialGuaranteePercent, @initialGuaranteeAmount, @submittalType, @bookletPrice,
        @operationTerms, @operationItems, @constructionDivision, @constructionCategory, @financialNotes,
        @operationNumber, @symbol, @authority,
        @financialApprovalObtained, @financialApprovalDate, @financialApprovalNotes,
        @authorityApprovalStatus, @authorityApprovalDate, @authorityRejectionReason,
        @reviewedBy, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, @reviewedBy,
        @technicalEvaluationMethod, @minPassingScore, @allowSplitAwarding, @technicalCriteriaNotes,
        @finalSpecsFileName, @finalSpecsFilePath,
        @workflowStatus, @status, 0
      )
    `, {
      operationName, operationType, requestingDepartment,
      executionDuration: executionDuration || null,
      specsAndConditions: specsAndConditions || null,
      requiresSample: requiresSample ? 1 : 0,
      sampleDetails: sampleDetails || null,
      warehouseBalance: warehouseBalance || null,
      fiscalYear: fy,
      estimatedValue: estVal,
      tenderMethodSelected: tenderMethodSelected || null,
      preliminaryReservation: parseFloat(preliminaryReservation) || estVal,
      initialReservation: parseFloat(preliminaryReservation) || estVal,
      reservationTypeNew: reservationTypeNew || 'جاري',
      budgetHoldReference: budgetHoldReference || null,
      initialGuaranteePercent: finalGuaranteePct,
      initialGuaranteeAmount: finalGuaranteeAmt,
      submittalType: submittalType || 'مظروفيين',
      bookletPrice: parseFloat(bookletPrice) || 0,
      operationTerms: operationTerms || '',
      operationItems: itemsJson,
      constructionDivision: constructionDivision || null,
      constructionCategory: constructionCategory || null,
      financialNotes: financialNotes || '',
      operationNumber: operationNumber || null,
      symbol: symbol || null,
      authority: authority || null,
      financialApprovalObtained: financialApprovalObtained ? 1 : 0,
      financialApprovalDate: financialApprovalDate || null,
      financialApprovalNotes: financialApprovalNotes || null,
      authorityApprovalStatus: authorityApprovalStatus || (workflowStatus === 'معتمد' ? 'معتمد' : (workflowStatus === 'مرفوض' ? 'مرفوض' : 'في انتظار الموافقة')),
      authorityApprovalDate: authorityApprovalDate || (authorityApprovalStatus ? new Date().toISOString().split('T')[0] : null),
      authorityRejectionReason: authorityRejectionReason || null,
      reviewedBy: reviewedBy || req.user?.FullName || 'المستخدم',
      technicalEvaluationMethod: technicalEvaluationMethod || 'مطابق أو غير مطابق',
      minPassingScore: parseFloat(minPassingScore) || 70,
      allowSplitAwarding: allowSplitAwarding ? 1 : (operationType === 'توريدات' ? 1 : 0),
      technicalCriteriaNotes: technicalCriteriaNotes || '',
      finalSpecsFileName,
      finalSpecsFilePath,
      workflowStatus,
      status
    });

    const requestId = result.lastID;
    await logAudit(req, 'تقديم طلب احتياج شامل', 'NeedsRequests', requestId,
      `تم تسجيل طلب احتياج متكامل: ${operationName} من إدارة: ${requestingDepartment} (الحالة: ${workflowStatus})`);

    res.json({ success: true, requestId, operationNumber, workflowStatus, message: 'تم حفظ طلب الاحتياج بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT: Update comprehensive needs request (Both /:id/comprehensive and /:id)
const handleUpdateNeedsRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await query('SELECT * FROM NeedsRequests WHERE RequestId = @id', { id });
    if (!existing || existing.length === 0) return res.status(404).json({ error: 'الطلب غير موجود' });
    const old = existing[0];

    const {
      operationName, operationType, requestingDepartment, executionDuration,
      specsAndConditions, requiresSample, sampleDetails, fiscalYear, warehouseBalance,
      technicalEvaluationMethod, minPassingScore, allowSplitAwarding, technicalCriteriaNotes,
      tenderMethodSelected, estimatedValue, preliminaryReservation, reservationTypeNew,
      budgetHoldReference, initialGuaranteePercent, initialGuaranteeAmount, submittalType, bookletPrice,
      operationTerms, operationItems, constructionDivision, constructionCategory, financialNotes,
      financialApprovalObtained, financialApprovalDate, financialApprovalNotes,
      approvalAuthority, authorityApprovalStatus, authorityApprovalDate,
      authorityRejectionReason, reviewedBy
    } = req.body;

    const safeFloat = (val, fallback = 0) => {
      if (val === undefined || val === null || val === '') return fallback;
      const num = parseFloat(val);
      return isNaN(num) ? fallback : num;
    };

    const opType = operationType || old.OperationType;
    const tMethod = tenderMethodSelected || old.TenderMethodSelected;
    const estVal = safeFloat(estimatedValue, old.EstimatedValue || 0);
    const fy = fiscalYear || old.FiscalYear || getCurrentFiscalYear();

    const authority = approvalAuthority || (tMethod && estVal > 0 ? getApprovalAuthority(tMethod, estVal) : old.ApprovalAuthority);

    let symbol = old.FinancialOperationSymbol;
    if (opType === 'تعاقدات') {
      if (tMethod === 'مناقصة عامة') symbol = 'هـ';
      else if (tMethod === 'مناقصة محدودة') symbol = 'هـ م';
      else if (tMethod === 'ممارسة عامة') symbol = 'م ع';
      else if (tMethod === 'ممارسة محدودة') symbol = 'م ح';
      else if (tMethod === 'ممارسة محلية') symbol = 'م م';
      else if (tMethod === 'أمر مباشر') symbol = 'ا م';
    } else if (opType === 'توريدات') {
      if (tMethod === 'مناقصة عامة') symbol = 'ت';
      else if (tMethod === 'مناقصة محدودة') symbol = 'ت م';
      else if (tMethod === 'ممارسة عامة') symbol = 'م ت';
      else if (tMethod === 'ممارسة محدودة') symbol = 'م';
      else if (tMethod === 'أمر مباشر') symbol = 'أ';
    } else if (opType === 'مزادات') {
      if (tMethod === 'مزايدة عامة') symbol = 'ز';
      else if (tMethod === 'مزايدة محدودة') symbol = 'ز م';
      else if (tMethod === 'أمر مباشر') symbol = 'ز أ';
    }

    let operationNumber = old.FinancialOperationNumber;
    if (!operationNumber && symbol) {
      const countRes = await query(
        `SELECT COUNT(*) as cnt FROM NeedsRequests WHERE FinancialOperationSymbol = @symbol AND FiscalYear = @fy AND RequestId != @id`,
        { symbol, fy, id }
      );
      const seq = (countRes[0]?.cnt || 0) + 1;
      operationNumber = `${seq}/${fy}/${symbol}`;
    }

    let workflowStatus = old.WorkflowStatus;
    let status = old.Status;

    if (authorityApprovalStatus === 'معتمد') {
      workflowStatus = 'معتمد';
      status = old.Status === 'مطروح' ? 'مطروح' : 'معلق';
    } else if (authorityApprovalStatus === 'مرفوض') {
      workflowStatus = 'مرفوض';
      status = 'ملغى';
    } else if (tMethod && estVal > 0) {
      workflowStatus = 'في انتظار السلطة';
    }

    const itemsJson = operationItems ? (typeof operationItems === 'string' ? operationItems : JSON.stringify(operationItems)) : (old.OperationItems || '[]');

    let finalSpecsFileName = req.body.specsFileName !== undefined ? req.body.specsFileName : old.SpecsFileName;
    let finalSpecsFilePath = req.body.specsFilePath !== undefined ? req.body.specsFilePath : old.SpecsFilePath;
    if (req.body.specsFileData) {
      try {
        const saved = saveSafeBase64Upload('specs', `specs-req-${parseInt(id, 10) || 'x'}`, req.body.specsFileName || 'document.pdf', req.body.specsFileData);
        finalSpecsFileName = saved.originalName;
        finalSpecsFilePath = saved.publicUrl;
      } catch (fileErr) {
        return res.status(400).json({ error: fileErr.message });
      }
    }

    await query(`
      UPDATE NeedsRequests SET
        OperationName = @operationName,
        OperationType = @operationType,
        RequestingDepartment = @requestingDepartment,
        ExecutionDuration = @executionDuration,
        SpecsAndConditions = @specsAndConditions,
        RequiresSample = @requiresSample,
        SampleDetails = @sampleDetails,
        WarehouseBalance = @warehouseBalance,
        FiscalYear = @fiscalYear,
        EstimatedValue = @estimatedValue,
        TenderMethodSelected = @tenderMethodSelected,
        PreliminaryReservation = @preliminaryReservation,
        InitialReservation = @preliminaryReservation,
        ReservationTypeNew = @reservationTypeNew,
        BudgetHoldReference = @budgetHoldReference,
        InitialGuaranteePercent = @initialGuaranteePercent,
        InitialGuaranteeAmount = @initialGuaranteeAmount,
        SubmittalType = @submittalType,
        BookletPrice = @bookletPrice,
        OperationTerms = @operationTerms,
        OperationItems = @operationItems,
        ConstructionDivision = @constructionDivision,
        ConstructionCategory = @constructionCategory,
        FinancialNotes = @financialNotes,
        FinancialOperationNumber = @operationNumber,
        FinancialOperationSymbol = @symbol,
        ApprovalAuthority = @authority,
        FinancialApprovalObtained = @financialApprovalObtained,
        FinancialApprovalDate = @financialApprovalDate,
        FinancialApprovalNotes = @financialApprovalNotes,
        AuthorityApprovalStatus = @authorityApprovalStatus,
        AuthorityApprovalDate = @authorityApprovalDate,
        AuthorityRejectionReason = @authorityRejectionReason,
        AuthorityReviewedBy = @reviewedBy,
        AuthorityReviewedAt = CURRENT_TIMESTAMP,
        TechnicalEvaluationMethod = @technicalEvaluationMethod,
        MinPassingScore = @minPassingScore,
        AllowSplitAwarding = @allowSplitAwarding,
        TechnicalCriteriaNotes = @technicalCriteriaNotes,
        SpecsFileName = @finalSpecsFileName,
        SpecsFilePath = @finalSpecsFilePath,
        WorkflowStatus = @workflowStatus,
        Status = @status
      WHERE RequestId = @id
    `, {
      operationName: operationName || old.OperationName,
      operationType: opType,
      requestingDepartment: requestingDepartment || old.RequestingDepartment,
      executionDuration: executionDuration !== undefined ? executionDuration : old.ExecutionDuration,
      specsAndConditions: specsAndConditions !== undefined ? specsAndConditions : old.SpecsAndConditions,
      requiresSample: requiresSample !== undefined ? (requiresSample ? 1 : 0) : old.RequiresSample,
      sampleDetails: sampleDetails !== undefined ? sampleDetails : old.SampleDetails,
      warehouseBalance: warehouseBalance !== undefined ? warehouseBalance : old.WarehouseBalance,
      fiscalYear: fy,
      estimatedValue: estVal,
      tenderMethodSelected: tMethod || null,
      preliminaryReservation: safeFloat(preliminaryReservation, old.PreliminaryReservation || estVal || 0),
      reservationTypeNew: reservationTypeNew || old.ReservationTypeNew || 'جاري',
      budgetHoldReference: budgetHoldReference !== undefined ? budgetHoldReference : old.BudgetHoldReference,
      initialGuaranteePercent: estVal > 0 && safeFloat(initialGuaranteeAmount, old.InitialGuaranteeAmount || 0) > 0
        ? parseFloat(((safeFloat(initialGuaranteeAmount, old.InitialGuaranteeAmount || 0) / estVal) * 100).toFixed(2))
        : safeFloat(initialGuaranteePercent, old.InitialGuaranteePercent || 2),
      initialGuaranteeAmount: safeFloat(initialGuaranteeAmount, old.InitialGuaranteeAmount || (estVal > 0 ? Math.round((estVal * safeFloat(initialGuaranteePercent, old.InitialGuaranteePercent || 2)) / 100) : 0)),
      submittalType: submittalType || old.SubmittalType || 'مظروفيين',
      bookletPrice: safeFloat(bookletPrice, old.BookletPrice || 0),
      operationTerms: operationTerms !== undefined ? operationTerms : old.OperationTerms,
      operationItems: itemsJson,
      constructionDivision: constructionDivision !== undefined ? constructionDivision : old.ConstructionDivision,
      constructionCategory: constructionCategory !== undefined ? constructionCategory : old.ConstructionCategory,
      financialNotes: financialNotes !== undefined ? financialNotes : old.FinancialNotes,
      operationNumber: operationNumber || old.FinancialOperationNumber,
      symbol: symbol || old.FinancialOperationSymbol,
      authority: authority || old.ApprovalAuthority,
      financialApprovalObtained: financialApprovalObtained !== undefined ? (financialApprovalObtained ? 1 : 0) : old.FinancialApprovalObtained,
      financialApprovalDate: financialApprovalDate || old.FinancialApprovalDate,
      financialApprovalNotes: financialApprovalNotes !== undefined ? financialApprovalNotes : old.FinancialApprovalNotes,
      authorityApprovalStatus: authorityApprovalStatus || old.AuthorityApprovalStatus,
      authorityApprovalDate: authorityApprovalDate || old.AuthorityApprovalDate,
      authorityRejectionReason: authorityRejectionReason !== undefined ? authorityRejectionReason : old.AuthorityRejectionReason,
      reviewedBy: reviewedBy || req.user?.FullName || old.AuthorityReviewedBy || 'المستخدم',
      technicalEvaluationMethod: technicalEvaluationMethod !== undefined ? technicalEvaluationMethod : (old.TechnicalEvaluationMethod || 'مطابق أو غير مطابق'),
      minPassingScore: safeFloat(minPassingScore, old.MinPassingScore || 70),
      allowSplitAwarding: allowSplitAwarding !== undefined ? (allowSplitAwarding ? 1 : 0) : (old.AllowSplitAwarding !== undefined ? old.AllowSplitAwarding : (opType === 'توريدات' ? 1 : 0)),
      technicalCriteriaNotes: technicalCriteriaNotes !== undefined ? technicalCriteriaNotes : (old.TechnicalCriteriaNotes || ''),
      finalSpecsFileName,
      finalSpecsFilePath,
      workflowStatus,
      status,
      id
    });

    await logAudit(req, 'تعديل طلب احتياج', 'NeedsRequests', id, `تم تحديث بيانات طلب الاحتياج رقم ${id} (الحالة: ${workflowStatus})`);
    res.json({ success: true, message: 'تم تحديث طلب الاحتياج بنجاح', workflowStatus });
  } catch (err) {
    console.error('Error updating needs request:', err);
    res.status(500).json({ error: 'خطأ في تحديث طلب الاحتياج: ' + err.message });
  }
};

app.put('/api/needs-requests/:id/comprehensive', authenticateToken, requireRoles('Admin', 'TenderOfficer', 'FinancialAuditor'), handleUpdateNeedsRequest);
app.put('/api/needs-requests/:id', authenticateToken, requireRoles('Admin', 'TenderOfficer', 'FinancialAuditor'), handleUpdateNeedsRequest);

// DELETE: Archive needs request
app.delete('/api/needs-requests/:id', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body || {};
    const existing = await query('SELECT * FROM NeedsRequests WHERE RequestId = @id', { id });
    if (!existing || existing.length === 0) return res.status(404).json({ error: 'الطلب غير موجود' });

    await query("UPDATE NeedsRequests SET IsDeleted = 1, Status = N'مؤرشف' WHERE RequestId = @id", { id });

    // Also record in ArchivedItems (matching schema.sql columns)
    await query(`
      INSERT INTO ArchivedItems (EntityType, EntityId, EntityName, EntityData, DeletedBy, DeletedAt, DeletionReason, IsRestored)
      VALUES (N'NeedsRequest', @id, @entityName, @data, @deletedBy, GETDATE(), @reason, 0)
    `, {
      id: parseInt(id, 10),
      entityName: existing[0].OperationName || `طلب احتياج #${id}`,
      data: JSON.stringify(existing[0]),
      deletedBy: req.user?.FullName || req.user?.Username || 'النظام',
      reason: reason || 'حذف ونقل للأرشيف'
    });

    await logAudit(req, 'أرشفة طلب احتياج', 'NeedsRequests', id, `تم نقل طلب الاحتياج رقم ${id} للأرشيف - السبب: ${reason || 'بدون'}`);
    res.json({ success: true, message: 'تم نقل طلب الاحتياج إلى الأرشيف بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT: Financial review (Step 2 - FinancialAuditor fills financial data)
app.put('/api/needs-requests/:id/financial-review', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { id } = req.params;
    const {
      tenderMethodSelected, estimatedValue, preliminaryReservation, reservationTypeNew,
      initialGuaranteePercent, submittalType, bookletPrice, operationTerms,
      operationItems, constructionDivision, constructionCategory, financialNotes,
      specsAndConditions, fiscalYear
    } = req.body;

    // Compute approval authority
    const authority = getApprovalAuthority(tenderMethodSelected, estimatedValue);

    // Generate operation symbol
    let symbol = '';
    // Note: operationType comes from the existing record
    const existing = await query('SELECT * FROM NeedsRequests WHERE RequestId = @id', { id });
    if (!existing || existing.length === 0) return res.status(404).json({ error: 'الطلب غير موجود' });
    const req_record = existing[0];

    if (req_record.OperationType === 'تعاقدات') {
      if (tenderMethodSelected === 'مناقصة عامة') symbol = 'هـ';
      else if (tenderMethodSelected === 'مناقصة محدودة') symbol = 'هـ م';
      else if (tenderMethodSelected === 'ممارسة عامة') symbol = 'م ع';
      else if (tenderMethodSelected === 'ممارسة محدودة') symbol = 'م ح';
      else if (tenderMethodSelected === 'ممارسة محلية') symbol = 'م م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'ا م';
    } else if (req_record.OperationType === 'توريدات') {
      if (tenderMethodSelected === 'مناقصة عامة') symbol = 'ت';
      else if (tenderMethodSelected === 'مناقصة محدودة') symbol = 'ت م';
      else if (tenderMethodSelected === 'ممارسة عامة') symbol = 'م ت';
      else if (tenderMethodSelected === 'ممارسة محدودة') symbol = 'م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'أ';
    } else if (req_record.OperationType === 'مزادات') {
      if (tenderMethodSelected === 'مزايدة عامة') symbol = 'ز';
      else if (tenderMethodSelected === 'مزايدة محدودة') symbol = 'ز م';
      else if (tenderMethodSelected === 'أمر مباشر') symbol = 'ز أ';
    }

    // Generate sequential operation number for this fiscal year & symbol
    const fy = fiscalYear || req_record.FiscalYear || getCurrentFiscalYear();
    const countRes = await query(
      `SELECT COUNT(*) as cnt FROM NeedsRequests WHERE FinancialOperationSymbol = @symbol AND FiscalYear = @fy AND RequestId != @id`,
      { symbol, fy, id }
    );
    const seq = (countRes[0]?.cnt || 0) + 1;
    const operationNumber = `${seq}/${fy}/${symbol}`;

    await query(`
      UPDATE NeedsRequests SET
        TenderMethodSelected = @tenderMethodSelected,
        EstimatedValue = @estimatedValue,
        PreliminaryReservation = @preliminaryReservation,
        InitialReservation = @preliminaryReservation,
        ReservationTypeNew = @reservationTypeNew,
        InitialGuaranteePercent = @initialGuaranteePercent,
        SubmittalType = @submittalType,
        BookletPrice = @bookletPrice,
        OperationTerms = @operationTerms,
        OperationItems = @operationItems,
        ConstructionDivision = @constructionDivision,
        ConstructionCategory = @constructionCategory,
        FinancialNotes = @financialNotes,
        FinancialOperationNumber = @operationNumber,
        FinancialOperationSymbol = @symbol,
        ApprovalAuthority = @authority,
        WorkflowStatus = N'في انتظار السلطة',
        FinancialReviewedAt = CURRENT_TIMESTAMP,
        FiscalYear = @fy
      WHERE RequestId = @id
    `, {
      tenderMethodSelected, estimatedValue, preliminaryReservation,
      reservationTypeNew: reservationTypeNew || 'جاري',
      initialGuaranteePercent: initialGuaranteePercent || 2,
      submittalType: submittalType || 'مظروفيين',
      bookletPrice: bookletPrice || 0,
      operationTerms: operationTerms || '',
      operationItems: operationItems ? JSON.stringify(operationItems) : '[]',
      constructionDivision: constructionDivision || null,
      constructionCategory: constructionCategory || null,
      financialNotes: financialNotes || '',
      operationNumber, symbol, authority, fy, id
    });

    await logAudit(req, 'مراجعة مالية للطلب', 'NeedsRequests', id,
      `تمت المراجعة المالية لطلب رقم ${id} - رقم العملية: ${operationNumber} - السلطة المختصة: ${authority}`);

    res.json({ success: true, operationNumber, symbol, authority, message: 'تمت المراجعة المالية وأُرسل الطلب لاعتماد السلطة المختصة' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT: Authority approval (Step 3)
app.put('/api/needs-requests/:id/authority-approval', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { id } = req.params;
    const { approved, approvalDate, rejectionReason, reviewedBy } = req.body;

    if (approved) {
      await query(`
        UPDATE NeedsRequests SET
          AuthorityApprovalStatus = N'معتمد',
          AuthorityApprovalDate = @approvalDate,
          WorkflowStatus = N'معتمد',
          Status = N'معلق',
          AuthorityReviewedAt = CURRENT_TIMESTAMP,
          AuthorityReviewedBy = @reviewedBy
        WHERE RequestId = @id
      `, { approvalDate: approvalDate || new Date().toISOString().split('T')[0], reviewedBy: reviewedBy || '', id });

      await logAudit(req, 'اعتماد طلب احتياج', 'NeedsRequests', id,
        `تمت الموافقة على طلب الاحتياج رقم ${id} بتاريخ ${approvalDate} - جاهز للطرح`);

      res.json({ success: true, message: 'تمت الموافقة على الطلب وهو الآن جاهز للطرح' });
    } else {
      await query(`
        UPDATE NeedsRequests SET
          AuthorityApprovalStatus = N'مرفوض',
          AuthorityRejectionReason = @rejectionReason,
          WorkflowStatus = N'مرفوض',
          AuthorityReviewedAt = CURRENT_TIMESTAMP,
          AuthorityReviewedBy = @reviewedBy
        WHERE RequestId = @id
      `, { rejectionReason: rejectionReason || 'لم يتم ذكر السبب', reviewedBy: reviewedBy || '', id });

      await logAudit(req, 'رفض طلب احتياج', 'NeedsRequests', id,
        `تم رفض طلب الاحتياج رقم ${id} - السبب: ${rejectionReason}`);

      res.json({ success: true, message: 'تم رفض الطلب وإعادته للمراجعة' });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// WAREHOUSE INVENTORY & INQUIRIES
// ============================================================================

app.get('/api/warehouse/inventory', authenticateToken, async (req, res) => {
  try {
    const { search } = req.query;
    let sql = 'SELECT * FROM WarehouseInventory WHERE IsActive = 1';
    const params = {};
    if (search) {
      sql += ' AND (ProductName LIKE @search OR ProductCode LIKE @search)';
      params.search = `%${search}%`;
    }
    sql += ' ORDER BY ProductName ASC';
    const products = await query(sql, params);
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/warehouse/inventory', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const productName = String(req.body?.productName || '').trim();
    const productCode = req.body?.productCode ? String(req.body.productCode).trim() : null;
    const { categoryId, unit, currentStock, minimumStock, location } = req.body || {};

    if (!productName) {
      return res.status(400).json({ error: 'اسم الصنف مطلوب' });
    }
    if (Number(currentStock || 0) < 0 || Number(minimumStock || 0) < 0) {
      return res.status(400).json({ error: 'الرصيد والحد الأدنى لا يمكن أن يكونا بالسالب' });
    }
    const dupProd = await query(
      `SELECT ProductId FROM WarehouseInventory
       WHERE LOWER(LTRIM(RTRIM(ProductName))) = LOWER(@productName)
          OR (@productCode IS NOT NULL AND LTRIM(RTRIM(ProductCode)) = @productCode)`,
      { productName, productCode }
    );
    if (dupProd && dupProd.length > 0) {
      return res.status(409).json({ error: `الصنف (${productName}) أو كوده مسجل مسبقاً في المخزن — لا يمكن تكراره.` });
    }

    await query(`
      INSERT INTO WarehouseInventory (ProductName, ProductCode, CategoryId, Unit, CurrentStock, MinimumStock, Location)
      VALUES (@productName, @productCode, @categoryId, @unit, @currentStock, @minimumStock, @location)
    `, { productName, productCode, categoryId: categoryId || null, unit: unit || 'عدد', currentStock: Number(currentStock || 0), minimumStock: Number(minimumStock || 0), location: location || null });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/warehouse/inquiry', authenticateToken, async (req, res) => {
  try {
    const { requestId, inquiryText } = req.body;
    await query(`
      INSERT INTO WarehouseInquiries (RequestId, InquiryText) VALUES (@requestId, @inquiryText)
    `, { requestId, inquiryText });
    // Mark request as warehouse query sent
    await query(`UPDATE NeedsRequests SET WarehouseQuerySent = 1 WHERE RequestId = @requestId`, { requestId });
    await logAudit(req, 'إرسال استفسار مخازن', 'WarehouseInquiries', requestId, `تم إرسال استفسار للمخازن عن طلب رقم ${requestId}`);
    res.json({ success: true, message: 'تم إرسال الاستفسار لإدارة المخازن' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/warehouse/inquiries', authenticateToken, async (req, res) => {
  try {
    const { requestId } = req.query;
    let sql = 'SELECT * FROM WarehouseInquiries';
    const params = {};
    if (requestId) { sql += ' WHERE RequestId = @requestId'; params.requestId = requestId; }
    sql += ' ORDER BY SentAt DESC';
    res.json(await query(sql, params));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Warehouse manager responds to inquiry
app.put('/api/warehouse/inquiry/:id/respond', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { responseText, responseStatus } = req.body;
    await query(`
      UPDATE WarehouseInquiries SET
        ResponseText = @responseText,
        ResponseStatus = @responseStatus,
        RespondedAt = CURRENT_TIMESTAMP,
        RespondedBy = @respondedBy
      WHERE InquiryId = @id
    `, { responseText, responseStatus, respondedBy: req.user?.Username || 'مسؤول المخازن', id });
    // Update request warehouse balance field
    const inq = await query('SELECT RequestId FROM WarehouseInquiries WHERE InquiryId = @id', { id });
    if (inq && inq.length > 0) {
      await query(`UPDATE NeedsRequests SET WarehouseQueryResponse = @responseText WHERE RequestId = @requestId`,
        { responseText, requestId: inq[0].RequestId });
    }
    await logAudit(req, 'رد على استفسار مخازن', 'WarehouseInquiries', id, `تم الرد على الاستفسار: ${responseStatus}`);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// CONTRACTOR GROUPS (9 GROUPS)
// ============================================================================

app.get('/api/contractor-groups', authenticateToken, async (req, res) => {
  try {
    const groups = await query('SELECT * FROM ContractorGroups WHERE IsActive = 1 ORDER BY GroupId ASC', {});
    // For each group, get member count
    for (let g of groups) {
      const countRes = await query('SELECT COUNT(*) as cnt FROM ContractorGroupMembers WHERE GroupId = @gid', { gid: g.GroupId });
      g.MemberCount = countRes[0]?.cnt || 0;
    }
    res.json(groups);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/contractor-groups/:id/members', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const members = await query(`
      SELECT cgm.*, v.CompanyName, v.Phone, v.Email, v.TaxCardNo, v.Address, v.IsBlacklisted
      FROM ContractorGroupMembers cgm
      LEFT JOIN Vendors v ON cgm.VendorId = v.VendorId
      WHERE cgm.GroupId = @id
      ORDER BY cgm.MemberId ASC
    `, { id });
    res.json(members);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/contractor-groups', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const groupName = String(req.body?.groupName || '').trim();
    const { groupDescription, workScope } = req.body || {};
    if (!groupName) {
      return res.status(400).json({ error: 'اسم المجموعة مطلوب' });
    }
    const dupGroup = await query(
      'SELECT GroupId FROM ContractorGroups WHERE LOWER(LTRIM(RTRIM(GroupName))) = LOWER(@groupName)',
      { groupName }
    );
    if (dupGroup && dupGroup.length > 0) {
      return res.status(409).json({ error: `المجموعة (${groupName}) موجودة بالفعل — لا يمكن تكرارها.` });
    }
    const result = await query(`
      INSERT INTO ContractorGroups (GroupName, GroupDescription, WorkScope) VALUES (@groupName, @groupDescription, @workScope)
    `, { groupName, groupDescription: groupDescription || '', workScope: workScope || '' });
    res.json({ success: true, groupId: result.lastID });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/contractor-groups/:id/members', authenticateToken, requireRoles('Admin', 'VendorManager'), async (req, res) => {
  try {
    const { id } = req.params;
    const { vendorId, isFederationMember, certificates, notes } = req.body || {};
    if (!vendorId) {
      return res.status(400).json({ error: 'يجب اختيار المورد أو المقاول' });
    }
    const dupMem = await query(
      'SELECT MemberId FROM ContractorGroupMembers WHERE GroupId = @id AND VendorId = @vendorId',
      { id: parseInt(id, 10), vendorId: parseInt(vendorId, 10) }
    );
    if (dupMem && dupMem.length > 0) {
      return res.status(409).json({ error: 'هذا المقاول مسجل بالفعل في هذه المجموعة — لا يمكن إضافته مرتين.' });
    }
    await query(`
      INSERT INTO ContractorGroupMembers (GroupId, VendorId, IsFederationMember, Certificates, Notes)
      VALUES (@id, @vendorId, @isFederationMember, @certificates, @notes)
    `, { id: parseInt(id, 10), vendorId: parseInt(vendorId, 10), isFederationMember: isFederationMember ? 1 : 0, certificates: certificates || '', notes: notes || '' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// SEND TENDER INVITATION EMAILS (simulation)
// ============================================================================

app.post('/api/tenders/send-invitations', authenticateToken, requireRoles('Admin', 'TenderOfficer'), async (req, res) => {
  try {
    const { tenderId, vendorIds, invitationType, tenderDetails } = req.body;
    // Log the invitation sending (actual email sending would require nodemailer)
    const sent = [];
    for (const vid of vendorIds) {
      const vendor = await query('SELECT CompanyName, Email, Phone FROM Vendors WHERE VendorId = @vid', { vid });
      if (vendor && vendor.length > 0) {
        sent.push({ vendorId: vid, companyName: vendor[0].CompanyName, email: vendor[0].Email });
      }
    }
    await logAudit(req, 'إرسال دعوات مناقصة', 'Tenders', tenderId,
      `تم إرسال ${sent.length} دعوة ${invitationType === 'general' ? 'عامة' : 'محدودة'} لمناقصة رقم ${tenderId}`);
    res.json({ success: true, sentCount: sent.length, recipients: sent, message: `تم إرسال الدعوات لـ ${sent.length} مورد/مقاول` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// SUB-FILE DISTRIBUTION ROUTES
// ============================================================================

// Get all distributions (with optional tenderId filter)
app.get('/api/sub-files', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.query;
    let rows;
    if (tenderId) {
      rows = await query(`
        SELECT sfd.*, t.TenderNumber, t.TenderMethod, t.CalculatedBookletPrice,
               t.EnvelopeOpeningDate, t.InitialGuaranteeAmount,
               nr.RequestingDepartment, nr.EstimatedValue, nr.OperationDuration,
               nr.SpecsAndConditions, nr.ConstructionDivision, nr.ConstructionCategory,
               nr.PreliminaryReservation, nr.ReservationTypeNew, nr.FinancialFiscalYear,
               nr.FinancialOperationNumber, nr.FinancialOperationSymbol,
               nr.ApprovalAuthority, nr.AuthorityApprovalDate,
               nr.OperationItems, nr.OperationTerms, nr.BookletPrice
        FROM SubFileDistributions sfd
        LEFT JOIN Tenders t ON sfd.TenderId = t.TenderId
        LEFT JOIN NeedsRequests nr ON sfd.RequestId = nr.RequestId
        WHERE sfd.TenderId = @tenderId
        ORDER BY sfd.IssuedAt DESC
      `, { tenderId: parseInt(tenderId) });
    } else {
      rows = await query(`
        SELECT sfd.*, t.TenderNumber, t.TenderMethod
        FROM SubFileDistributions sfd
        LEFT JOIN Tenders t ON sfd.TenderId = t.TenderId
        ORDER BY sfd.IssuedAt DESC
      `, {});
    }
    res.json(rows || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get single distribution with deliveries + notifications
app.get('/api/sub-files/:id', authenticateToken, async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const [dist] = await query(`
      SELECT sfd.*, t.TenderNumber, t.TenderMethod, t.CalculatedBookletPrice,
             t.EnvelopeOpeningDate, t.InitialGuaranteeAmount,
             nr.RequestingDepartment, nr.EstimatedValue, nr.OperationDuration,
             nr.SpecsAndConditions, nr.ConstructionDivision, nr.ConstructionCategory,
             nr.PreliminaryReservation, nr.ReservationTypeNew,
             nr.FinancialOperationNumber, nr.FinancialOperationSymbol,
             nr.ApprovalAuthority, nr.AuthorityApprovalDate,
             nr.OperationItems, nr.OperationTerms, nr.BookletPrice
      FROM SubFileDistributions sfd
      LEFT JOIN Tenders t ON sfd.TenderId = t.TenderId
      LEFT JOIN NeedsRequests nr ON sfd.RequestId = nr.RequestId
      WHERE sfd.DistributionId = @id
    `, { id });
    if (!dist) return res.status(404).json({ error: 'Distribution not found' });

    const deliveries = await query(
      'SELECT * FROM SubFileDeliveries WHERE DistributionId = @id ORDER BY DeliveredAt',
      { id }
    );
    const notifications = await query(
      'SELECT * FROM SubFileNotifications WHERE DistributionId = @id ORDER BY SentAt DESC',
      { id }
    );
    res.json({ ...dist, deliveries, notifications });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Issue new sub-file distribution for a tender
app.post('/api/sub-files/issue', authenticateToken, requireRoles('Admin', 'TenderOfficer', 'FinancialAuditor'), async (req, res) => {
  try {
    const { tenderId, requestId, issuedBy, notes } = req.body;
    if (!tenderId) return res.status(400).json({ error: 'tenderId مطلوب' });

    // Get tender + request data
    const [tender] = await query('SELECT * FROM Tenders WHERE TenderId = @tid', { tid: parseInt(tenderId) });
    if (!tender) return res.status(404).json({ error: 'العملية غير موجودة' });

    const [nr] = requestId
      ? await query('SELECT * FROM NeedsRequests WHERE RequestId = @rid', { rid: parseInt(requestId) })
      : [{}];

    // Auto-generate documents package metadata
    const docPackage = JSON.stringify({
      approvalDoc: 'موافقة الطرح ✓',
      vendorOffers: 'عروض الموردين ✓',
      envelopeOpeningRecord: 'محضر فض المظاريف ✓',
      clarificationSheet: 'كشف التفريغ ✓',
      awardingRecord: 'محضر البت والإسناد ✓',
      budgetReservation: 'حجز الميزانية ✓',
      acceptanceNotices: 'إخطارات القبول ✓',
      supplyOrder: (nr?.OperationType === 'توريدات') ? 'أمر التوريد ✓' : null,
      contractOrder: (nr?.OperationType === 'تعاقدات') ? 'أمر التعاقد ✓' : null,
    });

    const result = await query(`
      INSERT INTO SubFileDistributions
        (TenderId, RequestId, OperationName, OperationType, OperationNumber, IssuedBy, Notes, DocumentsPackage)
      VALUES
        (@tenderId, @requestId, @operationName, @operationType, @operationNumber, @issuedBy, @notes, @docPackage)
    `, {
      tenderId: parseInt(tenderId),
      requestId: requestId ? parseInt(requestId) : null,
      operationName: tender.OperationName || nr?.OperationName || 'بدون اسم',
      operationType: nr?.OperationType || 'تعاقدات',
      operationNumber: tender.TenderNumber || '',
      issuedBy: issuedBy || 'النظام',
      notes: notes || '',
      docPackage
    });

    const distId = result.lastID;

    // Auto-create 4 delivery forms
    const operationType = nr?.OperationType || 'تعاقدات';
    const targets = [
      { target: 'المخازن العامة', form: 'نموذج تسليم للمخازن العامة' },
      ...(operationType === 'تعاقدات' ? [{ target: 'قطاع المشروعات', form: 'نموذج تسليم لقطاع المشروعات' }] : []),
      { target: 'التنسيق الخارجي والتسويات المالية', form: 'نموذج تسليم للتنسيق الخارجي والتسويات المالية' },
      { target: 'إدارة الاحتياجات ومتابعة المخزون', form: 'نموذج تسليم لإدارة الاحتياجات ومتابعة المخزون' },
    ];

    for (const t of targets) {
      await query(`
        INSERT INTO SubFileDeliveries (DistributionId, DeliveryTarget, DeliveryForm)
        VALUES (@distId, @target, @form)
      `, { distId, target: t.target, form: t.form });
    }

    // Update tender to mark it has distribution
    await query(
      'UPDATE Tenders SET HasSubFileDistribution = 1, SubFileDistributionId = @distId WHERE TenderId = @tid',
      { distId, tid: parseInt(tenderId) }
    );

    await logAudit(req, 'إصدار ملفات فرعية', 'SubFileDistributions', distId,
      `تم إصدار وتوزيع الملفات الفرعية للعملية رقم ${tender.TenderNumber}`);

    res.json({ success: true, distributionId: distId, message: 'تم إصدار وتوزيع الملفات الفرعية بنجاح' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Add attachment (warehouse addition OR final guarantee receipt)
app.put('/api/sub-files/:id/attachment', authenticateToken, requireRoles('Admin', 'TenderOfficer', 'FinancialAuditor'), async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { attachmentType, value, date, notes } = req.body;

    let updateSql = '';
    let notifMsg = '';

    if (attachmentType === 'warehouse') {
      updateSql = `UPDATE SubFileDistributions
        SET HasWarehouseAddition = 1, WarehouseAdditionNo = @val, WarehouseAdditionDate = @dt
        WHERE DistributionId = @id`;
      notifMsg = `تم إضافة إضافة مخزنية رقم ${value} بتاريخ ${date}`;
    } else if (attachmentType === 'guarantee') {
      updateSql = `UPDATE SubFileDistributions
        SET HasFinalGuaranteeReceipt = 1, FinalGuaranteeReceipt = @val, FinalGuaranteeReceivedAt = @dt
        WHERE DistributionId = @id`;
      notifMsg = `تم استلام إيصال التأمين النهائي رقم ${value} بتاريخ ${date}`;
    } else {
      return res.status(400).json({ error: 'نوع المرفق غير صحيح' });
    }

    await query(updateSql, { val: value, dt: date, id });

    // Auto-send completion notifications to all departments
    const departments = [
      'المخازن العامة',
      'قطاع المشروعات',
      'التنسيق الخارجي والتسويات المالية',
      'إدارة الاحتياجات ومتابعة المخزون'
    ];
    for (const dept of departments) {
      await query(`
        INSERT INTO SubFileNotifications (DistributionId, NotificationType, TargetDepartment, Message)
        VALUES (@distId, @type, @dept, @msg)
      `, {
        distId: id,
        type: attachmentType === 'warehouse' ? 'إضافة مخزنية' : 'إيصال تأمين نهائي',
        dept,
        msg: notifMsg + (notes ? ` — ملاحظة: ${notes}` : '')
      });
    }

    await logAudit(req, 'إضافة مرفق ملف فرعي', 'SubFileDistributions', id, notifMsg);
    res.json({ success: true, message: notifMsg + ' — تم إرسال إشعارات الاستكمال لجميع الإدارات' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Mark notification as read
app.put('/api/sub-files/notifications/:nid/read', authenticateToken, async (req, res) => {
  try {
    await query('UPDATE SubFileNotifications SET IsRead = 1 WHERE NotificationId = @nid', { nid: parseInt(req.params.nid) });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all distributions list (for dashboard/listing)
app.get('/api/sub-files/list/all', authenticateToken, async (req, res) => {
  try {
    const rows = await query(`
      SELECT sfd.DistributionId, sfd.OperationName, sfd.OperationType, sfd.OperationNumber,
             sfd.IssuedAt, sfd.IssuedBy, sfd.Status, sfd.HasFinalGuaranteeReceipt,
             sfd.HasWarehouseAddition, t.TenderNumber, t.TenderMethod
      FROM SubFileDistributions sfd
      LEFT JOIN Tenders t ON sfd.TenderId = t.TenderId
      ORDER BY sfd.IssuedAt DESC
    `, {});
    res.json(rows || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// ACCOUNTING ENTRIES & GUARANTEES (القيود المحاسبية والتأمينات)
// ============================================================================

// Get tenders that have awarding (for the page dropdown)
app.get('/api/guarantees/awarded-tenders', authenticateToken, async (req, res) => {
  try {
    const rows = await query(`
      SELECT DISTINCT t.TenderId, t.TenderNumber, t.TenderName, t.Status,
             a.AwardingId, a.AwardedAmount, a.VendorId as WinnerVendorId,
             v.CompanyName as WinnerCompanyName,
             a.FinalGuaranteeAmount, a.FinalGuaranteeStatus, a.TotalDeductions, a.NetAwardAmount
      FROM Tenders t
      INNER JOIN Awardings a ON t.TenderId = a.TenderId
      LEFT JOIN Vendors v ON a.VendorId = v.VendorId
      ORDER BY t.TenderId DESC
    `, {});
    res.json(rows || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all bid submissions for a tender (with vendor info & guarantee status)
app.get('/api/guarantees/tender/:tenderId/bids', authenticateToken, async (req, res) => {
  try {
    const tenderId = parseInt(req.params.tenderId);
    const bids = await query(`
      SELECT bs.SubmissionId, bs.VendorId, bs.InitialInsuranceAmount, bs.InitialInsuranceStatus,
             bs.GuaranteePaymentMethod, bs.ReceiptNumber, bs.CheckNumber, bs.BankName,
             bs.GuaranteeLetterNo, bs.FinancialTotalAmount, bs.FinalRank, bs.TechnicalStatus,
             v.CompanyName, v.Phone, v.Email
      FROM BidSubmissions bs
      LEFT JOIN Vendors v ON bs.VendorId = v.VendorId
      WHERE bs.TenderId = @tenderId AND (bs.IsDeleted = 0 OR bs.IsDeleted IS NULL)
      ORDER BY bs.FinalRank ASC
    `, { tenderId });

    // Check awarding to know who won
    const [awarding] = await query('SELECT VendorId as WinnerVendorId FROM Awardings WHERE TenderId = @tid', { tid: tenderId });

    // Get existing guarantee transactions
    const gTrans = await query('SELECT * FROM GuaranteeTransactions WHERE TenderId = @tid', { tid: tenderId });

    res.json({
      bids: bids || [],
      winnerVendorId: awarding?.WinnerVendorId || null,
      guaranteeTransactions: gTrans || []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Process guarantee refund for LOSING vendors (رد التأمين الابتدائي للمرفوضين)
app.post('/api/guarantees/refund-losers', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { tenderId, loserVendorIds, processedBy, stampDeductionPercent, adminFeePercent } = req.body;
    if (!tenderId || !loserVendorIds?.length) return res.status(400).json({ error: 'بيانات ناقصة' });

    const results = [];
    for (const vendorId of loserVendorIds) {
      // Get bid data
      const [bid] = await query(`
        SELECT SubmissionId, InitialInsuranceAmount, GuaranteePaymentMethod
        FROM BidSubmissions WHERE TenderId = @tid AND VendorId = @vid AND (IsDeleted = 0 OR IsDeleted IS NULL)
      `, { tid: parseInt(tenderId), vid: parseInt(vendorId) });

      if (!bid) continue;

      const originalAmount = bid.InitialInsuranceAmount || 0;
      const stampDeduction = Math.round((originalAmount * (stampDeductionPercent || 0)) / 100 * 100) / 100;
      const adminFee = Math.round((originalAmount * (adminFeePercent || 0)) / 100 * 100) / 100;
      const netRefund = Math.round((originalAmount - stampDeduction - adminFee) * 100) / 100;

      // Generate voucher number
      const countRes = await query('SELECT COUNT(*) as cnt FROM GuaranteeTransactions', {});
      const voucherNo = `GR-${new Date().getFullYear()}-${(countRes[0]?.cnt || 0) + 1}`;

      // Create guarantee transaction
      await query(`
        INSERT INTO GuaranteeTransactions
          (TenderId, VendorId, SubmissionId, TransactionType, OriginalAmount, DeductedStamps, DeductedAdminFees, NetRefundAmount, VoucherNumber, Status, ProcessedAt, ProcessedBy)
        VALUES
          (@tid, @vid, @sid, @type, @orig, @stamps, @admin, @net, @voucher, @status, CURRENT_TIMESTAMP, @processedBy)
      `, {
        tid: parseInt(tenderId), vid: parseInt(vendorId), sid: bid.SubmissionId,
        type: 'رد تأمين ابتدائي', orig: originalAmount, stamps: stampDeduction,
        admin: adminFee, net: netRefund, voucher: voucherNo, status: 'تم الصرف', processedBy: processedBy || 'النظام'
      });

      // Create accounting entry (journal entry)
      // من حـ/ حسابات دائنة أخرى - تأمين ابتدائي  إلى حـ/ حسابات جارية بالبنوك
      await query(`
        INSERT INTO FinancialTransactions
          (TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName, CreditAccountCode, CreditAccountName, Amount, VoucherNumber, TransactionDate, Notes)
        VALUES
          (@tid, @vid, @type, @dCode, @dName, @cCode, @cName, @amount, @voucher, date('now'), @notes)
      `, {
        tid: parseInt(tenderId), vid: parseInt(vendorId),
        type: 'رد تأمين ابتدائي',
        dCode: '3301', dName: 'حسابات دائنة أخرى - تأمين ابتدائي',
        cCode: '1201', cName: 'حسابات جارية بالبنوك / الخزينة',
        amount: netRefund, voucher: voucherNo,
        notes: `رد تأمين ابتدائي - المبلغ الأصلي: ${originalAmount} - خصم دمغات: ${stampDeduction} - مصاريف إدارية: ${adminFee} - صافي الرد: ${netRefund}`
      });

      // Update bid submission status
      await query('UPDATE BidSubmissions SET InitialInsuranceStatus = @status WHERE SubmissionId = @sid', {
        status: 'تم رد التأمين', sid: bid.SubmissionId
      });

      results.push({ vendorId, voucherNo, originalAmount, stampDeduction, adminFee, netRefund });
    }

    await logAudit(req, 'رد تأمينات ابتدائية', 'GuaranteeTransactions', tenderId,
      `تم رد التأمين الابتدائي لـ ${results.length} مورد/مقاول بقيمة إجمالية ${results.reduce((s, r) => s + r.netRefund, 0)} ج.م`);

    res.json({ success: true, processed: results, message: `تم رد التأمين الابتدائي لـ ${results.length} مورد/مقاول وإنشاء القيود المحاسبية` });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Process winner guarantee conversion (تحويل التأمين الابتدائي لنهائي للفائز)
app.post('/api/guarantees/convert-winner', authenticateToken, requireRoles('Admin', 'FinancialAuditor'), async (req, res) => {
  try {
    const { tenderId, winnerVendorId, processedBy, awardedAmount } = req.body;
    if (!tenderId || !winnerVendorId) return res.status(400).json({ error: 'بيانات ناقصة' });

    // Get winner bid
    const [bid] = await query(`
      SELECT SubmissionId, InitialInsuranceAmount, GuaranteePaymentMethod
      FROM BidSubmissions WHERE TenderId = @tid AND VendorId = @vid AND (IsDeleted = 0 OR IsDeleted IS NULL)
    `, { tid: parseInt(tenderId), vid: parseInt(winnerVendorId) });

    if (!bid) return res.status(404).json({ error: 'لم يتم العثور على عطاء الفائز' });

    const initialAmount = bid.InitialInsuranceAmount || 0;
    // Final guarantee = 5% of awarded amount (standard)
    const finalGuaranteeAmount = awardedAmount ? Math.round(awardedAmount * 0.05 * 100) / 100 : initialAmount;
    const difference = finalGuaranteeAmount - initialAmount;

    const countRes = await query('SELECT COUNT(*) as cnt FROM GuaranteeTransactions', {});
    const voucherNo = `GC-${new Date().getFullYear()}-${(countRes[0]?.cnt || 0) + 1}`;

    // Create guarantee transaction
    await query(`
      INSERT INTO GuaranteeTransactions
        (TenderId, VendorId, SubmissionId, TransactionType, OriginalAmount, ConvertedToFinal, FinalGuaranteeAmount, VoucherNumber, Status, ProcessedAt, ProcessedBy, Notes)
      VALUES
        (@tid, @vid, @sid, @type, @orig, 1, @finalAmt, @voucher, @status, CURRENT_TIMESTAMP, @processedBy, @notes)
    `, {
      tid: parseInt(tenderId), vid: parseInt(winnerVendorId), sid: bid.SubmissionId,
      type: 'تحويل تأمين ابتدائي لنهائي', orig: initialAmount, finalAmt: finalGuaranteeAmount,
      voucher: voucherNo, status: 'تم التحويل', processedBy: processedBy || 'النظام',
      notes: difference > 0 ? `يلزم سداد فرق ${difference} ج.م لاستكمال التأمين النهائي` : 'التأمين الابتدائي يغطي التأمين النهائي'
    });

    // Create accounting entry for conversion
    await query(`
      INSERT INTO FinancialTransactions
        (TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName, CreditAccountCode, CreditAccountName, Amount, VoucherNumber, TransactionDate, Notes)
      VALUES
        (@tid, @vid, @type, @dCode, @dName, @cCode, @cName, @amount, @voucher, date('now'), @notes)
    `, {
      tid: parseInt(tenderId), vid: parseInt(winnerVendorId),
      type: 'تحويل تأمين لنهائي',
      dCode: '3301', dName: 'حسابات دائنة أخرى - تأمين ابتدائي',
      cCode: '3302', cName: 'حسابات دائنة أخرى - تأمين نهائي',
      amount: initialAmount, voucher: voucherNo,
      notes: `تحويل تأمين ابتدائي ${initialAmount} ج.م لتأمين نهائي ${finalGuaranteeAmount} ج.م — الفرق: ${difference} ج.م`
    });

    // Update bid submission
    await query('UPDATE BidSubmissions SET InitialInsuranceStatus = @status WHERE SubmissionId = @sid', {
      status: 'محوَّل لتأمين نهائي', sid: bid.SubmissionId
    });

    // Update awarding
    await query(`
      UPDATE Awardings SET FinalGuaranteeStatus = @status, FinalGuaranteeAmount = @amt WHERE TenderId = @tid
    `, { status: 'تم التحويل من التأمين الابتدائي', amt: finalGuaranteeAmount, tid: parseInt(tenderId) });

    // Auto-refund all OTHER (losing) bids for this tender
    const losers = await query(`
      SELECT VendorId FROM BidSubmissions
      WHERE TenderId = @tid AND VendorId != @wid AND (IsDeleted = 0 OR IsDeleted IS NULL)
        AND (InitialInsuranceStatus IS NULL OR InitialInsuranceStatus NOT IN ('تم رد التأمين', 'محوَّل لتأمين نهائي'))
        AND InitialInsuranceAmount > 0
    `, { tid: parseInt(tenderId), wid: parseInt(winnerVendorId) });

    let autoRefunded = 0;
    for (const loser of (losers || [])) {
      const [loserBid] = await query(`
        SELECT SubmissionId, InitialInsuranceAmount FROM BidSubmissions
        WHERE TenderId = @tid AND VendorId = @vid AND (IsDeleted = 0 OR IsDeleted IS NULL)
      `, { tid: parseInt(tenderId), vid: loser.VendorId });

      if (!loserBid) continue;

      const loserAmount = loserBid.InitialInsuranceAmount || 0;
      const countRes2 = await query('SELECT COUNT(*) as cnt FROM GuaranteeTransactions', {});
      const loserVoucher = `GR-${new Date().getFullYear()}-${(countRes2[0]?.cnt || 0) + 1}`;

      await query(`
        INSERT INTO GuaranteeTransactions
          (TenderId, VendorId, SubmissionId, TransactionType, OriginalAmount, NetRefundAmount, VoucherNumber, Status, ProcessedAt, ProcessedBy)
        VALUES
          (@tid, @vid, @sid, @type, @orig, @net, @voucher, @status, CURRENT_TIMESTAMP, @processedBy)
      `, {
        tid: parseInt(tenderId), vid: loser.VendorId, sid: loserBid.SubmissionId,
        type: 'رد تأمين ابتدائي (تلقائي)', orig: loserAmount, net: loserAmount,
        voucher: loserVoucher, status: 'تم الصرف', processedBy: 'النظام (تلقائي)'
      });

      await query(`
        INSERT INTO FinancialTransactions
          (TenderId, VendorId, TransactionType, DebitAccountCode, DebitAccountName, CreditAccountCode, CreditAccountName, Amount, VoucherNumber, TransactionDate, Notes)
        VALUES
          (@tid, @vid, @type, @dCode, @dName, @cCode, @cName, @amount, @voucher, date('now'), @notes)
      `, {
        tid: parseInt(tenderId), vid: loser.VendorId,
        type: 'رد تأمين ابتدائي',
        dCode: '3301', dName: 'حسابات دائنة أخرى - تأمين ابتدائي',
        cCode: '1201', cName: 'حسابات جارية بالبنوك / الخزينة',
        amount: loserAmount, voucher: loserVoucher,
        notes: `رد تأمين ابتدائي تلقائي بعد ترسية العملية على مورد آخر`
      });

      await query('UPDATE BidSubmissions SET InitialInsuranceStatus = @status WHERE SubmissionId = @sid', {
        status: 'تم رد التأمين', sid: loserBid.SubmissionId
      });

      autoRefunded++;
    }

    await logAudit(req, 'تحويل تأمين ابتدائي لنهائي', 'GuaranteeTransactions', tenderId,
      `تم تحويل تأمين الفائز ${initialAmount} ج.م لنهائي ${finalGuaranteeAmount} ج.م + رد تأمين ${autoRefunded} مورد تلقائياً`);

    res.json({
      success: true,
      voucherNo,
      initialAmount,
      finalGuaranteeAmount,
      difference,
      autoRefundedCount: autoRefunded,
      message: `تم تحويل التأمين للنهائي + رد تأمين ${autoRefunded} مورد/مقاول خاسر تلقائياً`
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all guarantee transactions (with filtering)
app.get('/api/guarantees/transactions', authenticateToken, async (req, res) => {
  try {
    const { tenderId } = req.query;
    let sqlStr = `
      SELECT gt.*, v.CompanyName, t.TenderNumber, t.TenderName
      FROM GuaranteeTransactions gt
      LEFT JOIN Vendors v ON gt.VendorId = v.VendorId
      LEFT JOIN Tenders t ON gt.TenderId = t.TenderId
    `;
    const params = {};
    if (tenderId) {
      sqlStr += ' WHERE gt.TenderId = @tid';
      params.tid = parseInt(tenderId);
    }
    sqlStr += ' ORDER BY gt.CreatedAt DESC';
    const rows = await query(sqlStr, params);
    res.json(rows || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get accounting entries summary for a tender
app.get('/api/guarantees/accounting/:tenderId', authenticateToken, async (req, res) => {
  try {
    const tid = parseInt(req.params.tenderId);
    const entries = await query(`
      SELECT ft.*, v.CompanyName
      FROM FinancialTransactions ft
      LEFT JOIN Vendors v ON ft.VendorId = v.VendorId
      WHERE ft.TenderId = @tid AND ft.TransactionType IN ('رد تأمين ابتدائي', 'تحويل تأمين لنهائي')
      ORDER BY ft.CreatedAt DESC
    `, { tid });
    res.json(entries || []);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// System Health Endpoint (IT Only)
app.get('/api/system/health', authenticateToken, requireRoles('IT'), async (req, res) => {
  try {
    const tables = [
      { key: 'Users', label: 'المستخدمين' },
      { key: 'NeedsRequests', label: 'طلبات الاحتياج' },
      { key: 'Tenders', label: 'العمليات المطروحة' },
      { key: 'BidSubmissions', label: 'العطاءات' },
      { key: 'Awardings', label: 'أوامر الإسناد' },
      { key: 'Vendors', label: 'الموردين والمقاولين' },
      { key: 'ArchivedItems', label: 'الأرشيف' },
      { key: 'AuditLogs', label: 'سجل الحركة' },
    ];
    const counts = [];
    for (const t of tables) {
      try {
        const rows = await query(`SELECT COUNT(*) AS cnt FROM ${t.key}`);
        counts.push({ table: t.key, label: t.label, count: rows[0]?.cnt || 0 });
      } catch {
        counts.push({ table: t.key, label: t.label, count: null });
      }
    }
    const mem = process.memoryUsage();
    res.json({
      status: 'ok',
      dbConnected: true,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMB: Math.round(mem.rss / 1024 / 1024),
      nodeVersion: process.version,
      timestamp: new Date().toISOString(),
      tables: counts
    });
  } catch (err) {
    res.status(500).json({ status: 'error', dbConnected: false, error: err.message });
  }
});

// ============================================================================
// ROLE-BASED SMART NOTIFICATIONS
// ============================================================================
app.get('/api/notifications', authenticateToken, async (req, res) => {
  try {
    const role = req.user?.Role || 'Admin';
    const isAdminOrIT = role === 'Admin' || role === 'IT';
    const isIT = role === 'IT';
    const items = [];

    const safeQuery = async (sqlText) => {
      try {
        return await query(sqlText);
      } catch (e) {
        return [];
      }
    };

    // 1. TenderOfficer, Admin & IT: Needs requests approved & ready for tendering
    if (isAdminOrIT || role === 'TenderOfficer') {
      const readyRequests = await safeQuery(`
        SELECT TOP 8 RequestId, OperationName, RequestingDepartment, FiscalYear, CreatedAt
        FROM NeedsRequests
        WHERE IsDeleted = 0
          AND (WorkflowStatus = N'معتمد' OR AuthorityApprovalStatus = N'معتمد')
          AND ISNULL(WorkflowStatus, N'') <> N'مرفوض'
          AND ISNULL(AuthorityApprovalStatus, N'') <> N'مرفوض'
          AND ISNULL(Status, N'') <> N'مطروح'
          AND ISNULL(Status, N'') <> N'مؤرشف'
        ORDER BY RequestId DESC
      `);

      for (const r of readyRequests) {
        items.push({
          id: `req-ready-${r.RequestId}`,
          title: `طلب احتياج معتمد وجاهز للطرح`,
          subtitle: `${r.OperationName} — ${r.RequestingDepartment || 'جهة غير محددة'}`,
          category: 'الطرح',
          route: `/tenders?requestId=${r.RequestId}`,
          severity: 'info',
          timestamp: r.CreatedAt || null
        });
      }

      const missingBooklets = await safeQuery(`
        SELECT TOP 5 TenderId, TenderName, TenderNumber, CreatedAt
        FROM Tenders
        WHERE IsDeleted = 0
          AND Status IN (N'مطروح', N'نشط')
          AND (BookletFileName IS NULL OR BookletFileName = N'')
        ORDER BY TenderId DESC
      `);

      for (const t of missingBooklets) {
        items.push({
          id: `tender-nobooklet-${t.TenderId}`,
          title: `عملية مطروحة بدون كراسة شروط مرفوعة`,
          subtitle: `${t.TenderName} (${t.TenderNumber || '#' + t.TenderId})`,
          category: 'الطرح',
          route: `/tenders`,
          severity: 'warning',
          timestamp: t.CreatedAt || null
        });
      }
    }

    // 2. CommitteeMember, Admin & IT: Tenders waiting for envelope opening / evaluation
    if (isAdminOrIT || role === 'CommitteeMember') {
      const openTenders = await safeQuery(`
        SELECT TOP 8 TenderId, TenderName, TenderNumber, OpeningSessionDate, CreatedAt
        FROM Tenders
        WHERE IsDeleted = 0
          AND Status IN (N'مطروح', N'نشط')
        ORDER BY TenderId DESC
      `);

      for (const t of openTenders) {
        items.push({
          id: `tender-open-${t.TenderId}`,
          title: `عملية مطروحة بانتظار فض المظاريف والبت`,
          subtitle: `${t.TenderName}${t.TenderNumber ? ' — رقم ' + t.TenderNumber : ''}`,
          category: 'البت والمظاريف',
          route: `/envelope-opening`,
          severity: 'info',
          timestamp: t.OpeningSessionDate || t.CreatedAt || null
        });
      }
    }

    // 3. FinancialAuditor, Admin & IT: Pending needs requests + evaluated tenders ready for awarding
    if (isAdminOrIT || role === 'FinancialAuditor') {
      const pendingFinance = await safeQuery(`
        SELECT TOP 8 RequestId, OperationName, RequestingDepartment, CreatedAt
        FROM NeedsRequests
        WHERE IsDeleted = 0
          AND ISNULL(WorkflowStatus, N'') NOT IN (N'معتمد', N'مرفوض')
          AND ISNULL(AuthorityApprovalStatus, N'') NOT IN (N'معتمد', N'مرفوض')
          AND ISNULL(Status, N'') NOT IN (N'مطروح', N'مؤرشف')
        ORDER BY RequestId DESC
      `);

      for (const r of pendingFinance) {
        items.push({
          id: `req-pending-${r.RequestId}`,
          title: `طلب احتياج بانتظار المراجعة والاعتماد`,
          subtitle: `${r.OperationName} — ${r.RequestingDepartment || 'جهة غير محددة'}`,
          category: 'الاعتماد المالي',
          route: `/needs-request`,
          severity: 'warning',
          timestamp: r.CreatedAt || null
        });
      }

      const readyAward = await safeQuery(`
        SELECT TOP 8 TenderId, TenderName, TenderNumber, CreatedAt
        FROM Tenders
        WHERE IsDeleted = 0
          AND Status = N'مبتوت'
        ORDER BY TenderId DESC
      `);

      for (const t of readyAward) {
        items.push({
          id: `tender-award-${t.TenderId}`,
          title: `عملية مبتوتة وجاهزة لإصدار أمر الإسناد`,
          subtitle: `${t.TenderName}${t.TenderNumber ? ' — رقم ' + t.TenderNumber : ''}`,
          category: 'الإسناد',
          route: `/awarding`,
          severity: 'success',
          timestamp: t.CreatedAt || null
        });
      }
    }

    // 4. VendorManager, Admin & IT: Blacklisted vendors notice
    if (isAdminOrIT || role === 'VendorManager') {
      const blRows = await safeQuery(`
        SELECT COUNT(*) AS cnt FROM Vendors WHERE IsDeleted = 0 AND IsBlacklisted = 1
      `);
      const blCount = blRows[0]?.cnt || 0;
      if (blCount > 0) {
        items.push({
          id: `vendors-blacklist-${blCount}`,
          title: `تنبيه سجل الشطب`,
          subtitle: `يوجد ${blCount} مورد/مقاول مدرج حالياً في سجل الشطب`,
          category: 'الموردين',
          route: `/vendors`,
          severity: 'warning',
          timestamp: null
        });
      }
    }

    // 5. Auditor, Admin & IT: Awarded operations summary for oversight
    if (isAdminOrIT || role === 'Auditor') {
      const awarded = await safeQuery(`
        SELECT TOP 5 TenderId, TenderName, TenderNumber, CreatedAt
        FROM Tenders
        WHERE IsDeleted = 0 AND Status = N'مسند'
        ORDER BY TenderId DESC
      `);
      for (const t of awarded) {
        items.push({
          id: `tender-awarded-${t.TenderId}`,
          title: `عملية تم إسنادها — متاح مراجعة التقارير`,
          subtitle: `${t.TenderName}${t.TenderNumber ? ' — رقم ' + t.TenderNumber : ''}`,
          category: 'الرقابة والتقارير',
          route: `/reports`,
          severity: 'info',
          timestamp: t.CreatedAt || null
        });
      }
    }

    // 6. IT only: Active archived items count
    if (isIT) {
      const archRows = await safeQuery(`
        SELECT COUNT(*) AS cnt FROM ArchivedItems WHERE IsRestored = 0
      `);
      const archCount = archRows[0]?.cnt || 0;
      if (archCount > 0) {
        items.push({
          id: `archive-active-${archCount}`,
          title: `عناصر في الأرشيف وسلة المحذوفات`,
          subtitle: `يوجد ${archCount} عنصر مؤرشف متاح للاسترجاع بواسطة IT`,
          category: 'IT / الأرشيف',
          route: `/archive`,
          severity: 'info',
          timestamp: null
        });
      }
    }

    // 7. Expiry & Deadline Alerts (tax card, commercial register, final guarantees, opening dates)
    if (isAdminOrIT || role === 'VendorManager') {
      const expiringVendors = await safeQuery(`
        SELECT TOP 5 VendorId, CompanyName, TaxCardExpiry, CommercialRegisterExpiry
        FROM Vendors
        WHERE IsDeleted = 0
          AND (
            (TaxCardExpiry IS NOT NULL AND TaxCardExpiry <= DATEADD(DAY, 30, GETDATE()))
            OR (CommercialRegisterExpiry IS NOT NULL AND CommercialRegisterExpiry <= DATEADD(DAY, 30, GETDATE()))
          )
        ORDER BY COALESCE(TaxCardExpiry, CommercialRegisterExpiry) ASC
      `);
      for (const v of expiringVendors) {
        const expDate = v.TaxCardExpiry || v.CommercialRegisterExpiry;
        items.push({
          id: `vendor-exp-${v.VendorId}`,
          title: `قرب انتهاء مستندات مورد`,
          subtitle: `${v.CompanyName} — البطاقة الضريبية أو السجل التجاري ينتهي قريباً`,
          category: 'استحقاقات الموردين',
          route: `/vendors`,
          severity: 'warning',
          timestamp: expDate || null
        });
      }
    }

    if (isAdminOrIT || role === 'FinancialAuditor') {
      const expiringGuarantees = await safeQuery(`
        SELECT TOP 5 a.AwardId, t.TenderName, a.FinalGuaranteeLetterExpiryDate
        FROM Awardings a
        LEFT JOIN Tenders t ON t.TenderId = a.TenderId
        WHERE a.FinalGuaranteeLetterExpiryDate IS NOT NULL
          AND a.FinalGuaranteeLetterExpiryDate <= DATEADD(DAY, 30, GETDATE())
        ORDER BY a.FinalGuaranteeLetterExpiryDate ASC
      `);
      for (const g of expiringGuarantees) {
        items.push({
          id: `guarantee-exp-${g.AwardId}`,
          title: `قرب انتهاء خطاب ضمان نهائي`,
          subtitle: `${g.TenderName || 'عملية رقم ' + g.AwardId} — يرجى المتابعة والتجديد`,
          category: 'الضمانات',
          route: `/awarding`,
          severity: 'warning',
          timestamp: g.FinalGuaranteeLetterExpiryDate || null
        });
      }
    }

    res.json({
      role,
      totalCount: items.length,
      items: items.slice(0, 20)
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Cross-device notification read state endpoints
app.get('/api/notifications/reads', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.UserId || req.user.userId;
    const rows = await query('SELECT NotifKey FROM UserNotificationReads WHERE UserId = @userId', { userId });
    res.json({ readIds: rows.map(r => r.NotifKey) });
  } catch {
    res.json({ readIds: [] });
  }
});

app.post('/api/notifications/read', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.UserId || req.user.userId;
    const notifKey = String(req.body?.id || '').trim().slice(0, 150);
    if (!notifKey) return res.status(400).json({ error: 'معرف الإشعار مطلوب' });
    await query(`
      IF NOT EXISTS (SELECT 1 FROM UserNotificationReads WHERE UserId = @userId AND NotifKey = @notifKey)
      INSERT INTO UserNotificationReads (UserId, NotifKey) VALUES (@userId, @notifKey)
    `, { userId, notifKey });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/notifications/read-all', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.UserId || req.user.userId;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.slice(0, 100) : [];
    for (const raw of ids) {
      const notifKey = String(raw || '').trim().slice(0, 150);
      if (!notifKey) continue;
      await query(`
        IF NOT EXISTS (SELECT 1 FROM UserNotificationReads WHERE UserId = @userId AND NotifKey = @notifKey)
        INSERT INTO UserNotificationReads (UserId, NotifKey) VALUES (@userId, @notifKey)
      `, { userId, notifKey });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// ROLE-BASED DASHBOARD ANALYTICS & DATA VISUALIZATION
// ============================================================================
app.get('/api/dashboard/analytics', authenticateToken, async (req, res) => {
  try {
    const role = req.user?.Role || 'Admin';
    const isIT = role === 'IT';
    const isAdmin = role === 'Admin' || isIT;

    const safeQuery = async (sqlText) => {
      try {
        return await query(sqlText);
      } catch (e) {
        return [];
      }
    };

    const [
      needsRows,
      tendersRows,
      vendorsRows,
      awardingsRows,
      subsRows,
      auditDailyRows,
      archiveRows
    ] = await Promise.all([
      safeQuery(`
        SELECT RequestId, OperationType, RequestingDepartment,
               ISNULL(EstimatedValue, 0) AS EstimatedValue,
               ISNULL(WorkflowStatus, N'') AS WorkflowStatus,
               ISNULL(AuthorityApprovalStatus, N'') AS AuthorityApprovalStatus,
               ISNULL(Status, N'') AS Status
        FROM NeedsRequests
        WHERE IsDeleted = 0
      `),
      safeQuery(`
        SELECT TenderId, TenderMethod, OperationType,
               ISNULL(EstimatedValue, 0) AS EstimatedValue,
               ISNULL(Status, N'') AS Status
        FROM Tenders
        WHERE IsDeleted = 0
      `),
      safeQuery(`
        SELECT VendorId, VendorType, IsBlacklisted, IsRegistered
        FROM Vendors
        WHERE IsDeleted = 0
      `),
      safeQuery(`
        SELECT AwardId, TenderId, ISNULL(AwardedAmount, 0) AS AwardedAmount
        FROM Awardings
      `),
      safeQuery(`
        SELECT COUNT(*) AS cnt FROM BidSubmissions WHERE IsDeleted = 0
      `),
      isIT ? safeQuery(`
        SELECT TOP 7 CONVERT(VARCHAR(10), Timestamp, 23) AS DayKey, COUNT(*) AS cnt
        FROM AuditLogs
        GROUP BY CONVERT(VARCHAR(10), Timestamp, 23)
        ORDER BY DayKey DESC
      `) : Promise.resolve([]),
      isIT ? safeQuery(`
        SELECT COUNT(*) AS cnt FROM ArchivedItems WHERE IsRestored = 0
      `) : Promise.resolve([])
    ]);

    // Needs request breakdown
    let approvedReady = 0, pending = 0, tenderedReq = 0, rejected = 0;
    let totalEstimatedValue = 0;
    const deptMap = {};
    const typeMap = {};

    for (const r of needsRows) {
      const val = Number(r.EstimatedValue) || 0;
      totalEstimatedValue += val;
      const isRej = r.WorkflowStatus === 'مرفوض' || r.AuthorityApprovalStatus === 'مرفوض';
      const isApp = (r.WorkflowStatus === 'معتمد' || r.AuthorityApprovalStatus === 'معتمد') && !isRej;
      if (isRej) rejected++;
      else if (r.Status === 'مطروح') tenderedReq++;
      else if (isApp) approvedReady++;
      else pending++;

      const dept = (r.RequestingDepartment || 'غير محدد').trim();
      if (!deptMap[dept]) deptMap[dept] = { name: dept, count: 0, value: 0 };
      deptMap[dept].count++;
      deptMap[dept].value += val;

      const t = (r.OperationType || 'أخرى').trim();
      if (!typeMap[t]) typeMap[t] = { name: t, count: 0, value: 0 };
      typeMap[t].count++;
      typeMap[t].value += val;
    }

    // Tenders breakdown
    let tActive = 0, tEval = 0, tAwarded = 0, tCancelled = 0;
    let totalTenderedValue = 0;
    const methodMap = {};

    for (const t of tendersRows) {
      totalTenderedValue += Number(t.EstimatedValue) || 0;
      if (t.Status === 'مطروح' || t.Status === 'نشط') tActive++;
      else if (t.Status === 'مبتوت') tEval++;
      else if (t.Status === 'مسند') tAwarded++;
      else if (t.Status === 'ملغي') tCancelled++;
      else tActive++;

      const m = (t.TenderMethod || 'غير محدد').trim();
      if (!methodMap[m]) methodMap[m] = { name: m, count: 0 };
      methodMap[m].count++;
    }

    // Vendors breakdown
    let vActive = 0, vBlacklisted = 0, vRegistered = 0;
    const vendorTypeMap = {};
    for (const v of vendorsRows) {
      if (v.IsBlacklisted) vBlacklisted++;
      else vActive++;
      if (v.IsRegistered) vRegistered++;
      const vt = (v.VendorType || 'مورد').trim();
      if (!vendorTypeMap[vt]) vendorTypeMap[vt] = { name: vt, count: 0 };
      vendorTypeMap[vt].count++;
    }

    const totalAwardedValue = awardingsRows.reduce((s, a) => s + (Number(a.AwardedAmount) || 0), 0);
    const totalSubmissions = subsRows[0]?.cnt || 0;

    // Procurement lifecycle funnel
    const totalNeeds = needsRows.length;
    const totalApproved = approvedReady + tenderedReq;
    const totalTendered = tendersRows.length;
    const totalEvaluatedOrMore = tEval + tAwarded;

    const funnel = [
      { key: 'needs', label: 'طلبات الاحتياج', count: totalNeeds, route: '/needs-request' },
      { key: 'approved', label: 'المعتمدة', count: totalApproved, route: '/needs-request' },
      { key: 'tendered', label: 'المطروحة', count: totalTendered, route: '/tenders' },
      { key: 'evaluated', label: 'المبتوتة', count: totalEvaluatedOrMore, route: '/evaluation' },
      { key: 'awarded', label: 'المسندة', count: tAwarded, route: '/awarding' }
    ];

    const savings = totalEstimatedValue > 0 && totalAwardedValue > 0
      ? Math.max(0, totalEstimatedValue - totalAwardedValue)
      : 0;

    res.json({
      role,
      requestsByStatus: [
        { name: 'جاهزة للطرح', value: approvedReady, color: '#059669' },
        { name: 'قيد المراجعة', value: pending, color: '#d97706' },
        { name: 'تم طرحها', value: tenderedReq, color: '#144972' },
        { name: 'مرفوضة', value: rejected, color: '#e11d48' }
      ],
      tendersByStatus: [
        { name: 'مطروح / نشط', value: tActive, color: '#144972' },
        { name: 'مبتوت', value: tEval, color: '#d97706' },
        { name: 'مسند', value: tAwarded, color: '#059669' },
        { name: 'ملغي', value: tCancelled, color: '#94a3b8' }
      ],
      requestsByType: Object.values(typeMap).sort((a, b) => b.count - a.count),
      requestsByDepartment: Object.values(deptMap).sort((a, b) => b.value - a.value).slice(0, 6),
      tendersByMethod: Object.values(methodMap).sort((a, b) => b.count - a.count).slice(0, 6),
      vendorsSummary: {
        total: vendorsRows.length,
        active: vActive,
        blacklisted: vBlacklisted,
        registered: vRegistered,
        byType: Object.values(vendorTypeMap).sort((a, b) => b.count - a.count)
      },
      financialSummary: {
        totalEstimatedValue,
        totalTenderedValue,
        totalAwardedValue,
        savings,
        awardedCount: awardingsRows.length
      },
      totalSubmissions,
      funnel,
      auditDaily: [...auditDailyRows].reverse().map(d => ({ day: d.DayKey, count: d.cnt })),
      archivedCount: archiveRows[0]?.cnt || 0
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ============================================================================
// GLOBAL SEARCH (Ctrl+K) — returns matching requests, tenders, and vendors
// ============================================================================
app.get('/api/search', authenticateToken, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ requests: [], tenders: [], vendors: [] });
    }
    const like = `%${q}%`;
    const safeQuery = async (sqlText, params) => {
      try {
        return await query(sqlText, params);
      } catch {
        return [];
      }
    };

    const [requests, tenders, vendors] = await Promise.all([
      safeQuery(`
        SELECT TOP 5 RequestId, OperationName, RequestingDepartment, FinancialOperationNumber, Status
        FROM NeedsRequests
        WHERE IsDeleted = 0
          AND (OperationName LIKE @like OR RequestingDepartment LIKE @like OR FinancialOperationNumber LIKE @like OR CAST(RequestId AS NVARCHAR(20)) LIKE @like)
        ORDER BY RequestId DESC
      `, { like }),
      safeQuery(`
        SELECT TOP 5 TenderId, TenderName, TenderNumber, Status
        FROM Tenders
        WHERE IsDeleted = 0
          AND (TenderName LIKE @like OR TenderNumber LIKE @like OR CAST(TenderId AS NVARCHAR(20)) LIKE @like)
        ORDER BY TenderId DESC
      `, { like }),
      safeQuery(`
        SELECT TOP 5 VendorId, CompanyName, VendorType, IsBlacklisted
        FROM Vendors
        WHERE IsDeleted = 0
          AND (CompanyName LIKE @like OR TaxCardNo LIKE @like OR CommercialRegisterNo LIKE @like)
        ORDER BY VendorId DESC
      `, { like })
    ]);

    res.json({ requests, tenders, vendors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Lightweight liveness endpoint for startup scripts & monitoring
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() });
});

// Unknown API route handler (clean JSON instead of HTML 404)
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'المسار المطلوب غير موجود' });
});

// Global error handler (prevents leaking stack traces or HTML error pages)
app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'صيغة البيانات المرسلة (JSON) غير صالحة' });
  }
  if (err && String(err.message || '').includes('CORS')) {
    return res.status(403).json({ error: 'الوصول من هذا النطاق غير مسموح به' });
  }
  console.error('Unhandled API Error:', err?.message || err);
  res.status(err?.status || 500).json({ error: 'حدث خطأ داخلي في الخادم' });
});

// Start Server immediately so Vite proxy always connects
const server = app.listen(PORT, () => {
  console.log(`ASDCO Procurement & Contracts Backend Server running on http://localhost:${PORT}`);
});

// Graceful shutdown
const shutdown = (signal) => {
  console.log(`Received ${signal}. Closing server gracefully...`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Connect to Database strictly with Microsoft SQL Server
connectDb().catch(() => {
  console.warn('سيرفر التطبيق يعمل وجارٍ محاولة ربط قاعدة بيانات SQL Server...');
});
