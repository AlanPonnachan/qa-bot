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
    try {
      if (isLogin) {
        // FastAPI OAuth2PasswordRequestForm expects URLSearchParams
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
      setError(err.response?.data?.detail || 'Authentication failed');
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100">
      <div className="bg-white p-8 rounded-lg shadow-md w-96">
        <h2 className="text-2xl font-bold mb-6 text-center">{isLogin ? 'Login' : 'Register'}</h2>
        {error && <p className="text-red-500 text-sm mb-4">{error}</p>}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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