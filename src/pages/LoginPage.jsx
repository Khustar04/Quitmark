import { useEffect, useRef } from 'react';
import AuthLayout from '../components/auth/AuthLayout';
import LoginForm from '../components/auth/LoginForm';

export default function LoginPage() {
  const containerRef = useRef(null);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) return;

    const card = containerRef.current?.querySelector('.auth-card');
    if (!card) return;
    card.animate(
      [{ opacity: 0, transform: 'translateY(20px) scale(0.98)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }],
      { duration: 350, easing: 'ease-out' }
    );
  }, []);

  return (
    <div ref={containerRef} className="w-full">
      <AuthLayout
        heading="Welcome back"
        supportingText="Continue building your streak."
      >
        <LoginForm />
      </AuthLayout>
    </div>
  );
}
