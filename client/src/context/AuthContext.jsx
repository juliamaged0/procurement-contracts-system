import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';
import { sanitizeMojibake, fixMojibake } from '../utils/fixMojibake';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('procurement_user');
      if (!savedUser) return null;
      let parsed = JSON.parse(savedUser);
      parsed = sanitizeMojibake(parsed);
      if (parsed) {
        if (parsed.username === 'sa' || !parsed.fullName || /[\u00C0-\u00FF]/.test(parsed.fullName)) {
          parsed.fullName = 'المشرف العام (Super Admin)';
        } else {
          parsed.fullName = fixMojibake(parsed.fullName);
        }
      }
      return parsed;
    } catch (e) {
      return null;
    }
  });

  const [token, setToken] = useState(() => {
    const saved = localStorage.getItem('procurement_token') || null;
    if (saved) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${saved}`;
    }
    return saved;
  });
  const [loading, setLoading] = useState(true);

  // Set Axios Auth Header
  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      localStorage.setItem('procurement_token', token);
    } else {
      delete axios.defaults.headers.common['Authorization'];
      localStorage.removeItem('procurement_token');
    }
  }, [token]);

  // Global 401 handler: automatically clear expired/invalid session
  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const isLoginCall = error?.config?.url?.includes('/api/auth/login');
        if (error?.response?.status === 401 && !isLoginCall) {
          setUser(null);
          setToken(null);
          localStorage.removeItem('procurement_user');
          localStorage.removeItem('procurement_token');
        }
        return Promise.reject(error);
      }
    );
    return () => axios.interceptors.response.eject(interceptor);
  }, []);

  useEffect(() => {
    if (user) {
      localStorage.setItem('procurement_user', JSON.stringify(user));
    } else {
      localStorage.removeItem('procurement_user');
    }
    setLoading(false);
  }, [user]);

  const login = async (username, password) => {
    try {
      const res = await axios.post('/api/auth/login', { username, password });
      const { token: receivedToken, user: receivedUser } = res.data;
      setToken(receivedToken);
      setUser(receivedUser);
      try {
        sessionStorage.setItem('procurement_welcome_pending', '1');
      } catch (e) {
        // ignore storage errors
      }
      return { success: true, user: receivedUser };
    } catch (err) {
      return {
        success: false,
        error: err.response?.data?.error || 'فشل تسجيل الدخول، يرجى مراجعة البيانات'
      };
    }
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('procurement_user');
    localStorage.removeItem('procurement_token');
  };

  /**
   * Check if the current user has permission to access a specific role/section.
   * IT has access to EVERYTHING (including Archive & Audit Trail).
   * Admin (المشرف العام) has access to everything EXCEPT strictly IT-only screens.
   */
  const hasPermission = (...allowedRoles) => {
    if (!user) return false;
    if (user.role === 'IT') return true;
    const isItOnly = allowedRoles.length === 1 && allowedRoles[0] === 'IT';
    if (user.role === 'Admin' && !isItOnly) return true;
    return allowedRoles.includes(user.role);
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, hasPermission, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
