-- ============================================================================
-- SQL Server Full Backup Script for ProcurementDB
-- يمكن تشغيله من SSMS أو جدولته عبر Windows Task Scheduler / SQL Server Agent
-- عدّل المسار C:\Backups\ProcurementDB حسب مجلد النسخ الاحتياطي المعتمد في السيرفر
-- ============================================================================
DECLARE @BackupDir NVARCHAR(260) = N'C:\Backups\ProcurementDB\';
DECLARE @Stamp NVARCHAR(32) = REPLACE(REPLACE(CONVERT(NVARCHAR(19), GETDATE(), 120), N':', N'-'), N' ', N'_');
DECLARE @FileName NVARCHAR(400) = @BackupDir + N'ProcurementDB_' + @Stamp + N'.bak';

BACKUP DATABASE [ProcurementDB]
TO DISK = @FileName
WITH FORMAT,
     INIT,
     COMPRESSION,
     CHECKSUM,
     NAME = N'ProcurementDB Full Backup',
     STATS = 10;
GO

PRINT N'تم إنشاء النسخة الاحتياطية بنجاح.';
GO
