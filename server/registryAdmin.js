// تعديل / حذف المجموعات والموردين والمقاولين في سجل الموردين (يكتشف أسماء الجداول من قاعدة البيانات)
module.exports = (app, query, auth) => {
  let T = null;
  const tables = async () => {
    if (T) return T;
    const rows = await query('SELECT TABLE_NAME t, COLUMN_NAME c FROM INFORMATION_SCHEMA.COLUMNS');
    const cols = {};
    rows.forEach((r) => { (cols[r.t] = cols[r.t] || new Set()).add(r.c); });
    const pick = (must, not = []) => Object.keys(cols).find((t) => must.every((c) => cols[t].has(c)) && !not.some((c) => cols[t].has(c)));
    return (T = {
      cols,
      supplyGroup: pick(['GroupId', 'GroupName'], ['RequirementType', 'SubGroupId', 'CompanyName']),
      contractGroup: pick(['GroupId', 'GroupName', 'RequirementType'], ['SubGroupId', 'CompanyName']),
      subGroup: pick(['SubGroupId', 'SubGroupName', 'GroupId']),
      vendor: pick(['VendorId', 'CompanyName', 'GroupId'], ['TaxCardNo']),
      contractor: pick(['ContractorId', 'CompanyName', 'SubGroupId']),
      docs: pick(['DocId', 'ContractorId'], ['CompanyName']),
    });
  };
  const KINDS = {
    'supply-group': ['supplyGroup', 'GroupId', { name: 'GroupName' }],
    'contract-group': ['contractGroup', 'GroupId', { name: 'GroupName' }],
    'sub-group': ['subGroup', 'SubGroupId', { name: 'SubGroupName' }],
    vendor: ['vendor', 'VendorId', { name: 'CompanyName', address: 'Address', phone: 'Phone' }],
    contractor: ['contractor', 'ContractorId', { name: 'CompanyName', address: 'Address', phone: 'Phone', federationBranch: 'FederationBranch', federationGrade: 'FederationGrade' }],
  };
  const fail = (res, e) => res.status(500).json({ error: 'تعذر تنفيذ العملية على سجل الموردين. يرجى المراجعة مع الدعم الفني. ' + (e.message || '') });

  const canManageRegistry = (req, res, next) => {
    const role = req.user?.Role;
    if (role === 'IT' || role === 'Admin' || role === 'VendorManager') return next();
    return res.status(403).json({ error: 'ليس لديك صلاحية تعديل أو حذف عناصر سجل الموردين.' });
  };

  app.put('/api/registry-admin/:kind/:id', auth, canManageRegistry, async (req, res) => {
    try {
      const idNum = parseInt(req.params.id, 10);
      if (!idNum || isNaN(idNum)) return res.status(400).json({ error: 'معرف العنصر غير صالح.' });
      const t = await tables(); const k = KINDS[req.params.kind];
      if (!k || !t[k[0]]) return res.status(404).json({ error: 'العنصر المطلوب غير موجود في السجل.' });
      const [tbl, idCol, map] = [t[k[0]], k[1], k[2]];
      const sets = [], p = { id: idNum };
      for (const [key, col] of Object.entries(map)) {
        if (req.body[key] !== undefined && t.cols[tbl].has(col)) { sets.push(`${col} = @${key}`); p[key] = req.body[key] || null; }
      }
      if (!sets.length) return res.json({ success: true });
      let oldName;
      if (map.name === 'CompanyName') [{ CompanyName: oldName } = {}] = await query(`SELECT CompanyName FROM ${tbl} WHERE ${idCol} = @id`, { id: idNum });
      await query(`UPDATE ${tbl} SET ${sets.join(', ')} WHERE ${idCol} = @id`, p);
      if (oldName && req.body.name && oldName !== req.body.name)
        await query('UPDATE Vendors SET CompanyName = @n WHERE CompanyName = @o AND IsDeleted = 0', { n: req.body.name, o: oldName });
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });

  app.delete('/api/registry-admin/:kind/:id', auth, canManageRegistry, async (req, res) => {
    try {
      const idNum = parseInt(req.params.id, 10);
      if (!idNum || isNaN(idNum)) return res.status(400).json({ error: 'معرف العنصر غير صالح.' });
      const t = await tables(); const { kind } = req.params; const p = { id: idNum };
      const party = (tbl, idCol, where) => query(`SELECT CompanyName FROM ${tbl} WHERE ${where}`, p);
      const names = [];
      if (kind === 'vendor') names.push(...await party(t.vendor, 'VendorId', 'VendorId = @id'));
      if (kind === 'contractor') names.push(...await party(t.contractor, 'ContractorId', 'ContractorId = @id'));
      if (kind === 'supply-group') names.push(...await party(t.vendor, 'VendorId', 'GroupId = @id'));
      const sub = `SELECT SubGroupId FROM ${t.subGroup} WHERE GroupId = @id`;
      if (kind === 'sub-group') names.push(...await party(t.contractor, 'ContractorId', 'SubGroupId = @id'));
      if (kind === 'contract-group') names.push(...await party(t.contractor, 'ContractorId', `SubGroupId IN (${sub})`));
      for (const { CompanyName } of names) {
        const [r] = await query(`SELECT COUNT(*) n FROM BidSubmissions S JOIN Vendors V ON S.VendorId = V.VendorId WHERE V.CompanyName = @n AND S.IsDeleted = 0`, { n: CompanyName });
        if (r.n > 0) return res.status(400).json({ error: `لا يمكن الحذف لأن الشركة (${CompanyName}) لها عطاءات مسجلة في فض المظاريف.` });
      }
      const delDocs = (where) => t.docs && query(`DELETE FROM ${t.docs} WHERE ContractorId IN (SELECT ContractorId FROM ${t.contractor} WHERE ${where})`, p);
      if (kind === 'vendor') await query(`DELETE FROM ${t.vendor} WHERE VendorId = @id`, p);
      else if (kind === 'contractor') { await delDocs('ContractorId = @id'); await query(`DELETE FROM ${t.contractor} WHERE ContractorId = @id`, p); }
      else if (kind === 'supply-group') { await query(`DELETE FROM ${t.vendor} WHERE GroupId = @id`, p); await query(`DELETE FROM ${t.supplyGroup} WHERE GroupId = @id`, p); }
      else if (kind === 'sub-group') { await delDocs('SubGroupId = @id'); await query(`DELETE FROM ${t.contractor} WHERE SubGroupId = @id`, p); await query(`DELETE FROM ${t.subGroup} WHERE SubGroupId = @id`, p); }
      else if (kind === 'contract-group') {
        await delDocs(`SubGroupId IN (${sub})`);
        await query(`DELETE FROM ${t.contractor} WHERE SubGroupId IN (${sub})`, p);
        await query(`DELETE FROM ${t.subGroup} WHERE GroupId = @id`, p);
        await query(`DELETE FROM ${t.contractGroup} WHERE GroupId = @id`, p);
      } else return res.status(404).json({ error: 'العنصر المطلوب غير موجود في السجل.' });
      res.json({ success: true });
    } catch (e) { fail(res, e); }
  });
};
