import bcrypt from 'bcryptjs';
import { db } from '../server/db.js';
import { backupDatabase } from './sqlite_backup.js';

const accounts = [
  { id: 'test-owner-raihan', email: 'raihan.owner@example.test', newEmail: 'raihan.owner@gmail.com' },
  { id: 'test-admin-vitaria', email: 'admin.test@example.test', newEmail: 'admin@gmail.com' },
  { id: 'test-staff-dahayu', email: 'dahayu.staff@example.test', newEmail: 'dahayu@gmail.com' },
  { id: 'test-customer-vitaria', email: 'customer.test@example.test', newEmail: 'customer@gmail.com' },
  { id: 'test-ttk-vitaria', email: 'ttk.test@example.test', newEmail: 'ttk@gmail.com' },
  { id: 'test-pharmacist-vitaria', email: 'pharmacist.test@example.test', newEmail: 'pharmacist@gmail.com' },
  { id: 'test-cashier-vitaria', email: 'cashier.test@example.test', newEmail: 'cashier@gmail.com' },
];

const existingTargets = db.prepare(`SELECT email FROM users WHERE lower(email) IN (${accounts.map(() => '?').join(',')})`).all(...accounts.map((account) => account.newEmail));
if (existingTargets.length) throw new Error(`Email tujuan sudah dipakai: ${existingTargets.map((row) => row.email).join(', ')}`);
for (const account of accounts) {
  const user = db.prepare('SELECT email FROM users WHERE id=?').get(account.id);
  if (!user || user.email.toLowerCase() !== account.email) throw new Error(`Akun ${account.id} tidak cocok dengan email yang diharapkan; tidak ada perubahan dilakukan.`);
}

const safetyBackup = await backupDatabase();
const passwordHash = bcrypt.hashSync('123456', 10);
db.transaction(() => {
  const update = db.prepare('UPDATE users SET email=?, password_hash=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND lower(email)=lower(?)');
  for (const account of accounts) {
    const result = update.run(account.newEmail, passwordHash, account.id, account.email);
    if (result.changes !== 1) throw new Error(`Gagal memperbarui ${account.id}; transaksi dibatalkan.`);
  }
})();

console.log(`Safety backup: ${safetyBackup}`);
console.log(JSON.stringify(db.prepare(`SELECT id,name,email,role FROM users WHERE id IN (${accounts.map(() => '?').join(',')}) ORDER BY role`).all(...accounts.map((account) => account.id)), null, 2));
