import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from 'lucide-react';
import { authApi } from '../api/authApi';
import { getApiError } from '../api/client';

type VerifyStatus = 'idle' | 'verifying' | 'success' | 'error';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const tokenFromUrl = searchParams.get('token') ?? '';

  const [manualToken, setManualToken] = useState(tokenFromUrl);
  const [status, setStatus] = useState<VerifyStatus>(tokenFromUrl ? 'verifying' : 'idle');
  const [message, setMessage] = useState<string>('');
  const hasAutoSubmitted = useRef(false);

  const submitVerification = async (token: string) => {
    const trimmed = token.trim();
    if (!trimmed) {
      setStatus('error');
      setMessage('Vui lòng nhập mã xác thực hợp lệ.');
      return;
    }

    setStatus('verifying');
    setMessage('');
    try {
      await authApi.verifyEmail(trimmed);
      setStatus('success');
      setMessage('Email của bạn đã được xác thực thành công. Bạn có thể đăng nhập ngay bây giờ.');
    } catch (err) {
      const apiErr = getApiError(err);
      setStatus('error');
      setMessage(
        apiErr?.message || 'Liên kết xác thực không hợp lệ, đã được sử dụng hoặc đã hết hạn.'
      );
    }
  };

  useEffect(() => {
    if (tokenFromUrl && !hasAutoSubmitted.current) {
      hasAutoSubmitted.current = true;
      void submitVerification(tokenFromUrl);
    }
  }, [tokenFromUrl]);

  return (
    <div className="max-w-md mx-auto py-8">
      <section className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 sm:p-8 text-center">
        <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-green-100 text-zoo-green mb-4">
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Xác thực email</h1>

        {status === 'verifying' && (
          <div className="py-8 flex flex-col items-center text-gray-600">
            <Loader2 className="h-8 w-8 animate-spin text-zoo-green" aria-hidden="true" />
            <p className="mt-3 text-sm">Đang xác thực mã kích hoạt của bạn...</p>
          </div>
        )}

        {status === 'success' && (
          <div className="mt-5 space-y-5">
            <div className="p-4 rounded-xl bg-green-50 border border-green-200 text-sm text-green-800">
              <CheckCircle2 className="h-7 w-7 text-green-600 mx-auto mb-2" aria-hidden="true" />
              <p>{message}</p>
            </div>
            <Link
              to="/login"
              className="inline-block w-full py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
            >
              Đăng nhập ngay
            </Link>
          </div>
        )}

        {(status === 'idle' || status === 'error') && (
          <div className="mt-5 space-y-4 text-left">
            {status === 'error' && (
              <div
                role="alert"
                className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800 flex items-start gap-2.5"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{message}</p>
              </div>
            )}

            <div>
              <label htmlFor="manual-token" className="block text-sm font-medium text-gray-700 mb-1.5">
                Nhập mã xác thực (Token)
              </label>
              <input
                id="manual-token"
                type="text"
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
                placeholder="Dán token xác thực tại đây"
                className="w-full px-3.5 py-2.5 rounded-lg border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-green-200 focus:border-zoo-green"
              />
            </div>

            <button
              type="button"
              onClick={() => submitVerification(manualToken)}
              className="w-full py-2.5 px-4 rounded-lg bg-zoo-green text-white text-sm font-semibold hover:bg-zoo-green-dark transition-colors"
            >
              Xác thực email
            </button>

            <p className="text-center text-xs text-gray-600 pt-2">
              <Link to="/login" className="font-semibold text-zoo-green hover:underline">
                Quay về trang Đăng nhập
              </Link>
            </p>
          </div>
        )}
      </section>
    </div>
  );
}