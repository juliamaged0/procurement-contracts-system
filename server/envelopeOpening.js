// إضافات صفحة فض المظاريف: رصيد المورد + بيانات الفحص الإضافية
module.exports = (app, query, auth) => {
  (async () => {
    for (const [t, c, def] of [
      ['Vendors', 'AccountBalance', 'DECIMAL(18,2) NOT NULL DEFAULT 0'],
      ['BidSubmissions', 'ExtrasJson', 'NVARCHAR(MAX) NULL'],
      ['Tenders', 'TransferredAt', 'DATETIME NULL DEFAULT GETDATE()'],
    ]) await query(`IF COL_LENGTH('${t}','${c}') IS NULL ALTER TABLE ${t} ADD ${c} ${def}`);
  })().catch(e => console.error('migration:', e.message));

  app.get('/api/party-accounts', auth, async (req, res) => {
    try {
      await query(`IF COL_LENGTH('Vendors','AccountBalance') IS NULL ALTER TABLE Vendors ADD AccountBalance DECIMAL(18,2) NOT NULL DEFAULT 0`);
      res.json(await query('SELECT VendorId, CompanyName, AccountBalance FROM Vendors WHERE IsDeleted = 0'));
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // يربط مورد سجل الموردين بجدول Vendors بالاسم (ينشئه لو مش موجود) ويحدّث حسابه
  app.post('/api/party-link', auth, async (req, res) => {
    try {
      const role = req.user?.Role;
      if (!['IT', 'Admin', 'VendorManager', 'CommitteeMember', 'FinancialAuditor'].includes(role)) {
        return res.status(403).json({ error: 'ليس لديك صلاحية ربط أو تعديل حسابات الموردين' });
      }
      const { companyName, vendorType, balance } = req.body;
      const find = () => query('SELECT VendorId, AccountBalance FROM Vendors WHERE CompanyName = @n AND IsDeleted = 0', { n: companyName });
      let [v] = await find();
      if (!v) {
        await query(`INSERT INTO Vendors (CompanyName, CommercialRegisterNo, VendorType, LegalEntity, CompanyType, TaxCardNo, ConstructionGrade, IsRegistered, HasPreviousWorks, IsBlacklisted, IsDeleted)
          VALUES (@n, @cr, @t, N'أفراد', N'أفراد', @tax, N'غير مجدول', 1, 1, 0, 0)`, { n: companyName, cr: 'REG-CR-' + Date.now() + Math.floor(Math.random() * 1000), t: vendorType || 'مورد', tax: 'REG-' + Date.now() });
        [v] = await find();
      }
      if (balance !== undefined) {
        await query('UPDATE Vendors SET AccountBalance = @b WHERE VendorId = @id', { b: Number(balance) || 0, id: v.VendorId });
        v.AccountBalance = Number(balance) || 0;
      }
      res.json(v);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  const DEDUCT = 'خصم من مستحقاته';
  const guard = async (req, res, next) => {
    try {
      const b = req.body;
      const [old] = req.params.id
        ? await query('SELECT VendorId, GuaranteePaymentMethod, InitialInsuranceAmount FROM BidSubmissions WHERE SubmissionId = @id', { id: req.params.id })
        : [];
      const vendorId = old ? old.VendorId : b.vendorId;
      const before = old && old.GuaranteePaymentMethod === DEDUCT ? Number(old.InitialInsuranceAmount) : 0;
      const delta = (b.guaranteePaymentMethod === DEDUCT ? Number(b.initialInsuranceAmount) || 0 : 0) - before;
      if (delta > 0) {
        const [v] = await query('SELECT AccountBalance FROM Vendors WHERE VendorId = @id', { id: vendorId });
        if (!v || delta > Number(v.AccountBalance)) return res.status(400).json({ error: 'لا يمكن إتمام الخصم: المبلغ المطلوب خصمه أكبر من رصيد حساب المورد.' });
      }
      const send = res.json.bind(res);
      res.json = async (data) => {
        try {
          if (res.statusCode < 400) {
            if (delta) await query('UPDATE Vendors SET AccountBalance = AccountBalance - @d WHERE VendorId = @id', { d: delta, id: vendorId });
            await query('UPDATE BidSubmissions SET ExtrasJson = @x, DeductionNoteDate = @m WHERE SubmissionId = @id',
              { x: JSON.stringify(b.extras || {}), m: b.deductionNoteDate || null, id: req.params.id || data.submissionId });
          }
        } catch (e) { console.error('envelope extras:', e.message); }
        send(data);
      };
      next();
    } catch (e) { res.status(500).json({ error: e.message }); }
  };
  require('./registryAdmin')(app, query, auth);
  app.post('/api/submissions', auth, guard);
  app.put('/api/submissions/:id', auth, guard);
};