import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { FAIcon } from '../../components/common/FAIcon';
import { Input } from '../../components/common/Input';
import { Button } from '../../components/common/Button';
import { useToast } from '../../context/ToastContext';

interface LoginProps {
  onGoToRegister: () => void;
  onGoToForgot: () => void;
}

export const Login: React.FC<LoginProps> = ({ onGoToRegister, onGoToForgot }) => {
  const { login } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) {
      setError('Alamat email wajib diisi.');
      return;
    }
    if (!password) {
      setError('Kata sandi wajib diisi.');
      return;
    }

    try {
      setIsLoading(true);
      const res = await login(email, password);
      if (!res.success) {
        setError(res.message || 'Login gagal.');
        showToast(res.message || 'Login gagal.', 'danger');
      } else {
        showToast('Login berhasil! Selamat datang di Apotek Vitaria.', 'success');
      }
    } catch {
      setError('Terjadi kendala saat menghubungkan ke server.');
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
            Masuk ke Akun
          </h2>
          <p className="text-xs text-[#778477] mt-1 max-w-xs mx-auto leading-relaxed">
            Akses layanan apotek, riwayat pembelian, dan konsultasi apoteker resmi
          </p>
        </div>

        {/* Real Error Banner */}
        {error && (
          <div className="p-3 mb-4 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2 animate-fadeIn">
            <FAIcon name="circleAlert" className="text-sm shrink-0 mt-0.5 text-rose-600" />
            <span className="font-semibold leading-relaxed">{error}</span>
          </div>
        )}

        {/* Real Login Form */}
        <form onSubmit={handleLogin} className="space-y-3.5">
          <Input
            label="Alamat Email"
            placeholder="contoh@email.com"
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
            label="Kata Sandi"
            placeholder="Masukkan kata sandi akun"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (error) setError('');
            }}
            icon="shield"
            isPassword
            required
          />

          <div className="flex items-center justify-between text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-[#778477]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-4 h-4 text-[#84A282] rounded accent-[#84A282]"
              />
              <span>Ingat Saya</span>
            </label>

            <button
              type="button"
              onClick={onGoToForgot}
              className="font-semibold text-[#587A58] hover:underline"
            >
              Lupa Password?
            </button>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            icon="arrowRight"
            iconPosition="right"
            disabled={isLoading}
            className="mt-2 shadow-soft"
          >
            {isLoading ? 'Memverifikasi Akun...' : 'Masuk Sekarang'}
          </Button>
        </form>
      </div>

      {/* Footer Link */}
      <div className="text-center pt-8 border-t border-[#E7EBE4] mt-6">
        <p className="text-xs text-[#778477]">
          Belum punya akun?{' '}
          <button
            type="button"
            onClick={onGoToRegister}
            className="font-bold text-[#587A58] hover:underline"
          >
            Daftar Sekarang
          </button>
        </p>
      </div>
    </div>
  );
};

export default Login;
