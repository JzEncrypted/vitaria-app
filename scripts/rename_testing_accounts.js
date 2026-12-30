import { db } from '../server/db.js';
import { backupDatabase } from './sqlite_backup.js';

const changes = [
  { id: 'test-owner-raihan', expectedEmail: 'raihan.owner@gmail.com', name: 'Owner', email: 'owner@gmail.com' },
  { id: 'test-staff-dahayu', expectedEmail: 'dahayu@gmail.com', name: 'Staff', email: 'staff@gmail.com' },
  { id: 'test-pharmacist-vitaria', expectedEmail: 'pharmacist@gmail.com', name: 'Apoteker', email: 'pharmacist@gmail.com' },
];

const targetEmails = changes.map((account) => account.email);
if (new Set(targetEmails.map((email) => email.toLowerCase())).size !== targetEmails.length) {
  throw new Error('Email tujuan duplikat. Tidak ada perubahan dilakukan.');
}
const conflicts = db.prepare(`SELECT id,email FROM users WHERE lower(email) IN (${targetEmails.map(() => '?').join(',')}) AND id NOT IN (${changes.map(() => '?').join(',')})`).all(...targetEmails, ...changes.map((account) => account.id));
if (conflicts.length) throw new Error(`Email tujuan sudah digunakan: ${conflicts.map((row) => row.email).join(', ')}`);
for (const account of changes) {
  const current = db.prepare('SELECT email FROM users WHERE id=?').get(account.id);
  if (!current || current.email.toLowerCase() !== account.expectedEmail) throw new Error(`Akun ${account.id} tidak cocok dengan email yang diharapkan; tidak ada perubahan dilakukan.`);
}

const safetyBackup = await backupDatabase();
db.transaction(() => {
  const update = db.prepare('UPDATE users SET name=?, email=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND lower(email)=lower(?)');
  for (const account of changes) {
    if (update.run(account.name, account.email, account.id, account.expectedEmail).changes !== 1) {
      throw new Error(`Gagal memperbarui ${account.id}; transaksi dibatalkan.`);
    }
  }
})();
console.log(`Safety backup: ${safetyBackup}`);
console.log(JSON.stringify(db.prepare(`SELECT id,name,email,role FROM users WHERE id IN (${changes.map(() => '?').join(',')}) ORDER BY role`).all(...changes.map((account) => account.id)), null, 2));
