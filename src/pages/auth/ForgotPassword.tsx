import React from 'react';
import { FAIcon } from '../../components/common/FAIcon';
import { Button } from '../../components/common/Button';

interface ForgotPasswordProps {
  onBackToLogin: () => void;
}

export const ForgotPassword: React.FC<ForgotPasswordProps> = ({ onBackToLogin }) => {
  return (
    <div className="w-full max-w-md mx-auto min-h-screen sm:min-h-0 sm:my-8 glass-card p-6 sm:p-8 flex flex-col justify-between">
      <div>
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-3xl bg-[#F0F5ED] text-[#587A58] flex items-center justify-center text-xl mx-auto shadow-sm mb-3 border border-[#84A282]/30">
            <FAIcon name="shield" />
          </div>
          <h2 className="text-2xl font-extrabold text-[#26382B]">Lupa Password</h2>
          <p className="text-xs text-[#778477] mt-1 max-w-xs mx-auto">
            Pemulihan kata sandi mandiri belum tersedia saat ini.
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#F7F9F5] border border-[#E7EBE4] text-xs text-[#26382B] leading-relaxed">
          <p>
            Demi keamanan akun, kami tidak dapat mengirim kode atau mengubah kata sandi dari halaman ini. Silakan hubungi apotek untuk mendapatkan bantuan pemulihan akun.
          </p>
        </div>

        <Button variant="primary" size="lg" fullWidth onClick={onBackToLogin} className="mt-5">
          Kembali ke Login
        </Button>
      </div>

      <div className="text-center pt-6 border-t border-[#E7EBE4] mt-6">
        <button
          onClick={onBackToLogin}
          className="text-xs font-semibold text-[#587A58] hover:underline flex items-center justify-center gap-1.5 mx-auto"
        >
          <FAIcon name="arrowLeft" className="text-xs" />
          <span>Kembali ke Halaman Login</span>
        </button>
      </div>
    </div>
  );
};

export default ForgotPassword;
