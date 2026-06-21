import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../AuthContext';

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.includes('@') || !email.includes('.')) {
      setError('Please enter a valid email address (e.g., user@example.com).');
      return;
    }
    if (password.length < 4) {
      setError('Password must be at least 4 characters long.');
      return;
    }

    try {
      if (isLogin) {
        const params = new URLSearchParams();
        params.append('username', email);
        params.append('password', password);
        const res = await api.post('/auth/login', params);
        login(res.data.access_token);
      } else {
        const res = await api.post('/auth/register', { name, email, password });
        login(res.data.access_token);
      }
      navigate('/');
    } catch (err: any) {
      console.error("Auth Error:", err);
      let errorMsg = 'Authentication failed. Please check your credentials.';
      if (err.response?.data?.detail) {
        errorMsg = typeof err.response.data.detail === 'string' 
          ? err.response.data.detail 
          : JSON.stringify(err.response.data.detail);
      }
      setError(errorMsg);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <div className="bg-white p-8 rounded-xl shadow-xl w-96 border border-slate-100">
        <h2 className="text-2xl font-bold mb-6 text-center text-slate-800">{isLogin ? 'Welcome Back' : 'Create Account'}</h2>
        
        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-600 px-4 py-3 rounded-lg mb-6 text-sm font-medium flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {!isLogin && (
            <input type="text" placeholder="Full Name" className="border p-2 rounded" required value={name} onChange={e => setName(e.target.value)} />
          )}
          <input type="email" placeholder="Email" className="border p-2 rounded" required value={email} onChange={e => setEmail(e.target.value)} />
          <input type="password" placeholder="Password" className="border p-2 rounded" required value={password} onChange={e => setPassword(e.target.value)} />
          <button type="submit" className="bg-blue-600 text-white py-2 rounded hover:bg-blue-700">
            {isLogin ? 'Sign In' : 'Sign Up'}
          </button>
        </form>
        <button className="text-sm text-blue-600 mt-4 text-center w-full" onClick={() => setIsLogin(!isLogin)}>
          {isLogin ? "Don't have an account? Register" : "Already have an account? Login"}
        </button>
      </div>
    </div>
  );
}