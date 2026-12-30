import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { FAIcon } from '../../components/common/FAIcon';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { useToast } from '../../context/ToastContext';

interface RegisterProps {
  onGoToLogin: () => void;
}

export const Register: React.FC<RegisterProps> = ({ onGoToLogin }) => {
  const { register } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreed, setAgreed] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Nama lengkap wajib diisi.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Format email tidak valid.');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (!agreed) {
      setError('Anda harus menyetujui ketentuan layanan apotek.');
      return;
    }

    try {
      setIsLoading(true);
      const res = await register({
        name,
        email,
        phone,
        password
      });

      if (!res.success) {
        setError(res.message || 'Pendaftaran gagal.');
        showToast(res.message || 'Pendaftaran gagal.', 'danger');
      } else {
        showToast('Pendaftaran akun berhasil! Selamat datang di Apotek Vitaria.', 'success');
      }
    } catch {
      setError('Gagal menghubungi server database.');
      showToast('Koneksi ke server terputus.', 'danger');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm mx-auto glass-card p-5 sm:p-6 flex flex-col justify-between">
      <div>
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#84A282] to-[#587A58] text-white flex items-center justify-center text-2xl mx-auto shadow-glow mb-4 border-2 border-white">
            <FAIcon name="heartPulse" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#26382B] tracking-tight">
            Daftar Akun Baru
          </h2>
          <p className="text-xs text-[#778477] mt-1 max-w-xs mx-auto leading-relaxed">
            Daftarkan akun untuk mulai mengelola jadwal obat dan konsultasi apotek
          </p>
        </div>

        {/* Real Error Banner */}
        {error && (
          <div className="p-3 mb-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2 animate-fadeIn">
            <FAIcon name="circleAlert" className="text-sm shrink-0 mt-0.5 text-rose-600" />
            <span className="font-semibold leading-relaxed">{error}</span>
          </div>
        )}

        {/* Real Registration Form */}
        <form onSubmit={handleRegister} className="space-y-3">
          <Input
            label="Nama Lengkap *"
            placeholder="Contoh: Budi Santoso"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            icon="user"
            required
          />

          <Input
            label="Alamat Email *"
            placeholder="nama@email.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (error) setError('');
            }}
            icon="email"
            type="email"
            required
          />

          <Input
            label="Nomor Telepon / WhatsApp"
            placeholder="0812xxxxxxxx"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            icon="phone"
            type="tel"
          />

            <Input
            label="Kata Sandi *"
            placeholder="Minimal 6 karakter"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError('');
            }}
            icon="shield"
            isPassword
            required
          />

          <Input
            label="Konfirmasi Kata Sandi *"
            placeholder="Ulangi kata sandi"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (error) setError('');
            }}
            icon="shield"
            isPassword
            required
          />

          <label className="flex items-start gap-2 pt-1 cursor-pointer text-xs text-[#778477]">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="w-4 h-4 text-[#84A282] rounded accent-[#84A282] mt-0.5"
            />
            <span className="leading-relaxed">
              Saya menyetujui Ketentuan Layanan dan Kebijakan Privasi Apotek Vitaria.
            </span>
          </label>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={isLoading}
            className="mt-3 shadow-soft"
          >
            {isLoading ? 'Mendaftarkan Akun...' : 'Daftar Akun'}
          </Button>
        </form>
      </div>

      {/* Footer Link */}
      <div className="text-center pt-6 border-t border-[#E7EBE4] mt-6">
        <p className="text-xs text-[#778477]">
          Sudah punya akun?{' '}
          <button
            type="button"
            onClick={onGoToLogin}
            className="font-bold text-[#587A58] hover:underline"
          >
            Masuk Sekarang
          </button>
        </p>
      </div>
    </div>
  );
};

export default Register;
