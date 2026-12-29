-- ============================================================================
-- Idempotent Unique Indexes & Check Constraints for ProcurementDB (SQL Server)
-- يضيف قيود منع التكرار والتحقق من صحة البيانات على مستوى قاعدة البيانات
-- يمكن تشغيل هذا السكربت بأمان في SSMS أكثر من مرة دون أخطاء
-- ============================================================================
USE ProcurementDB;
GO

-- 1. منع تكرار اسم الشركة الفعالة في جدول Vendors
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Vendors_CompanyName_Active' AND object_id = OBJECT_ID('Vendors'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_Vendors_CompanyName_Active
        ON Vendors(CompanyName)
        WHERE IsDeleted = 0;
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: توجد أسماء شركات مكررة حالياً في Vendors — نظفها ثم أعد تشغيل القيد UX_Vendors_CompanyName_Active';
    END CATCH
END
GO

-- 2. منع طرح نفس طلب الاحتياج مرتين في Tenders
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Tenders_RequestId_Active' AND object_id = OBJECT_ID('Tenders'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_Tenders_RequestId_Active
        ON Tenders(RequestId)
        WHERE RequestId IS NOT NULL AND IsDeleted = 0;
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد طلب احتياج مطروح أكثر من مرة في Tenders — نظفه ثم أعد تشغيل القيد UX_Tenders_RequestId_Active';
    END CATCH
END
GO

-- 3. منع تقديم نفس الشركة عطاءين في نفس العملية
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_BidSubmissions_Tender_Vendor_Active' AND object_id = OBJECT_ID('BidSubmissions'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_BidSubmissions_Tender_Vendor_Active
        ON BidSubmissions(TenderId, VendorId)
        WHERE IsDeleted = 0;
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد عطاء مكرر لنفس الشركة في BidSubmissions — نظفه ثم أعد تشغيل القيد UX_BidSubmissions_Tender_Vendor_Active';
    END CATCH
END
GO

-- 4. منع إصدار أمرَي إسناد لنفس العملية
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Awardings_TenderId' AND object_id = OBJECT_ID('Awardings'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_Awardings_TenderId
        ON Awardings(TenderId);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد أكثر من أمر إسناد لنفس العملية في Awardings — نظفه ثم أعد تشغيل القيد UX_Awardings_TenderId';
    END CATCH
END
GO

-- 5. منع إضافة نفس المقاول مرتين لنفس المجموعة
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_ContractorGroupMembers_Group_Vendor' AND object_id = OBJECT_ID('ContractorGroupMembers'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_ContractorGroupMembers_Group_Vendor
        ON ContractorGroupMembers(GroupId, VendorId);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد مقاول مكرر داخل نفس المجموعة في ContractorGroupMembers';
    END CATCH
END
GO

-- 6. منع تكرار اسم الشركة في نفس مجموعة الموردين Reg_SupplyVendors
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Reg_SupplyVendors')
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Reg_SupplyVendors_Group_Name' AND object_id = OBJECT_ID('Reg_SupplyVendors'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_Reg_SupplyVendors_Group_Name
        ON Reg_SupplyVendors(GroupId, CompanyName);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد مورد مكرر داخل نفس المجموعة في Reg_SupplyVendors';
    END CATCH
END
GO

-- 7. منع تكرار اسم المقاول في نفس المجموعة الفرعية Reg_Contractors
IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'Reg_Contractors')
AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Reg_Contractors_SubGroup_Name' AND object_id = OBJECT_ID('Reg_Contractors'))
BEGIN
    BEGIN TRY
        CREATE UNIQUE NONCLUSTERED INDEX UX_Reg_Contractors_SubGroup_Name
        ON Reg_Contractors(SubGroupId, CompanyName);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير: يوجد مقاول مكرر داخل نفس المجموعة الفرعية في Reg_Contractors';
    END CATCH
END
GO

-- 8. قيود التحقق (CHECK) للقيم الرقمية غير السالبة
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_NeedsRequests_EstVal_NonNeg')
BEGIN
    BEGIN TRY
        ALTER TABLE NeedsRequests ADD CONSTRAINT CK_NeedsRequests_EstVal_NonNeg CHECK (EstimatedValue IS NULL OR EstimatedValue >= 0);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير في قيد CK_NeedsRequests_EstVal_NonNeg';
    END CATCH
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_Awardings_Amount_Pos')
BEGIN
    BEGIN TRY
        ALTER TABLE Awardings ADD CONSTRAINT CK_Awardings_Amount_Pos CHECK (AwardedAmount > 0);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير في قيد CK_Awardings_Amount_Pos';
    END CATCH
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_WarehouseInventory_Stock_NonNeg')
BEGIN
    BEGIN TRY
        ALTER TABLE WarehouseInventory ADD CONSTRAINT CK_WarehouseInventory_Stock_NonNeg CHECK (CurrentStock >= 0 AND MinimumStock >= 0);
    END TRY
    BEGIN CATCH
        PRINT N'تحذير في قيد CK_WarehouseInventory_Stock_NonNeg';
    END CATCH
END
GO

PRINT N'اكتمل فحص وتطبيق قيود منع التكرار والتحقق بنجاح.';
GO
