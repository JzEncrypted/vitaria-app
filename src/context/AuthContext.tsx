import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, Role } from '../types';

const EMPTY_USER: User = {
  id: '',
  name: 'Tamu',
  email: '',
  phone: '',
  role: 'customer',
  registeredAt: new Date().toISOString().slice(0, 10),
  status: 'active'
};

interface AuthContextType {
  currentUser: User;
  role: Role;
  isAuthenticated: boolean;
  token: string | null;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  register: (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<{ success: boolean; message?: string }>;
  updateProfile: (data: Partial<User>) => Promise<{ success: boolean; message?: string }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => {
    return localStorage.getItem('vitaria_token');
  });

  const [role, setRole] = useState<Role>('customer');

  const [currentUser, setCurrentUser] = useState<User>(EMPTY_USER);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);

  // Verify server-side JWT session on load
  useEffect(() => {
    const storedToken = localStorage.getItem('vitaria_token');
    if (storedToken) {
      let active = true;
      fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${storedToken}` }
      })
        .then((res) => {
          if (!res.ok) throw new Error('Invalid session');
          return res.json();
        })
        .then((json) => {
          if (!json.success || !json.user) throw new Error('Invalid session');
          if (active) {
            setCurrentUser(json.user);
            setRole(json.user.role);
            setIsAuthenticated(true);
          }
        })
        .catch(() => {
          if (!active) return;
          localStorage.removeItem('vitaria_token');
          localStorage.removeItem('vitaria_current_user');
          localStorage.removeItem('vitaria_role');
          setToken(null);
          setRole('customer');
          setIsAuthenticated(false);
          setCurrentUser(EMPTY_USER);
        });
      return () => { active = false; };
    }
  }, []);

  const applyAuthSuccess = (authToken: string, user: User) => {
    setToken(authToken);
    setCurrentUser(user);
    setRole(user.role);
    setIsAuthenticated(true);
    localStorage.setItem('vitaria_token', authToken);
    localStorage.setItem('vitaria_current_user', JSON.stringify(user));
    localStorage.setItem('vitaria_role', user.role);

  };

  // Real Email & Password Login
  const login = async (email: string, password: string): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, message: json.message || 'Gagal masuk. Periksa email dan kata sandi.' };
      }

      applyAuthSuccess(json.token, json.user);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: 'Server backend tidak dapat dihubungi.' };
    }
  };

  // Real Registration
  const register = async (payload: {
    name: string;
    email: string;
    phone?: string;
    password: string;
  }): Promise<{ success: boolean; message?: string }> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payload.name.trim(),
          email: payload.email.trim(),
          phone: payload.phone?.trim() || '',
          password: payload.password,
          role: 'customer'
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        return { success: false, message: json.message || 'Pendaftaran gagal.' };
      }

      applyAuthSuccess(json.token, json.user);
      return { success: true };
    } catch (err: any) {
      return { success: false, message: 'Server backend tidak dapat dihubungi.' };
    }
  };

  const logout = () => {
    setToken(null);
    setCurrentUser(EMPTY_USER);
    setIsAuthenticated(false);
    setRole('customer');
    localStorage.removeItem('vitaria_token');
    localStorage.removeItem('vitaria_current_user');
    localStorage.removeItem('vitaria_role');
  };

  const updateProfile = async (data: Partial<User>): Promise<{ success: boolean; message?: string }> => {
    const storedToken = localStorage.getItem('vitaria_token');
    if (!storedToken || !isAuthenticated) {
      return { success: false, message: 'Silakan masuk untuk memperbarui profil.' };
    }
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${storedToken}`
      };

      const res = await fetch('/api/users/profile', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          id: currentUser?.id,
          name: data.name,
          phone: data.phone,
          avatarUrl: data.avatarUrl
        })
      });

      const json = await res.json();
      if (res.ok && json.success && json.user) {
        setCurrentUser(json.user);
        localStorage.setItem('vitaria_current_user', JSON.stringify(json.user));
        return { success: true, message: json.message || 'Profil berhasil diperbarui.' };
      }
    } catch (err: any) {
      console.warn('Backend updateProfile error:', err);
    }

    return { success: false, message: 'Profil gagal diperbarui ke server. Silakan coba lagi.' };
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        role,
        isAuthenticated,
        token,
        login,
        logout,
        register,
        updateProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
